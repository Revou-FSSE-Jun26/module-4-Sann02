import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { BoardState, Card, Column } from '../types';
import { activeCards, activeColumns, deleteColumnWithMigrationDetailed } from '../domain/position';

// Feature: revotask-kanban-board, Property 29: Column deletion requires emptiness or a valid migration destination
// **Validates: Requirements 7.7, 7.8, 7.9, 7.10**

const now = new Date('2024-06-01T00:00:00Z');
const earlier = new Date('2024-01-01T00:00:00Z');
const key = (n: number) => String(n).padStart(16, '0');

interface CardSpec {
  deleted: boolean;
}
interface BoardSpec {
  columns: CardSpec[][];
  doneIndex: number; // -1 => no Done_Column
}

const boardSpec = fc.record({
  columns: fc.array(fc.array(fc.record({ deleted: fc.boolean() }), { maxLength: 5 }), {
    minLength: 2,
    maxLength: 5
  }),
  doneIndex: fc.integer({ min: -1, max: 4 })
});

function build(spec: BoardSpec): BoardState {
  const columns: Column[] = spec.columns.map((cards, ci) => {
    const isDone = ci === spec.doneIndex;
    const id = `col${ci}`;
    return {
      id,
      name: id,
      rankKey: key(ci + 1),
      isDone,
      deletedAt: null,
      cards: cards.map((c, i): Card => ({
        id: `${id}-card${i}`,
        columnId: id,
        rankKey: key((i + 1) * 1000),
        title: `${id}-card${i}`,
        description: '',
        dueDate: null,
        assigneeId: null,
        creatorId: 'u',
        creatorPseudonym: null,
        contentVersion: 1,
        placementVersion: 1,
        completedAt: isDone ? earlier : null,
        deletedAt: c.deleted ? earlier : null,
        createdAt: earlier,
        updatedAt: earlier
      }))
    };
  });
  return { id: 'b', timeZone: 'UTC', deletedAt: null, columns, members: [] };
}

const withSource = fc.tuple(boardSpec, fc.nat()).map(([spec, n]) => {
  const board = build(spec);
  const source = board.columns[n % board.columns.length] as Column;
  return { board, source };
});

const cardIds = (c: Column) => activeCards(c).map((x) => x.id);
const find = (b: BoardState, id: string) => b.columns.find((c) => c.id === id) as Column;

describe('Property 29: column deletion requires emptiness or a valid migration destination', () => {
  it('nonempty column without destination is rejected COLUMN_NOT_EMPTY and the board is unchanged (R7.8)', () => {
    fc.assert(
      fc.property(withSource, ({ board, source }) => {
        fc.pre(activeCards(source).length > 0);
        const snapshot = structuredClone(board);
        const r = deleteColumnWithMigrationDetailed(board, source.id, undefined, 'admin', now);
        expect(r).toEqual({ ok: false, error: 'COLUMN_NOT_EMPTY' });
        expect(board).toEqual(snapshot);
      })
    );
  });

  it('destination that is the source or does not exist is rejected INVALID_DESTINATION and the board is unchanged (R7.10)', () => {
    fc.assert(
      fc.property(withSource, fc.boolean(), ({ board, source }, useSelf) => {
        const snapshot = structuredClone(board);
        const dest = useSelf ? source.id : 'no-such-column';
        const r = deleteColumnWithMigrationDetailed(board, source.id, dest, 'admin', now);
        expect(r).toEqual({ ok: false, error: 'INVALID_DESTINATION' });
        expect(board).toEqual(snapshot);
      })
    );
  });

  it('destination on another board (unknown to this board) is rejected INVALID_DESTINATION (R7.10)', () => {
    fc.assert(
      fc.property(withSource, boardSpec, ({ board, source }, otherSpec) => {
        const other = build(otherSpec);
        const foreign: Column = { ...(other.columns[0] as Column), id: 'foreign-col' };
        const snapshot = structuredClone(board);
        const r = deleteColumnWithMigrationDetailed(board, source.id, foreign.id, 'admin', now);
        expect(r).toEqual({ ok: false, error: 'INVALID_DESTINATION' });
        expect(board).toEqual(snapshot);
      })
    );
  });

  it('empty column deletes without a destination: soft-deleted, Done cleared, others untouched (R7.7)', () => {
    fc.assert(
      fc.property(withSource, ({ board, source }) => {
        fc.pre(activeCards(source).length === 0);
        const r = deleteColumnWithMigrationDetailed(board, source.id, undefined, 'admin', now);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        const after = find(r.value.board, source.id);
        expect(after.deletedAt).toEqual(now);
        expect(after.isDone).toBe(false);
        expect(r.value.completionEvents).toEqual([]);
        for (const c of board.columns.filter((x) => x.id !== source.id)) {
          expect(find(r.value.board, c.id)).toEqual(c);
        }
        expect(activeColumns(r.value.board).map((c) => c.id)).toEqual(
          activeColumns(board).filter((c) => c.id !== source.id).map((c) => c.id)
        );
      })
    );
  });

  it('valid destination: cards move in prior relative order, source soft-deleted, Done never transferred, one event per completion change (R7.9)', () => {
    fc.assert(
      fc.property(withSource, fc.nat(), ({ board, source }, n) => {
        const others = board.columns.filter((c) => c.id !== source.id);
        const dest = others[n % others.length] as Column;
        const movedIds = cardIds(source);
        const destBefore = cardIds(dest);

        const r = deleteColumnWithMigrationDetailed(board, source.id, dest.id, 'admin', now);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        const out = r.value.board;
        const srcAfter = find(out, source.id);
        const destAfter = find(out, dest.id);

        // order and placement
        expect(cardIds(destAfter)).toEqual([...destBefore, ...movedIds]);
        expect(activeCards(srcAfter)).toEqual([]);
        expect(srcAfter.deletedAt).toEqual(now);
        expect(activeCards(destAfter).every((c) => c.columnId === dest.id)).toBe(true);

        // Done designation: cleared on source, never transferred, at most one Done column
        expect(srcAfter.isDone).toBe(false);
        expect(destAfter.isDone).toBe(dest.isDone);
        expect(out.columns.filter((c) => c.isDone).length).toBe(board.columns.filter((c) => c.isDone).length - (source.isDone ? 1 : 0));

        // completion state follows the destination's own Done designation only
        const moved = activeCards(destAfter).filter((c) => movedIds.includes(c.id));
        for (const c of moved) expect(c.completedAt !== null).toBe(dest.isDone);

        // exactly one event per card whose completion state changed
        const expectedChanged = activeCards(source).filter((c) => (c.completedAt !== null) !== dest.isDone).map((c) => c.id);
        expect(r.value.completionEvents.map((e) => e.cardId).sort()).toEqual([...expectedChanged].sort());
        for (const e of r.value.completionEvents) {
          expect(e.columnId).toBe(dest.id);
          expect(e.boardId).toBe(board.id);
        }

        // untouched: pre-existing destination cards and uninvolved columns
        for (const c of activeCards(dest)) {
          expect(activeCards(destAfter).find((x) => x.id === c.id)).toEqual(c);
        }
        for (const c of board.columns.filter((x) => x.id !== source.id && x.id !== dest.id)) {
          expect(find(out, c.id)).toEqual(c);
        }
      })
    );
  });

  it('deleting the Done column with migration clears Done and does not complete cards in the destination (R7.9)', () => {
    fc.assert(
      fc.property(boardSpec, fc.nat(), (spec, n) => {
        const doneIndex = n % spec.columns.length;
        const board = build({ ...spec, doneIndex });
        const source = find(board, `col${doneIndex}`);
        fc.pre(activeCards(source).length > 0);
        const dest = board.columns.find((c) => c.id !== source.id) as Column;
        const r = deleteColumnWithMigrationDetailed(board, source.id, dest.id, 'admin', now);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.value.board.columns.some((c) => c.isDone)).toBe(false);
        for (const c of activeCards(find(r.value.board, dest.id)).filter((x) => cardIds(source).includes(x.id))) {
          expect(c.completedAt).toBeNull();
        }
        expect(r.value.completionEvents.length).toBe(activeCards(source).length);
      })
    );
  });
});
