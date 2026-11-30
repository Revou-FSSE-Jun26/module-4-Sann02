import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { ADMIN_OPERATIONS, MEMBER_OPERATIONS, canPerform } from '../domain/roles';

const adminOp = fc.constantFrom(...ADMIN_OPERATIONS);
const memberOp = fc.constantFrom(...MEMBER_OPERATIONS);
const anyOp = fc.oneof(adminOp, memberOp);

// Feature: revotask-kanban-board, Property 15: Member-restricted operations are rejected for members and allowed for administrators
describe('Property 15: member-restricted operations', () => {
  it('rejects every administrator-only operation for members and allows it for administrators', () => {
    // **Validates: Requirements 3.3, 6.12, 8.9, 16.7, 17.7**
    fc.assert(
      fc.property(adminOp, (op) => {
        expect(canPerform('member', op)).toBe(false);
        expect(canPerform('administrator', op)).toBe(true);
      }),
      { numRuns: 100 }
    );
  });

  it('allows administrators every operation a member can perform', () => {
    // **Validates: Requirements 3.4**
    fc.assert(
      fc.property(memberOp, (op) => {
        expect(canPerform('member', op)).toBe(true);
        expect(canPerform('administrator', op)).toBe(true);
      }),
      { numRuns: 100 }
    );
  });

  it('denies every operation to non-members', () => {
    // **Validates: Requirements 3.3**
    fc.assert(
      fc.property(anyOp, (op) => {
        expect(canPerform(null, op)).toBe(false);
      }),
      { numRuns: 100 }
    );
  });

  it('keeps the member and administrator operation lists disjoint', () => {
    const members = new Set<string>(MEMBER_OPERATIONS);
    for (const op of ADMIN_OPERATIONS) expect(members.has(op)).toBe(false);
  });
});
