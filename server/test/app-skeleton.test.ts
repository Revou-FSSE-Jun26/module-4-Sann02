import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../src/app/create-app.js';
import { HttpError } from '../src/app/http-error.js';
import { asyncHandler, validate } from '../src/app/middleware.js';
import { rateLimit, type RateLimitStore } from '../src/app/rate-limit.js';
import { withTransaction } from '../src/app/transaction.js';

function build(logs: Record<string, unknown>[] = []) {
  const logger = { info: (e: Record<string, unknown>) => logs.push(e), error: (e: Record<string, unknown>) => logs.push(e) };
  const hits = new Map<string, number>();
  const store: RateLimitStore = {
    async hit(key, _b, limit) {
      const k = key.toString('hex');
      const n = hits.get(k) ?? 0;
      if (n >= limit) return { allowed: false, retryAfterSeconds: 7 };
      hits.set(k, n + 1);
      return { allowed: true, retryAfterSeconds: 0 };
    }
  };
  return createApp({
    logger,
    configure(app) {
      app.post('/echo', validate('body', z.object({ name: z.string().min(1) })), (req, res) => void res.json(req.body));
      app.get('/err/:code', (req, _res, next) => next(new HttpError(req.params.code as 'FORBIDDEN')));
      app.get('/locked', (_req, _res, next) => next(new HttpError('FORBIDDEN', 'locked', { status: 423 })));
      app.get('/boom', asyncHandler(async () => { throw new Error('secret-token-123'); }));
      app.get('/limited', rateLimit({ store, hashKey: 'k', bucket: 't', limit: 2, windowMs: 1000 }), (_req, res) => void res.json({ ok: true }));
    }
  });
}

describe('Express app skeleton', () => {
  it('returns the common envelope with field details on validation failure', async () => {
    const res = await request(build()).post('/echo').send({ name: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.fields).toHaveProperty('name');
  });

  it('maps codes to statuses, including 404, 409 and 423', async () => {
    const app = build();
    expect((await request(app).get('/err/FORBIDDEN')).status).toBe(403);
    expect((await request(app).get('/err/VERSION_CONFLICT')).status).toBe(409);
    expect((await request(app).get('/err/AUTHENTICATION_REQUIRED')).status).toBe(401);
    expect((await request(app).get('/locked')).status).toBe(423);
    const missing = await request(app).get('/nope');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 500 without leaking the error message and rejects malformed JSON with 400', async () => {
    const app = build();
    const boom = await request(app).get('/boom');
    expect(boom.status).toBe(500);
    expect(JSON.stringify(boom.body)).not.toContain('secret-token-123');
    const bad = await request(app).post('/echo').set('content-type', 'application/json').send('{oops');
    expect(bad.status).toBe(400);
  });

  it('logs request ids but never credentials, tokens, or query strings', async () => {
    const logs: Record<string, unknown>[] = [];
    const res = await request(build(logs))
      .post('/echo?token=abc123secret')
      .set('Authorization', 'Bearer hunter2token')
      .set('Cookie', 'session=cookiesecret')
      .send({ name: 'x', password: 'bodysecret' });
    const dump = JSON.stringify(logs);
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(dump).toContain(res.headers['x-request-id']);
    for (const s of ['abc123secret', 'hunter2token', 'cookiesecret', 'bodysecret']) expect(dump).not.toContain(s);
  });

  it('rate-limit middleware returns 429 RATE_LIMITED with Retry-After', async () => {
    const app = build();
    await request(app).get('/limited');
    await request(app).get('/limited');
    const res = await request(app).get('/limited');
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    expect(res.headers['retry-after']).toBe('7');
  });

  it('withTransaction commits on success and rolls back on error', async () => {
    const calls: string[] = [];
    const client = { query: async (q: string) => void calls.push(q), release: () => void calls.push('release') };
    const pool = { connect: async () => client } as never;
    await expect(withTransaction(pool, async () => 1)).resolves.toBe(1);
    await expect(withTransaction(pool, async () => { throw new Error('x'); })).rejects.toThrow('x');
    expect(calls).toEqual(['BEGIN', 'COMMIT', 'release', 'BEGIN', 'ROLLBACK', 'release']);
  });
});
