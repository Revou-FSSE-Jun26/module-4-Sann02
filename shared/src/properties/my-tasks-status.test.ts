import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { validateMyTasksStatus } from '../search';

// Feature: revotask-kanban-board, Property 48: Invalid My Tasks status filters are rejected
// **Validates: Requirements 13.8**

const valid = new Set(['overdue', 'due7']);

// Arbitrary strings plus near-miss values (case, whitespace, prefixes, empty).
const status = fc.oneof(
  fc.string({ unit: 'binary', maxLength: 20 }),
  fc.string({ maxLength: 12 }),
  fc.constantFrom('', 'Overdue', 'OVERDUE', 'due', 'due7 ', ' due7', 'due30', 'due 7', 'overdue1', 'all', 'null', 'undefined'),
  fc.constantFrom('overdue', 'due7')
);

describe('Property 48: My Tasks status filter validation', () => {
  it('accepts only overdue, due7 or absent; rejects everything else with VALIDATION_ERROR', () => {
    fc.assert(
      fc.property(status, (s) => {
        const r = validateMyTasksStatus(s);
        if (valid.has(s)) {
          expect(r.ok).toBe(true);
          if (r.ok) expect(r.value).toBe(s);
        } else {
          expect(r.ok).toBe(false);
          if (!r.ok) {
            expect(r.error.code).toBe('VALIDATION_ERROR');
            expect(r.error.fields.status).toBeDefined();
          }
        }
      }),
      { numRuns: 300 }
    );
  });

  it('accepts an absent status', () => {
    const r = validateMyTasksStatus(undefined);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBeUndefined();
  });
});
