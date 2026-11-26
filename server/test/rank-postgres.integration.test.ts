import { describe, expect, it } from 'vitest';
import { db, sql } from '../src/db.js';
import { rebalanceRankKeys } from '../src/domain/rank.js';

const enabled=Boolean(process.env.DATABASE_URL);
describe.skipIf(!enabled)('PostgreSQL C-collation rank ordering',()=>{
  it('sorts unique rebalanced keys in visible order with COLLATE C',async()=>{
    const ids=['first','second','third','fourth'];
    const keys=[...rebalanceRankKeys(ids).values()];
    const rows=await sql<{rank_key:string}>`
      SELECT rank_key FROM unnest(${keys}::text[]) AS rank_key ORDER BY rank_key COLLATE "C"
    `.execute(db);
    expect(rows.rows.map(row=>row.rank_key)).toEqual(keys);
  });
});
