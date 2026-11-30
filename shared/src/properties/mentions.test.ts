import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { extractMentionedUsers } from '../domain/mentions';

// Feature: revotask-kanban-board, Property 40: Mention extraction resolves picker IDs to current board users
// **Validates: Requirements 10.9, 10.10**

const idPool = Array.from({ length: 12 }, (_, i) => `u${i}`);
const arbId = fc.constantFrom(...idPool);
const arbIds = fc.array(arbId, { maxLength: 20 });

const arbScenario = fc.record({
  boardIds: fc.uniqueArray(arbId, { maxLength: 8 }),
  selected: arbIds,
  actor: arbId,
  previous: arbIds,
});

const dedupe = (xs: readonly string[]) => [...new Set(xs)];

describe('Property 40: mention extraction', () => {
  it('fails with INVALID_MENTION iff any selected id is not a current board user', () => {
    fc.assert(
      fc.property(arbScenario, ({ boardIds, selected, actor, previous }) => {
        const users = boardIds.map((userId) => ({ userId }));
        const snap = structuredClone({ users, selected, previous });
        const res = extractMentionedUsers(selected, users, actor, previous);
        expect({ users, selected, previous }).toEqual(snap);

        const invalid = dedupe(selected.filter((id) => !boardIds.includes(id)));
        if (invalid.length > 0) {
          expect(res).toEqual({ ok: false, error: { code: 'INVALID_MENTION', invalidIds: invalid } });
        } else {
          expect(res.ok).toBe(true);
        }
      }),
      { numRuns: 100 }
    );
  });

  it('on success returns deduped, first-seen-order, non-actor, newly added board users', () => {
    fc.assert(
      fc.property(arbScenario, ({ boardIds, selected, actor, previous }) => {
        const valid = selected.filter((id) => boardIds.includes(id));
        const users = boardIds.map((userId) => ({ userId }));
        const res = extractMentionedUsers(valid, users, actor, previous);
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        const expected = dedupe(valid).filter((id) => id !== actor && !previous.includes(id));
        expect(res.value).toEqual(expected);
      }),
      { numRuns: 100 }
    );
  });

  it('without previousMentionIds every valid non-actor id is returned; actor never is', () => {
    fc.assert(
      fc.property(arbScenario, ({ boardIds, selected, actor }) => {
        const valid = selected.filter((id) => boardIds.includes(id));
        const users = boardIds.map((userId) => ({ userId }));
        const res = extractMentionedUsers(valid, users, actor);
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        expect(res.value).not.toContain(actor);
        expect(res.value).toEqual(dedupe(valid).filter((id) => id !== actor));
      }),
      { numRuns: 100 }
    );
  });

  it('example: non-member rejected, actor excluded, previous mentions skipped', () => {
    const users = [{ userId: 'a' }, { userId: 'b' }, { userId: 'c' }];
    expect(extractMentionedUsers(['b', 'x'], users, 'a')).toEqual({
      ok: false,
      error: { code: 'INVALID_MENTION', invalidIds: ['x'] },
    });
    expect(extractMentionedUsers(['c', 'a', 'b', 'c'], users, 'a', ['b'])).toEqual({ ok: true, value: ['c'] });
  });
});
