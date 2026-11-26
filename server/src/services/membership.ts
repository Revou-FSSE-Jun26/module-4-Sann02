import { db, sql } from '../db.js';

export class MembershipError extends Error {
  constructor(public readonly code:'NOT_FOUND'|'LAST_ADMINISTRATOR',message=code){super(message);this.name='MembershipError';}
}

export async function leaveBoard(boardId:string,userId:string):Promise<void>{
  await db.transaction().execute(async trx=>{
    const board=await sql<{id:string}>`SELECT id FROM boards WHERE id=${boardId} AND deleted_at IS NULL FOR UPDATE`.execute(trx);
    if(!board.rows[0]) throw new MembershipError('NOT_FOUND');
    const member=await sql<{role:string}>`SELECT role FROM board_members WHERE board_id=${boardId} AND user_id=${userId}`.execute(trx);
    if(!member.rows[0]) throw new MembershipError('NOT_FOUND');
    if(member.rows[0].role==='administrator'){
      const admins=await sql<{count:string}>`SELECT count(*) FROM board_members WHERE board_id=${boardId} AND role='administrator'`.execute(trx);
      if(Number(admins.rows[0]!.count)<=1) throw new MembershipError('LAST_ADMINISTRATOR');
    }
    await sql`UPDATE cards SET assignee_id=NULL WHERE board_id=${boardId} AND assignee_id=${userId} AND deleted_at IS NULL`.execute(trx);
    await sql`DELETE FROM board_members WHERE board_id=${boardId} AND user_id=${userId}`.execute(trx);
    await sql`INSERT INTO activity_log(board_id,actor_id,target_type,target_id,action) VALUES(${boardId},${userId},'member',${userId},'leave')`.execute(trx);
    await sql`INSERT INTO transactional_outbox(event_type,payload) VALUES('member_left',jsonb_build_object('boardId',${boardId},'userId',${userId}))`.execute(trx);
  });
}
