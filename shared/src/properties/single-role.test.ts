import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { applyRoleChange, applyRemoval } from '../domain/roles';
import { arbMembershipSet } from '../arbitraries';
import type { Member } from '../types';

type Op =
  | { kind: 'role'; idx: number; role: string }
  | { kind: 'remove'; idx: number }
  | { kind: 'unknownRole'; idx: number }
  | { kind: 'unknownUser' };

const arbOp: fc.Arbitrary<Op> = fc.oneof(
  fc.record({
    kind: fc.constant('role' as const),
    idx: fc.nat(100),
    role: fc.constantFrom('member', 'administrator')
  }),
  fc.record({ kind: fc.constant('remove' as const), idx: fc.nat(100) }),
  fc.record({ kind: fc.constant('unknownRole' as const), idx: fc.nat(100) }),
  fc.record({ kind: fc.constant('unknownUser' as const) })
);

const assertSingleRole = (members: readonly Member[]) => {
  const ids = members.map((m) => m.userId);
  // Exactly one entry (hence one role) per user.
  expect(new Set(ids).size).toBe(ids.length);
  for (const m of members) {
    expect(['member', 'administrator']).toContain(m.role);
  }
};

describe('Property 13: single role per user', () => {
  // Feature: revotask-kanban-board, Property 13: Every board user has exactly one role, always
  // **Validates: Requirements 3.1**
  it('every remaining user has exactly one role in {member, administrator} after each operation', () => {
    fc.assert(
      fc.property(arbMembershipSet, fc.array(arbOp, { maxLength: 30 }), (initial, ops) => {
        let members: Member[] = initial;
        assertSingleRole(members);
        for (const op of ops) {
          const before = members;
          const pick = (i: number) => before[i % before.length]?.userId ?? 'none';
          let res;
          if (op.kind === 'role') res = applyRoleChange(before, pick(op.idx), op.role);
          else if (op.kind === 'remove') res = applyRemoval(before, pick(op.idx));
          else if (op.kind === 'unknownRole') res = applyRoleChange(before, pick(op.idx), 'owner');
          else res = applyRoleChange(before, 'no-such-user', 'member');

          if (res.ok) {
            members = res.value;
          } else {
            // Rejected operations leave the membership set unchanged.
            expect(before).toEqual(members);
          }
          assertSingleRole(members);
        }
      }),
      { numRuns: 200 }
    );
  });
});
