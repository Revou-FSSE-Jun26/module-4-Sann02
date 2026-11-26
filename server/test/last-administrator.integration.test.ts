import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { db, sql } from '../src/db.js';
import { leaveBoard } from '../src/services/membership.js';

const enabled=Boolean(process.env.DATABASE_URL);
describe.skipIf(!enabled)('last administrator guard against real PostgreSQL',()=>{
  it('allows exactly one of two concurrent administrators to leave',async()=>{
    const boardId=randomUUID(), first=randomUUID(), second=randomUUID();
    await sql`INSERT INTO users(id,display_name,email,email_lower,password_hash) VALUES
      (${first},'First',${`${first}@example.test`},${`${first}@example.test`},'unused'),
      (${second},'Second',${`${second}@example.test`},${`${second}@example.test`},'unused')`.execute(db);
    await sql`INSERT INTO boards(id,name) VALUES(${boardId},'concurrency test')`.execute(db);
    await sql`INSERT INTO board_members(board_id,user_id,role) VALUES
      (${boardId},${first},'administrator'),(${boardId},${second},'administrator')`.execute(db);
    try {
      const results=await Promise.allSettled([leaveBoard(boardId,first),leaveBoard(boardId,second)]);
      expect(results.filter(result=>result.status==='fulfilled')).toHaveLength(1);
      const rejected=results.find(result=>result.status==='rejected') as PromiseRejectedResult;
      expect(rejected.reason).toMatchObject({code:'LAST_ADMINISTRATOR'});
      const remaining=await sql<{count:string}>`SELECT count(*) FROM board_members WHERE board_id=${boardId} AND role='administrator'`.execute(db);
      expect(Number(remaining.rows[0]!.count)).toBe(1);
    } finally {
      await sql`DELETE FROM boards WHERE id=${boardId}`.execute(db);
      await sql`DELETE FROM users WHERE id IN (${first},${second})`.execute(db);
    }
  });
});
