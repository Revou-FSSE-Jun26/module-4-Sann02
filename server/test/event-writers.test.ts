import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  resolveRecipients,
  withTransactionAndHooks,
  writeActivityEntry,
  writeNotificationEvent,
} from '../src/app/event-writers.js';
import type { Queryable } from '../src/app/transaction.js';

function fakePool(failCommit = false) {
  const calls: string[] = [];
  const client = {
    async query(text: string) {
      calls.push(text);
      if (failCommit && text === 'COMMIT') throw new Error('commit failed');
      return { rows: [] };
    },
    release() {},
  };
  return { pool: { connect: async () => client } as never, calls };
}

function recorder() {
  const queries: { text: string; values: unknown[] }[] = [];
  return {
    queries,
    db: {
      async query(text: string, values: unknown[] = []) {
        queries.push({ text, values });
        return { rows: [{ seq: '5', created_at: new Date(0), id: 'outbox-1' }] };
      },
    } as never,
  };
}

describe('resolveRecipients', () => {
  it('never contains the actor or duplicates (property)', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('a', 'b', 'c', 'd')), fc.constantFrom('a', 'x'), (ids, actor) => {
        const out = resolveRecipients(ids, actor);
        expect(out).not.toContain(actor);
        expect(new Set(out).size).toBe(out.length);
        for (const id of ids) if (id !== actor) expect(out).toContain(id);
      }),
    );
  });
});

describe('writers', () => {
  it('writeActivityEntry inserts snapshots and JSON metadata', async () => {
    const { db, queries } = recorder();
    const r = await writeActivityEntry(db, {
      boardId: 'b', actorId: 'u', actorPseudonym: 'p', targetType: 'card', targetId: 'c', action: 'card.moved', metadata: { to: 1 },
    });
    expect(r.seq).toBe('5');
    expect(queries[0].values).toEqual(['b', 'u', 'p', 'card', 'c', null, 'card.moved', '{"to":1}']);
  });

  it('writeNotificationEvent skips the insert when only the actor would be notified', async () => {
    const { db, queries } = recorder();
    expect(await writeNotificationEvent(db, { type: 'assignment', boardId: 'b', actorId: 'u', recipientIds: ['u'] })).toBeNull();
    expect(queries).toHaveLength(0);
  });

  it('writeNotificationEvent stores ID-only recipients in the outbox', async () => {
    const { db, queries } = recorder();
    expect(await writeNotificationEvent(db, { type: 'mention', boardId: 'b', actorId: 'u', recipientIds: ['v', 'u', 'v'], cardId: 'c' })).toBe('outbox-1');
    const payload = JSON.parse(queries[0].values[1] as string);
    expect(payload.recipientIds).toEqual(['v']);
    expect(payload.cardId).toBe('c');
  });
});

describe('withTransactionAndHooks', () => {
  it('runs hooks after commit and swallows hook failures', async () => {
    const { pool, calls } = fakePool();
    const order: string[] = [];
    const errors: unknown[] = [];
    await withTransactionAndHooks(pool, async (_c, hooks) => {
      hooks.add(() => { order.push(calls[calls.length - 1]); });
      hooks.add(() => { throw new Error('sse down'); });
      hooks.add(() => { order.push('third'); });
    }, (e) => errors.push(e));
    expect(order).toEqual(['COMMIT', 'third']);
    expect(errors).toHaveLength(1);
  });

  it('does not run hooks when the transaction fails', async () => {
    const { pool } = fakePool(true);
    let ran = false;
    await expect(withTransactionAndHooks(pool, async (_c, hooks) => { hooks.add(() => { ran = true; }); })).rejects.toThrow('commit failed');
    expect(ran).toBe(false);
  });
});

// Feature: revotask-kanban-board, Property 41: Successful mutations log exactly one entry; failed ones log none
describe('Property 41: mutation and activity log atomicity', () => {
  it('commits one activity entry per successful mutation and none for rejected mutations', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.boolean(), { minLength: 1, maxLength: 30 }), async (succeeds) => {
        const queries: string[] = [];
        let seq = 0;
        const client = {
          async query(text: string) {
            queries.push(text);
            if (text.startsWith('INSERT INTO activity_log')) {
              seq++;
              return { rows: [{ seq: String(seq), created_at: new Date(0) }] };
            }
            return { rows: [], rowCount: 1 };
          },
          release() {},
        };
        const pool = { connect: async () => client } as never;

        for (let index = 0; index < succeeds.length; index++) {
          const succeedsMutation = succeeds[index]!;
          const mutation = withTransactionAndHooks(pool, async (transaction) => {
            await transaction.query('UPDATE cards SET title = title WHERE id = $1', [`card-${index}`]);
            if (!succeedsMutation) throw new Error('mutation rejected');
            await writeActivityEntry(transaction as unknown as Queryable, {
              boardId: 'board', actorId: 'actor', targetType: 'card', targetId: `card-${index}`,
              action: 'card.updated', metadata: { index },
            });
          });
          if (succeedsMutation) await expect(mutation).resolves.toBeUndefined();
          else await expect(mutation).rejects.toThrow('mutation rejected');
        }

        const activityInserts = queries.filter((query) => query.startsWith('INSERT INTO activity_log'));
        const committed = queries.filter((query) => query === 'COMMIT').length;
        const rolledBack = queries.filter((query) => query === 'ROLLBACK').length;
        expect(activityInserts).toHaveLength(succeeds.filter(Boolean).length);
        expect(committed).toBe(succeeds.filter(Boolean).length);
        expect(rolledBack).toBe(succeeds.filter((success) => !success).length);
      }),
      { numRuns: 100 },
    );
  });
});
