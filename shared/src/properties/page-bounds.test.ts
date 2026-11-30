import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  PAGE_SIZE,
  boardOrderTuple,
  compareBoardOrder,
  fingerprint,
  paginate,
  type CursorPage,
  type SearchCardView
} from '../search';

// Feature: revotask-kanban-board, Property 46: All result pages across search, My Tasks, oversight, notifications, and activity log are bounded and self-identifying
// **Validates: Requirements 12.8, 13.2, 16.1**

const T0 = new Date('2031-01-01T00:00:00Z');
const FP = fingerprint({ q: 'x' });

const arbCards: fc.Arbitrary<SearchCardView[]> = fc
  .array(
    fc.record({
      boardPick: fc.integer({ min: 0, max: 4 }),
      colPick: fc.integer({ min: 0, max: 2 }),
      rank: fc.constantFrom('a', 'b', 'c', 'd'),
      title: fc.string({ maxLength: 8 })
    }),
    { maxLength: 100 }
  )
  .map((rows) =>
    rows
      .map((r, i): SearchCardView => {
        const boardId = `b${r.boardPick}`;
        return {
          id: `card${String(i).padStart(4, '0')}`,
          columnId: `${boardId}c${r.colPick}`,
          rankKey: r.rank,
          title: r.title,
          description: '',
          dueDate: null,
          assigneeId: null,
          creatorId: null,
          creatorPseudonym: null,
          contentVersion: 1,
          placementVersion: 1,
          completedAt: null,
          deletedAt: null,
          createdAt: T0,
          updatedAt: T0,
          position: i,
          boardId,
          boardName: `Board ${r.boardPick}`,
          columnName: `Col ${r.colPick}`,
          columnRank: String.fromCharCode(97 + r.colPick)
        };
      })
      .sort(compareBoardOrder)
  );

const nonEmpty = (s: unknown): boolean => typeof s === 'string' && s.length > 0;

function walk(
  items: SearchCardView[],
  pageSize: number
): { pages: CursorPage<SearchCardView>[]; ok: boolean } {
  const pages: CursorPage<SearchCardView>[] = [];
  let cursor: CursorPage<SearchCardView>['nextCursor'];
  const effectiveSize = Math.min(Math.max(1, Math.floor(pageSize)), PAGE_SIZE);
  const maxPages = Math.ceil(items.length / effectiveSize) + 1;
  for (let guard = 0; guard < maxPages; guard++) {
    const r = paginate(items, cursor, pageSize, boardOrderTuple, FP);
    if (!r.ok) return { pages, ok: false };
    pages.push(r.value);
    cursor = r.value.nextCursor;
    if (cursor === undefined) return { pages, ok: true };
  }
  return { pages, ok: false };
}

function boundaryCard(i: number): SearchCardView {
  return {
    id: `boundary-${String(i).padStart(3, '0')}`,
    columnId: 'b0c0',
    rankKey: String(i).padStart(3, '0'),
    title: `Card ${i}`,
    description: '',
    dueDate: null,
    assigneeId: null,
    creatorId: null,
    creatorPseudonym: null,
    contentVersion: 1,
    placementVersion: 1,
    completedAt: null,
    deletedAt: null,
    createdAt: T0,
    updatedAt: T0,
    position: i,
    boardId: 'b0',
    boardName: 'Board 0',
    columnName: 'Col 0',
    columnRank: 'a'
  };
}

describe('Property 46: pages are bounded and self-identifying', () => {
  it('every page has at most 50 items for any requested page size', () => {
    fc.assert(
      fc.property(arbCards, fc.integer({ min: -5, max: 500 }), (items, pageSize) => {
        const r = paginate(items, undefined, pageSize, boardOrderTuple, FP);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.value.items.length).toBeLessThanOrEqual(PAGE_SIZE);
        expect(r.value.items.length).toBeLessThanOrEqual(items.length);
      }),
      { numRuns: 100 }
    );
  });

  it('all pages walked via cursors are bounded and concatenate to the full ordered set', () => {
    fc.assert(
      fc.property(arbCards, fc.integer({ min: 1, max: 500 }), (items, pageSize) => {
        const snapshot = structuredClone(items);
        const { pages, ok } = walk(items, pageSize);
        expect(ok).toBe(true);
        for (const p of pages) expect(p.items.length).toBeLessThanOrEqual(PAGE_SIZE);
        expect(pages.flatMap((p) => p.items.map((c) => c.id))).toEqual(items.map((c) => c.id));
        // Only non-final pages carry a cursor.
        pages.forEach((p, i) => {
          if (i < pages.length - 1) expect(p.nextCursor).toBeDefined();
          else expect(p.nextCursor).toBeUndefined();
        });
        expect(items).toEqual(snapshot);
      }),
      { numRuns: 100 }
    );
  });

  it('every returned item carries its board, column and card references', () => {
    fc.assert(
      fc.property(arbCards, (items) => {
        const { pages } = walk(items, PAGE_SIZE);
        for (const p of pages) {
          for (const c of p.items) {
            expect(nonEmpty(c.boardId)).toBe(true);
            expect(nonEmpty(c.boardName)).toBe(true);
            expect(nonEmpty(c.columnId)).toBe(true);
            expect(nonEmpty(c.columnName)).toBe(true);
            expect(nonEmpty(c.id)).toBe(true);
          }
        }
      }),
      { numRuns: 100 }
    );
  });

  it('a set of exactly 50 items yields one page, 51 yields a second page', () => {
    const items = Array.from({ length: 51 }, (_, i) => boundaryCard(i));
    const exact = paginate(items.slice(0, 50), undefined, 50, boardOrderTuple, FP);
    expect(exact.ok && exact.value.items.length === 50 && exact.value.nextCursor === undefined).toBe(true);
    const over = paginate(items.slice(0, 51), undefined, 50, boardOrderTuple, FP);
    expect(over.ok && over.value.items.length === 50 && over.value.nextCursor !== undefined).toBe(true);
  });
});
