import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { applyRoleChange } from '../domain/roles';
import { arbMembershipSet } from '../arbitraries';

// Feature: revotask-kanban-board, Property 18: Invalid role assignment is rejected
// **Validates: Requirements 3.7**
describe('Property 18: invalid role assignment is rejected', () => {
  // Any string other than the two valid roles, mixing arbitrary and near-miss values.
  const arbInvalidRole = fc
    .oneof(
      fc.string(),
      fc.constantFrom('', 'Member', 'ADMINISTRATOR', 'Administrator', 'admin', 'owner', ' member', 'member ')
    )
    .filter((s) => s !== 'member' && s !== 'administrator');

  it('rejects any non-role string with VALIDATION_ERROR and leaves membership unchanged', () => {
    fc.assert(
      fc.property(arbMembershipSet, fc.nat(), arbInvalidRole, (members, idx, bad) => {
        const target = members[idx % members.length]!.userId;
        const snapshot = structuredClone(members);

        const result = applyRoleChange(members, target, bad);

        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error).toBe('VALIDATION_ERROR');
        expect(members).toEqual(snapshot);
        expect(members.find((m) => m.userId === target)!.role).toBe(
          snapshot.find((m) => m.userId === target)!.role
        );
      })
    );
  });
});
