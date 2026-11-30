import { config } from 'dotenv';
import { randomBytes, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { db, pool, sql } from './db.js';
import { rankBetween, rebalanceRankKeys } from './domain/rank.js';
import { createConcurrencyLimiter } from './services/argon2-limiter.js';
import { leaveBoard, MembershipError } from './services/membership.js';

config({ path: process.env.ENV_FILE ?? '../.env' });

function requireSecret(name: 'IP_HASH_KEY' | 'CSRF_SECRET'): string {
  const value=process.env[name]?.trim();
  if(!value || /^(replace|your|change|example|placeholder|development-only|secret)([-_ ]|$)/i.test(value)) {
    throw new Error(`${name} is missing or still a placeholder; set a unique secret in .env before starting RevoTask`);
  }
  return value;
}

const ipHashKey=requireSecret('IP_HASH_KEY');
const csrfSecret=requireSecret('CSRF_SECRET');

const app = express();
const port = Number(process.env.PORT ?? 3001);
const isProduction = process.env.NODE_ENV === 'production';
const cookieName = isProduction ? '__Host-session' : 'session';
const tokenHash = (value: string) => createHash('sha256').update(value).digest();
const keyedIp = (ip: string) => createHmac('sha256', ipHashKey).update(ip).digest();
const withArgon2Slot=createConcurrencyLimiter(4);
const dummyHash = withArgon2Slot(() => argon2.hash('fixed dummy login password', { type: argon2.argon2id }));
const frontendOrigin = process.env.APP_ORIGIN ?? 'http://localhost:5173';
const emailSchema = z.string().trim().min(3).max(254).email().transform((v) => v.toLowerCase());
const displayNameSchema = z.string().trim().min(1).max(50);
const passwordSchema = z.string().min(8).max(128);
const idSchema = z.string().uuid();

app.disable('x-powered-by');
app.use((req,res,next)=>{
  const origin=req.headers.origin;
  if(origin===frontendOrigin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Credentials','true');res.setHeader('Vary','Origin');}
  res.setHeader('Access-Control-Allow-Headers','Content-Type,X-CSRF-Token');
  res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  if(req.method==='OPTIONS') return res.status(204).end();
  next();
});
app.use(express.json({ limit: '32kb' }));
app.use(cookieParser());
app.use((_req, res, next) => {
  res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'self'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (isProduction) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});

type AuthedRequest = Request & { userId?: string; boardId?: string };
function fail(res: Response, status: number, code: string, message = code) {
  return res.status(status).json({ error: { code, message } });
}
function asyncRoute(fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req as AuthedRequest, res, next)).catch(next);
}
function csrfToken(sessionId:string) {
  const nonce=randomBytes(24).toString('base64url');
  return `${nonce}.${createHmac('sha256',csrfSecret).update(`${sessionId}:${nonce}`).digest('base64url')}`;
}
function verifyCsrf(sessionId:string,token:string|undefined) {
  if(!token) return false;
  const [nonce,signature]=token.split('.'); if(!nonce||!signature) return false;
  const expected=createHmac('sha256',csrfSecret).update(`${sessionId}:${nonce}`).digest('base64url');
  return signature.length===expected.length && timingSafeEqual(Buffer.from(signature),Buffer.from(expected));
}

const requireSession = asyncRoute(async (req, res, next) => {
  const raw = req.cookies?.[cookieName];
  if (!raw) return fail(res, 401, 'AUTHENTICATION_REQUIRED');
  const found = await sql<{ user_id: string; id: string }>`
    SELECT id, user_id FROM sessions
    WHERE token_hash = ${tokenHash(raw)} AND expires_at > now() AND last_seen_at > now() - interval '30 minutes'
  `.execute(db);
  const row = found.rows[0];
  if (!row) return fail(res, 401, 'AUTHENTICATION_REQUIRED');
  if(!['GET','HEAD','OPTIONS'].includes(req.method)){
    const header=req.get('x-csrf-token');
    if(header!==req.cookies?.csrf || !verifyCsrf(row.id,header)) return fail(res,403,'FORBIDDEN','CSRF validation failed');
  }
  req.userId = row.user_id;
  await sql`UPDATE sessions SET last_seen_at = now() WHERE id = ${row.id}`.execute(db);
  next();
});

app.get('/health', asyncRoute(async (_req, res) => {
  await sql`SELECT 1`.execute(db);
  res.json({ status: 'ok' });
}));

// R4.1: expose only the signed-in user's profile fields.
app.get('/me', requireSession, asyncRoute(async (req, res) => {
  const result = await sql<{id:string;display_name:string|null;email:string|null;avatar_key:string|null;email_verified_at:Date|null;created_at:Date}>`
    SELECT id, display_name, email, avatar_key, email_verified_at, created_at FROM users WHERE id=${req.userId} AND erased_at IS NULL
  `.execute(db);
  const user=result.rows[0];
  if(!user) return fail(res,404,'NOT_FOUND');
  res.json({user});
}));

// Avatar uploads remain unavailable until the image decoder is installed. Header-only
// validation is unsafe because it cannot verify the decoded format or pixel dimensions.
app.put('/me/avatar', requireSession, asyncRoute(async (_req, res) => {
  return fail(res, 503, 'AVATAR_DECODER_UNAVAILABLE', 'Avatar upload is blocked until sharp is installed');
}));

app.get('/users/:id/avatar', requireSession, asyncRoute(async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) return fail(res, 404, 'PROFILE_NOT_AVAILABLE');
  const row = await sql<{avatar_key:string|null;shared:boolean}>`
    SELECT target.avatar_key,
      (req.userId=${req.params.id} OR EXISTS (
        SELECT 1 FROM board_members viewer_members
        JOIN boards b ON b.id=viewer_members.board_id AND b.deleted_at IS NULL
        JOIN board_members target_members ON target_members.board_id=b.id
        WHERE viewer_members.user_id=${req.userId} AND target_members.user_id=${req.params.id}
      )) AS shared
    FROM users target WHERE target.id=${req.params.id} AND target.erased_at IS NULL
  `.execute(db);
  if (!row.rows[0]?.shared || !row.rows[0].avatar_key) return fail(res, 404, 'PROFILE_NOT_AVAILABLE');
  return fail(res, 503, 'AVATAR_DECODER_UNAVAILABLE', 'Avatar storage is unavailable until the decoder is installed');
}));

app.get('/users/:id', requireSession, asyncRoute(async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) return fail(res, 404, 'PROFILE_NOT_AVAILABLE');
  const result = await sql<{display_name:string|null;avatar_key:string|null;shared:boolean}>`
    SELECT target.display_name, target.avatar_key,
      (EXISTS (
        SELECT 1 FROM board_members viewer_members
        JOIN boards b ON b.id=viewer_members.board_id AND b.deleted_at IS NULL
        JOIN board_members target_members ON target_members.board_id=b.id
        WHERE viewer_members.user_id=${req.userId} AND target_members.user_id=target.id
      )) AS shared
    FROM users target WHERE target.id=${req.params.id} AND target.erased_at IS NULL
  `.execute(db);
  const user = result.rows[0];
  if (!user?.shared) return fail(res, 404, 'PROFILE_NOT_AVAILABLE');
  res.json({user:{display_name:user.display_name,avatar_url:user.avatar_key?`/users/${req.params.id}/avatar`:null}});
}));

app.patch('/me', requireSession, asyncRoute(async (req, res) => {
  const parsed=z.object({displayName:displayNameSchema}).strict().safeParse(req.body);
  if(!parsed.success) return fail(res,400,'VALIDATION_ERROR');
  const updated=await sql<{id:string;display_name:string|null;email:string|null;avatar_key:string|null;email_verified_at:Date|null}>`
    UPDATE users SET display_name=${parsed.data.displayName} WHERE id=${req.userId} AND erased_at IS NULL
    RETURNING id,display_name,email,avatar_key,email_verified_at
  `.execute(db);
  if(!updated.rows[0]) return fail(res,404,'NOT_FOUND');
  res.json({user:updated.rows[0]});
}));

app.get('/auth/csrf',requireSession,asyncRoute(async(req,res)=>{
  const session=(await sql<{id:string}>`SELECT id FROM sessions WHERE token_hash=${tokenHash(req.cookies[cookieName])}`.execute(db)).rows[0];
  if(!session) return fail(res,401,'AUTHENTICATION_REQUIRED');
  const value=csrfToken(session.id);
  res.cookie('csrf',value,{httpOnly:false,secure:isProduction,sameSite:'lax',path:'/'});
  res.json({csrfToken:value});
}));

app.post('/auth/register', asyncRoute(async (req, res) => {
  const parsed = z.object({ displayName: displayNameSchema, email: emailSchema, password: passwordSchema }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, 'VALIDATION_ERROR', 'Invalid registration fields');
  const { displayName, email, password } = parsed.data;
  const passwordHash = await withArgon2Slot(() => argon2.hash(password, { type: argon2.argon2id }));
  const rawToken = randomBytes(32).toString('base64url');
  const queuedId = await db.transaction().execute(async (trx) => {
    const existing = await sql<{ id: string }>`SELECT id FROM users WHERE email_lower = ${email} FOR UPDATE`.execute(trx);
    if (existing.rows.length) return null;
    const created = await sql<{ id: string }>`
      INSERT INTO users(display_name,email,email_lower,password_hash)
      VALUES (${displayName},${email},${email},${passwordHash}) RETURNING id
    `.execute(trx);
    const userId = created.rows[0]!.id;
    const token = await sql<{ id: string }>`
      INSERT INTO single_use_tokens(kind,user_id,token_hash,expires_at)
      VALUES ('verification',${userId},${tokenHash(rawToken)},now()+interval '24 hours') RETURNING id
    `.execute(trx);
    const message=await sql<{id:string}>`INSERT INTO email_queue(token_id,recipient_email,template) VALUES (${token.rows[0]!.id},${email},'verification') RETURNING id`.execute(trx);
    return message.rows[0]!.id;
  });
  // Duplicate and new addresses have the same public response; only new accounts enqueue mail.
  res.status(202).json({ message: 'If the address can be registered, a verification message will be sent.' });
  if (queuedId && !isProduction && process.env.DEV_MAILER === 'console') {
    const queued=await sql<{id:string}>`SELECT q.id FROM email_queue q JOIN single_use_tokens t ON t.id=q.token_id WHERE q.id=${queuedId} AND q.sent_at IS NULL AND q.next_attempt_at<=now() AND t.expires_at>now()`.execute(db);
    if(queued.rows[0]){
      const mailDir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../dev-mail');
      await mkdir(mailDir,{recursive:true});
      await writeFile(path.join(mailDir,`${queuedId}.txt`),
        `To: ${email}\nSubject: Verify your RevoTask email\n\nOpen this link to verify your account:\n${frontendOrigin}/verify?token=${rawToken}\n`,
        {encoding:'utf8',mode:0o600,flag:'wx'});
      const recipientHash=createHash('sha256').update(email).digest('hex');
      process.stdout.write(`[dev-mailer] recipient_sha256=${recipientHash} token_prefix=${rawToken.slice(0,6)}\n`);
      await sql`UPDATE email_queue SET sent_at=now(),attempts=attempts+1 WHERE id=${queuedId}`.execute(db);
    }
  }
}));

app.post('/auth/verify', asyncRoute(async (req, res) => {
  const parsed = z.object({ token: z.string().min(20) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 401, 'INVALID_VERIFICATION_TOKEN');
  const accepted = await db.transaction().execute(async (trx) => {
    const token = await sql<{ id: string; user_id: string; kind:string; pending_email:string|null }>`
      SELECT id,user_id FROM single_use_tokens WHERE token_hash=${tokenHash(parsed.data.token)}
        AND kind='verification' AND used_at IS NULL AND expires_at > now() FOR UPDATE
    `.execute(trx);
    const row = token.rows[0];
    if (!row) return false;
    await sql`UPDATE single_use_tokens SET used_at=now() WHERE id=${row.id}`.execute(trx);
    if(row.kind==='email_change' && row.pending_email) await sql`UPDATE users SET email=${row.pending_email},email_lower=${row.pending_email} WHERE id=${row.user_id}`.execute(trx);
    else await sql`UPDATE users SET email_verified_at=now() WHERE id=${row.user_id}`.execute(trx);
    await sql`UPDATE email_queue SET sent_at=COALESCE(sent_at,now()) WHERE token_id=${row.id}`.execute(trx);
    return true;
  });
  if (!accepted) return fail(res, 401, 'INVALID_VERIFICATION_TOKEN');
  res.json({ verified: true });
}));

app.post('/me/email', requireSession, asyncRoute(async(req,res)=>{
  const parsed=z.object({email:emailSchema,currentPassword:z.string().min(1).max(128)}).strict().safeParse(req.body);
  if(!parsed.success) return fail(res,400,'VALIDATION_ERROR');
  const accountKey=createHmac('sha256',ipHashKey).update(`email-change-account:${req.userId}`).digest();
  const ipKey=createHmac('sha256',ipHashKey).update(`email-change-ip:${req.ip ?? req.socket.remoteAddress ?? 'unknown'}`).digest();
  const limits=await sql<{minute_count:string;account_count:string;ip_count:string}>`
    SELECT count(*) FILTER(WHERE bucket_type='email_change_account' AND hashed_key=${accountKey} AND occurred_at>now()-interval '60 seconds') AS minute_count,
      count(*) FILTER(WHERE bucket_type='email_change_account' AND hashed_key=${accountKey} AND occurred_at>now()-interval '1 hour') AS account_count,
      count(*) FILTER(WHERE bucket_type='email_change_ip' AND hashed_key=${ipKey} AND occurred_at>now()-interval '1 hour') AS ip_count
    FROM rate_limit_events WHERE occurred_at>now()-interval '1 hour'
      AND ((bucket_type='email_change_account' AND hashed_key=${accountKey}) OR (bucket_type='email_change_ip' AND hashed_key=${ipKey}))
  `.execute(db);
  if(Number(limits.rows[0]?.minute_count??0)>=1||Number(limits.rows[0]?.account_count??0)>=5||Number(limits.rows[0]?.ip_count??0)>=20) return fail(res,429,'RATE_LIMITED');
  const user=await sql<{password_hash:string}>`SELECT password_hash FROM users WHERE id=${req.userId} AND erased_at IS NULL`.execute(db);
  if(!user.rows[0] || !(await withArgon2Slot(()=>argon2.verify(user.rows[0]!.password_hash,parsed.data.currentPassword)))) return fail(res,403,'INVALID_CURRENT_PASSWORD');
  const rawToken=randomBytes(32).toString('base64url');
  try {
    await db.transaction().execute(async trx=>{
      const existing=await sql`SELECT id FROM users WHERE email_lower=${parsed.data.email} AND id<>${req.userId} FOR UPDATE`.execute(trx);
      if(existing.rows.length) throw new Error('EMAIL_IN_USE');
      await sql`UPDATE single_use_tokens SET used_at=now() WHERE user_id=${req.userId} AND kind='email_change' AND used_at IS NULL`.execute(trx);
      const token=await sql<{id:string}>`INSERT INTO single_use_tokens(kind,user_id,token_hash,expires_at,pending_email) VALUES('email_change',${req.userId},${tokenHash(rawToken)},now()+interval '24 hours',${parsed.data.email}) RETURNING id`.execute(trx);
      await sql`INSERT INTO email_queue(token_id,recipient_email,template) VALUES(${token.rows[0]!.id},${parsed.data.email},'email_change')`.execute(trx);
      await sql`INSERT INTO rate_limit_events(hashed_key,bucket_type) VALUES(${accountKey},'email_change_account'),(${ipKey},'email_change_ip')`.execute(trx);
    });
  } catch(error) {
    if(error instanceof Error && error.message==='EMAIL_IN_USE') return fail(res,409,'EMAIL_IN_USE');
    return fail(res,503,'MESSAGE_ENQUEUE_UNAVAILABLE');
  }
  res.status(202).json({message:'Verification sent'});
}));

app.post('/auth/login', asyncRoute(async (req, res) => {
  const parsed = z.object({ email: emailSchema, password: z.string().min(1).max(128) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 401, 'INVALID_CREDENTIALS');
  const { email, password } = parsed.data;
  const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
  const pairKey = createHash('sha256').update(`${email}|${ip}`).digest();
  const ipKey = createHash('sha256').update(ip).digest();
  const limits = await sql<{ pair_count: string; ip_count: string }>`
    SELECT count(*) FILTER(WHERE hashed_key=${pairKey}) AS pair_count,
           count(*) FILTER(WHERE hashed_key=${ipKey}) AS ip_count
    FROM rate_limit_events WHERE occurred_at > now()-interval '15 minutes' AND bucket_type='login'
      AND hashed_key IN (${pairKey},${ipKey})
  `.execute(db);
  if (Number(limits.rows[0]?.pair_count ?? 0) >= 5 || Number(limits.rows[0]?.ip_count ?? 0) >= 30) return fail(res,429,'RATE_LIMITED');
  const user = await sql<{ id: string; password_hash: string; email_verified_at: Date | null }>`
    SELECT id,password_hash,email_verified_at FROM users WHERE email_lower=${email}
  `.execute(db);
  const record = user.rows[0];
  const valid = record
    ? await withArgon2Slot(() => argon2.verify(record.password_hash,password))
    : await withArgon2Slot(async () => argon2.verify(await dummyHash, password)).catch(()=>false);
  if (!record || !valid) {
    await sql`INSERT INTO rate_limit_events(hashed_key,bucket_type) VALUES (${pairKey},'login'),(${ipKey},'login')`.execute(db);
    await sql`INSERT INTO security_audit_events(event_type,ip_hash) VALUES ('authentication_failure',${keyedIp(ip)})`.execute(db);
    return fail(res,401,'INVALID_CREDENTIALS');
  }
  if (!record.email_verified_at) return fail(res,403,'EMAIL_NOT_VERIFIED');
  await sql`DELETE FROM rate_limit_events WHERE bucket_type='login' AND hashed_key IN (${pairKey},${ipKey})`.execute(db);
  const raw = randomBytes(32).toString('base64url');
  const session=await sql<{id:string}>`INSERT INTO sessions(user_id,token_hash,expires_at) VALUES (${record.id},${tokenHash(raw)},now()+interval '30 days') RETURNING id`.execute(db);
  res.cookie(cookieName,raw,{ httpOnly:true, secure:isProduction, sameSite:'lax', path:'/', maxAge:30*24*60*60*1000 });
  const csrf=csrfToken(session.rows[0]!.id);
  res.cookie('csrf',csrf,{httpOnly:false,secure:isProduction,sameSite:'lax',path:'/'});
  res.json({ authenticated:true, csrfToken:csrf });
}));

app.post('/auth/logout', requireSession, asyncRoute(async (req,res) => {
  await sql`DELETE FROM sessions WHERE token_hash=${tokenHash(req.cookies[cookieName])}`.execute(db);
  res.clearCookie(cookieName,{ httpOnly:true, secure:isProduction, sameSite:'lax', path:'/' });
  res.clearCookie('csrf',{secure:isProduction,sameSite:'lax',path:'/'});
  res.status(204).end();
}));

app.put('/me/password', requireSession, asyncRoute(async(req,res)=>{
  const parsed=z.object({currentPassword:z.string().min(1).max(128),newPassword:passwordSchema}).strict().safeParse(req.body);
  if(!parsed.success) return fail(res,400,'VALIDATION_ERROR');
  const user=await sql<{password_hash:string}>`SELECT password_hash FROM users WHERE id=${req.userId} AND erased_at IS NULL`.execute(db);
  if(!user.rows[0] || !(await withArgon2Slot(()=>argon2.verify(user.rows[0]!.password_hash,parsed.data.currentPassword)))) return fail(res,403,'INVALID_CURRENT_PASSWORD');
  const passwordHash=await withArgon2Slot(()=>argon2.hash(parsed.data.newPassword,{type:argon2.argon2id}));
  await db.transaction().execute(async trx=>{
    await sql`UPDATE users SET password_hash=${passwordHash} WHERE id=${req.userId}`.execute(trx);
    await sql`DELETE FROM sessions WHERE user_id=${req.userId} AND token_hash<>${tokenHash(req.cookies[cookieName])}`.execute(trx);
  });
  res.json({changed:true});
}));

app.post('/boards', requireSession, asyncRoute(async (req,res) => {
  const parsed=z.object({name:z.string().trim().min(1).max(100),timeZone:z.string().optional()}).safeParse(req.body);
  if(!parsed.success) return fail(res,400,'VALIDATION_ERROR');
  const board=await db.transaction().execute(async trx=>{
    const row=await sql<{id:string;name:string}>`INSERT INTO boards(name,time_zone) VALUES(${parsed.data.name},${parsed.data.timeZone??'Asia/Jakarta'}) RETURNING id,name`.execute(trx);
    await sql`INSERT INTO board_members(board_id,user_id,role) VALUES(${row.rows[0]!.id},${req.userId},'administrator')`.execute(trx);
    return row.rows[0]!;
  });
  res.status(201).json(board);
}));

app.post('/boards/:boardId/leave',requireSession,asyncRoute(async(req,res)=>{
  if(!idSchema.safeParse(req.params.boardId).success) return fail(res,404,'NOT_FOUND');
  try { await leaveBoard(req.params.boardId as string,req.userId!); res.status(204).end(); }
  catch(error) {
    if(error instanceof MembershipError) return fail(res,error.code==='NOT_FOUND'?404:409,error.code);
    throw error;
  }
}));

app.get('/boards', requireSession, asyncRoute(async(req,res)=>{
  const rows=await sql`SELECT b.id,b.name FROM boards b JOIN board_members m ON m.board_id=b.id WHERE m.user_id=${req.userId} AND b.deleted_at IS NULL ORDER BY b.name,b.id`.execute(db);
  res.json(rows.rows);
}));

app.get('/boards/:boardId', requireSession, asyncRoute(async(req,res)=>{
  if(!idSchema.safeParse(req.params.boardId).success) return fail(res,404,'NOT_FOUND');
  const board=await sql<{id:string;name:string}>`SELECT b.id,b.name FROM boards b JOIN board_members m ON m.board_id=b.id WHERE b.id=${req.params.boardId} AND m.user_id=${req.userId} AND b.deleted_at IS NULL`.execute(db);
  if(!board.rows[0]) return fail(res,404,'NOT_FOUND');
  const columns=await sql`SELECT id,name,is_done,rank_key FROM columns WHERE board_id=${req.params.boardId} AND deleted_at IS NULL ORDER BY rank_key`.execute(db);
  const cards=await sql`SELECT id,title,column_id,rank_key FROM cards WHERE board_id=${req.params.boardId} AND deleted_at IS NULL ORDER BY column_id,rank_key`.execute(db);
  res.json({...board.rows[0],columns:columns.rows,cards:cards.rows});
}));

app.post('/boards/:boardId/columns', requireSession, asyncRoute(async(req,res)=>{
  if(!idSchema.safeParse(req.params.boardId).success) return fail(res,404,'NOT_FOUND');
  const parsed=z.object({name:z.string().trim().min(1).max(50)}).safeParse(req.body);
  if(!parsed.success) return fail(res,400,'VALIDATION_ERROR');
  const created=await db.transaction().execute(async trx=>{
    const board=await sql<{id:string}>`SELECT b.id FROM boards b JOIN board_members m ON m.board_id=b.id WHERE b.id=${req.params.boardId} AND m.user_id=${req.userId} AND b.deleted_at IS NULL FOR UPDATE OF b`.execute(trx);
    if(!board.rows[0]) return null;
    const ranked=await sql<{id:string;rank_key:string}>`SELECT id,rank_key FROM columns WHERE board_id=${req.params.boardId} AND deleted_at IS NULL ORDER BY rank_key FOR UPDATE`.execute(trx);
    let rankKey=rankBetween(ranked.rows.at(-1)?.rank_key??null,null);
    if(rankKey===null){
      const keys=rebalanceRankKeys(ranked.rows.map(row=>row.id));
      for(const [id,key] of keys) await sql`UPDATE columns SET rank_key=${key} WHERE id=${id}`.execute(trx);
      rankKey=rankBetween(ranked.rows.length?keys.get(ranked.rows.at(-1)!.id)!:null,null);
    }
    if(rankKey===null) throw new Error('Unable to allocate a column rank key');
    return (await sql<{id:string;name:string}>`INSERT INTO columns(board_id,name,name_lower,rank_key) VALUES(${req.params.boardId},${parsed.data.name},lower(${parsed.data.name}),${rankKey}) RETURNING id,name`.execute(trx)).rows[0] ?? null;
  });
  if(!created) return fail(res,404,'NOT_FOUND');
  res.status(201).json(created);
}));

app.post('/boards/:boardId/columns/:columnId/cards', requireSession, asyncRoute(async(req,res)=>{
  if(!idSchema.safeParse(req.params.boardId).success || !idSchema.safeParse(req.params.columnId).success) return fail(res,404,'NOT_FOUND');
  const parsed=z.object({title:z.string().trim().min(1).max(200)}).safeParse(req.body);
  if(!parsed.success) return fail(res,400,'VALIDATION_ERROR');
  const card=await db.transaction().execute(async trx=>{
    const board=await sql<{id:string}>`SELECT b.id FROM boards b JOIN board_members m ON m.board_id=b.id WHERE b.id=${req.params.boardId} AND m.user_id=${req.userId} AND b.deleted_at IS NULL FOR UPDATE OF b`.execute(trx);
    if(!board.rows[0]) return null;
    const column=await sql<{id:string}>`SELECT id FROM columns WHERE id=${req.params.columnId} AND board_id=${req.params.boardId} AND deleted_at IS NULL`.execute(trx);
    if(!column.rows[0]) return null;
    const ranked=await sql<{id:string;rank_key:string}>`SELECT id,rank_key FROM cards WHERE column_id=${req.params.columnId} AND deleted_at IS NULL ORDER BY rank_key FOR UPDATE`.execute(trx);
    let rankKey=rankBetween(ranked.rows.at(-1)?.rank_key??null,null);
    if(rankKey===null){
      const keys=rebalanceRankKeys(ranked.rows.map(row=>row.id));
      for(const [id,key] of keys) await sql`UPDATE cards SET rank_key=${key} WHERE id=${id}`.execute(trx);
      rankKey=rankBetween(ranked.rows.length?keys.get(ranked.rows.at(-1)!.id)!:null,null);
    }
    if(rankKey===null) throw new Error('Unable to allocate a card rank key');
    const created=await sql<{id:string;title:string;rank_key:string}>`INSERT INTO cards(column_id,board_id,title,creator_id,rank_key) VALUES(${req.params.columnId},${req.params.boardId},${parsed.data.title},${req.userId},${rankKey}) RETURNING id,title,rank_key`.execute(trx);
    await sql`INSERT INTO activity_log(board_id,actor_id,target_type,target_id,action) VALUES(${req.params.boardId},${req.userId},'card',${created.rows[0]!.id},'create')`.execute(trx);
    return created.rows[0]!;
  });
  if(!card) return fail(res,404,'NOT_FOUND');
  res.status(201).json(card);
}));

app.post('/cards/:cardId/move', requireSession, asyncRoute(async(req,res)=>{
  if(!idSchema.safeParse(req.params.cardId).success) return fail(res,404,'NOT_FOUND');
  const parsed=z.object({columnId:idSchema,position:z.number().int().nonnegative()}).safeParse(req.body);
  if(!parsed.success) return fail(res,400,'VALIDATION_ERROR');
  const moved=await db.transaction().execute(async trx=>{
    const authorized=await sql<{board_id:string}>`SELECT c.board_id FROM cards c JOIN board_members m ON m.board_id=c.board_id WHERE c.id=${req.params.cardId} AND m.user_id=${req.userId} AND c.deleted_at IS NULL`.execute(trx);
    const boardId=authorized.rows[0]?.board_id; if(!boardId) return null;
    await sql`SELECT id FROM boards WHERE id=${boardId} AND deleted_at IS NULL FOR UPDATE`.execute(trx);
    const card=await sql<{id:string;board_id:string;column_id:string}>`SELECT c.id,c.board_id,c.column_id FROM cards c JOIN board_members m ON m.board_id=c.board_id WHERE c.id=${req.params.cardId} AND m.user_id=${req.userId} AND c.deleted_at IS NULL FOR UPDATE OF c`.execute(trx);
    const current=card.rows[0]; if(!current) return null;
    const destination=await sql<{id:string}>`SELECT id FROM columns WHERE id=${parsed.data.columnId} AND board_id=${current.board_id} AND deleted_at IS NULL`.execute(trx);
    if(!destination.rows[0]) return null;
    const order=await sql<{id:string;rank_key:string}>`SELECT id,rank_key FROM cards WHERE column_id=${parsed.data.columnId} AND deleted_at IS NULL AND id<>${current.id} ORDER BY rank_key FOR UPDATE`.execute(trx);
    const rows=order.rows.slice();
    const position=Math.min(parsed.data.position,rows.length);
    rows.splice(position,0,{id:current.id,rank_key:''});
    let rankKey=rankBetween(rows[position-1]?.rank_key||null,rows[position+1]?.rank_key||null);
    if(rankKey===null){
      const keys=rebalanceRankKeys(rows.map(row=>row.id));
      for(const [id,key] of keys) await sql`UPDATE cards SET column_id=${parsed.data.columnId},rank_key=${key} WHERE id=${id} AND id<>${current.id}`.execute(trx);
      rankKey=keys.get(current.id)!;
    }
    await sql`UPDATE cards SET column_id=${parsed.data.columnId},rank_key=${rankKey},placement_version=placement_version+1,updated_at=now() WHERE id=${current.id}`.execute(trx);
    await sql`INSERT INTO activity_log(board_id,actor_id,target_type,target_id,action,metadata) VALUES(${current.board_id},${req.userId},'card',${current.id},'move',${JSON.stringify({position:parsed.data.position,columnId:parsed.data.columnId})}::jsonb)`.execute(trx);
    const result=await sql`SELECT id,title,column_id,rank_key FROM cards WHERE id=${current.id}`.execute(trx);
    return result.rows[0];
  });
  if(!moved) return fail(res,404,'NOT_FOUND');
  res.json(moved);
}));

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('request failed', err instanceof Error ? err.message : 'unknown error');
  if (!res.headersSent) fail(res,500,'INTERNAL_ERROR');
});

export { app };
if (process.env.NODE_ENV !== 'test') {
  const server=app.listen(port,()=>console.log(`RevoTask API listening on ${port}`));
  for(const signal of ['SIGINT','SIGTERM'] as const) process.on(signal,()=>server.close(()=>{void db.destroy();void pool.end();}));
}
