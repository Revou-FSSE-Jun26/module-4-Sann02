import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { applyRoleChange } from '../domain/roles';
import { arbMembershipSet } from '../arbitraries';
import type { Role } from '../types';

// Feature: revotask-kanban-board, Property 17: Role changes are total and immediate
// **Validates: Requirements 3.6**
describe('Property 17: role changes are total and immediate', () => {
  const arbRole = fc.constantFrom<Role>('member', 'administrator');

  it('target ends with exactly one entry holding the new role; other users are unaffected', () => {
    fc.assert(
      fc.property(
        arbMembershipSet,
        fc.nat(),
        arbRole,
        (members, idx, newRole) => {
          const target = members[idx % members.length]!;
          const snapshot = structuredClone(members);
          const admins = members.filter((m) => m.role === 'administrator').length;
          const result = applyRoleChange(members, target.userId, newRole);

          // Input is never mutated.
          expect(members).toEqual(snapshot);

          const wouldRemoveLastAdmin =
            target.role === 'administrator' && newRole === 'member' && admins <= 1;
          if (wouldRemoveLastAdmin) {
            expect(result).toEqual({ ok: false, error: 'LAST_ADMINISTRATOR' });
            return;
          }

          expect(result.ok).toBe(true);
          if (!result.ok) return;
          const after = result.value;
          const entries = after.filter((m) => m.userId === target.userId);
          expect(entries).toHaveLength(1);
          expect(entries[0]!.role).toBe(newRole);
          expect(after).toHaveLength(members.length);
          for (const m of members) {
            if (m.userId === target.userId) continue;
            expect(after.find((a) => a.userId === m.userId)).toEqual(m);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
