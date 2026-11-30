import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { validateSearchQuery, type SearchQuery } from '../search';

// Feature: revotask-kanban-board, Property 45: Search input validation matches the term-length and filter-presence rule
// **Validates: Requirements 12.5, 12.6**

// Independent oracle: accepted iff (empty term AND a filter) OR term is 1-100 NFC code points.
const accepted = (q: SearchQuery, filtered: boolean): boolean => {
  const n = Array.from(q.term.normalize('NFC')).length;
  return n > 100 ? false : n === 0 ? filtered : true;
};

// Terms mix empty, short, boundary-length (around 100 code points, astral and combining) and long values.
const unit = fc.constantFrom('a', 'é', 'e\u0301', '😀', '漢', ' ', '%', '_', '!');
const term = fc.oneof(
  fc.constant(''),
  fc.string({ unit, maxLength: 20 }),
  fc.integer({ min: 97, max: 103 }).chain((n) => fc.string({ unit, minLength: n, maxLength: n })),
  fc.string({ unit: 'binary', maxLength: 150 }),
  fc.string({ unit, minLength: 101, maxLength: 160 })
);

// Filters named by R12.3 (assignee, column, due range, overdue, unassigned), never combining assignee + unassigned.
const filters = fc.oneof(
  fc.constant<Partial<SearchQuery>>({}),
  fc.constant<Partial<SearchQuery>>({ assigneeId: 'u1' }),
  fc.constant<Partial<SearchQuery>>({ columnId: 'c1' }),
  fc.constant<Partial<SearchQuery>>({ dueFrom: '2026-01-01' }),
  fc.constant<Partial<SearchQuery>>({ dueTo: '2026-12-31' }),
  fc.constant<Partial<SearchQuery>>({ overdue: true }),
  fc.constant<Partial<SearchQuery>>({ unassigned: true }),
  fc.constant<Partial<SearchQuery>>({ overdue: false, unassigned: false }),
  fc.constant<Partial<SearchQuery>>({ columnId: 'c1', dueFrom: '2026-01-01', overdue: true })
);

const hasFilter = (f: Partial<SearchQuery>): boolean =>
  f.assigneeId !== undefined ||
  f.columnId !== undefined ||
  f.dueFrom !== undefined ||
  f.dueTo !== undefined ||
  f.overdue === true ||
  f.unassigned === true;

describe('Property 45: search input validation', () => {
  it('accepts iff (empty term with a filter) or a 1-100 code point term', () => {
    fc.assert(
      fc.property(term, filters, (t, f) => {
        const q: SearchQuery = { term: t, ...f };
        const r = validateSearchQuery(q);
        expect(r.ok).toBe(accepted(q, hasFilter(f)));
        if (r.ok) expect(r.value.term).toBe(t.normalize('NFC'));
        else {
          expect(r.error.code).toBe('VALIDATION_ERROR');
          expect(r.error.fields.q).toBeDefined();
        }
      }),
      { numRuns: 300 }
    );
  });

  it('always rejects terms longer than 100 code points, regardless of filters', () => {
    fc.assert(
      fc.property(fc.string({ unit, minLength: 101, maxLength: 160 }), filters, (t, f) => {
        const n = Array.from(t.normalize('NFC')).length;
        fc.pre(n > 100);
        const r = validateSearchQuery({ term: t, ...f });
        expect(r.ok).toBe(false);
      }),
      { numRuns: 200 }
    );
  });

  it('boundary examples', () => {
    expect(validateSearchQuery({ term: '' }).ok).toBe(false);
    expect(validateSearchQuery({ term: '', overdue: true }).ok).toBe(true);
    expect(validateSearchQuery({ term: 'a'.repeat(100) }).ok).toBe(true);
    expect(validateSearchQuery({ term: 'a'.repeat(101), columnId: 'c1' }).ok).toBe(false);
    expect(validateSearchQuery({ term: '😀'.repeat(100) }).ok).toBe(true);
    expect(validateSearchQuery({ term: '😀'.repeat(101) }).ok).toBe(false);
  });
});
