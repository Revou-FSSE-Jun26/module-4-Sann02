import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { arbBoardState } from '../arbitraries';
import { createColumn, moveColumn, renameColumn } from '../domain/columns';
import { activeColumns } from '../domain/position';
import type { BoardState } from '../types';

const key = (s: string): string => s.trim().normalize('NFC').toLowerCase();
const validLen = (s: string): boolean => {
  const t = s.trim();
  const n = Array.from(t.normalize('NFC')).length;
  return t.length > 0 && n >= 1 && n <= 50;
};

const ws = fc.string({ unit: fc.constantFrom(' ', '\t', '\u00a0'), maxLength: 3 });
const arbCandidate = fc.tuple(ws, fc.string({ unit: fc.constantFrom('a', 'B', 'é', 'e\u0301', '😀', '#', '0', ' '), maxLength: 60 }), ws)
  .map(([a, b, c]) => a + b + c);

/** Candidate that is sometimes a case-variant of an existing column name. */
const arbCase = arbBoardState.chain((board) =>
  fc.tuple(
    fc.constant(board),
    fc.oneof(
      arbCandidate,
      fc.nat({ max: board.columns.length - 1 }).chain((i) =>
        fc.constantFrom((s: string) => s, (s: string) => s.toUpperCase(), (s: string) => ` ${s.toLowerCase()} `).map((f) => f(board.columns[i]!.name))
      )
    ),
    fc.nat({ max: board.columns.length - 1 })
  )
);

const order = (b: BoardState): string[] => activeColumns(b).map((c) => c.id);
const doneFlags = (b: BoardState): Array<[string, boolean]> => b.columns.map((c) => [c.id, c.isDone]);

describe('Property 28: column create/rename/move rules', () => {
  // Feature: revotask-kanban-board, Property 28: Column creation, rename, and move obey uniqueness and rank rules
  // **Validates: Requirements 7.1, 7.2**
  it('createColumn succeeds iff name is valid and unique; appends last, not Done; members forbidden', () => {
    fc.assert(
      fc.property(arbCase, ([board, name]) => {
        const others = activeColumns(board).map((c) => key(c.name));
        const expected = validLen(name) && !others.includes(key(name));
        const r = createColumn(board, 'administrator', name, 'NEWCOL');
        expect(r.ok).toBe(expected);
        if (r.ok) {
          const cols = activeColumns(r.value);
          const last = cols[cols.length - 1]!;
          expect(last.id).toBe('NEWCOL');
          expect(last.isDone).toBe(false);
          expect(last.name).toBe(name.trim().normalize('NFC'));
          expect(order(r.value).slice(0, -1)).toEqual(order(board));
          expect(doneFlags(r.value).slice(0, -1)).toEqual(doneFlags(board));
          const keys = cols.map((c) => c.rankKey);
          expect(new Set(keys).size).toBe(keys.length);
        } else {
          expect(r.error.code).toBe('VALIDATION_ERROR');
        }
        const m = createColumn(board, 'member', name, 'NEWCOL');
        expect(m.ok).toBe(false);
        if (!m.ok) expect(m.error.code).toBe('FORBIDDEN');
      }),
      { numRuns: 300 }
    );
  });

  // Feature: revotask-kanban-board, Property 28: Column creation, rename, and move obey uniqueness and rank rules
  // **Validates: Requirements 7.3, 7.4**
  it('renameColumn succeeds iff valid and unique among other columns; order, Done, cards unchanged', () => {
    fc.assert(
      fc.property(arbCase, ([board, name, idx]) => {
        const target = board.columns[idx]!;
        const others = board.columns.filter((c) => c.id !== target.id).map((c) => key(c.name));
        const expected = validLen(name) && !others.includes(key(name));
        const r = renameColumn(board, 'administrator', target.id, name);
        expect(r.ok).toBe(expected);
        if (r.ok) {
          expect(r.value.columns.find((c) => c.id === target.id)!.name).toBe(name.trim().normalize('NFC'));
          expect(order(r.value)).toEqual(order(board));
          expect(doneFlags(r.value)).toEqual(doneFlags(board));
          expect(r.value.columns.map((c) => c.cards)).toEqual(board.columns.map((c) => c.cards));
        } else {
          expect(r.error.code).toBe('VALIDATION_ERROR');
        }
        const m = renameColumn(board, 'member', target.id, name);
        expect(m.ok).toBe(false);
        if (!m.ok) expect(m.error.code).toBe('FORBIDDEN');
      }),
      { numRuns: 300 }
    );
  });

  // Feature: revotask-kanban-board, Property 28: Column creation, rename, and move obey uniqueness and rank rules
  // **Validates: Requirements 7.5, 7.6**
  it('moveColumn puts column at target position with unique ordered ranks; invalid targets and members rejected', () => {
    fc.assert(
      fc.property(
        arbBoardState,
        fc.nat({ max: 10 }),
        fc.oneof(fc.integer({ min: -3, max: 12 }), fc.double({ noNaN: false })),
        (board, i, target) => {
          const cols = activeColumns(board);
          const col = cols[i % cols.length]!;
          const inRange = Number.isInteger(target) && target >= 0 && target <= cols.length - 1;
          const r = moveColumn(board, 'administrator', col.id, target);
          expect(r.ok).toBe(inRange);
          if (r.ok) {
            const expectedOrder = cols.map((c) => c.id).filter((id) => id !== col.id);
            expectedOrder.splice(target, 0, col.id);
            expect(order(r.value)).toEqual(expectedOrder);
            expect(activeColumns(r.value).findIndex((c) => c.id === col.id)).toBe(expectedOrder.indexOf(col.id));
            const keys = activeColumns(r.value).map((c) => c.rankKey);
            expect(new Set(keys).size).toBe(keys.length);
            expect(doneFlags(r.value)).toEqual(doneFlags(board));
          } else {
            expect(r.error).toEqual({ code: 'VALIDATION_ERROR', rule: 'invalid_target_order' });
          }
          const m = moveColumn(board, 'member', col.id, 0);
          expect(m.ok).toBe(false);
          if (!m.ok) expect(m.error.code).toBe('FORBIDDEN');
        }
      ),
      { numRuns: 300 }
    );
  });

  it('repeated moves to the same slot keep unique ordered ranks (rebalance path)', () => {
    fc.assert(
      fc.property(arbBoardState, fc.array(fc.tuple(fc.nat(), fc.nat()), { maxLength: 60 }), (start, moves) => {
        let board = start;
        for (const [a, b] of moves) {
          const n = activeColumns(board).length;
          const col = activeColumns(board)[a % n]!;
          const r = moveColumn(board, 'administrator', col.id, b % n);
          expect(r.ok).toBe(true);
          if (r.ok) board = r.value;
          const keys = activeColumns(board).map((c) => c.rankKey);
          expect(new Set(keys).size).toBe(keys.length);
        }
        expect(doneFlags(board)).toEqual(doneFlags(start));
      }),
      { numRuns: 100 }
    );
  });
});
