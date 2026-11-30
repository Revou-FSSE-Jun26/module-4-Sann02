import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { BoardState, Card, Column } from '../types';
import {
  activeCards,
  deleteColumnWithMigration,
  derivePositions,
  insertAt,
  moveCard,
  moveInList,
  removeAt
} from './position';

const now = new Date('2024-01-01T00:00:00Z');
const key = (n: number) => String(n).padStart(16, '0');

function card(id: string, columnId: string, n: number): Card {
  return {
    id, columnId, rankKey: key(n * 1000), title: id, description: '', dueDate: null,
    assigneeId: null, creatorId: 'u', creatorPseudonym: null, contentVersion: 1,
    placementVersion: 1, completedAt: null, deletedAt: null, createdAt: now, updatedAt: now
  };
}
function col(id: string, n: number, ids: string[], isDone = false): Column {
  return { id, name: id, rankKey: key(n), isDone, deletedAt: null, cards: ids.map((c, i) => card(c, id, i + 1)) };
}
const board = (columns: Column[]): BoardState => ({ id: 'b', timeZone: 'UTC', deletedAt: null, columns, members: [] });
const ids = (b: BoardState, c: string) => activeCards(b.columns.find((x) => x.id === c) as Column).map((x) => x.id);

describe('list helpers', () => {
  it('moveInList/removeAt/insertAt/derivePositions', () => {
    expect(moveInList([1, 2, 3, 4], 0, 2)).toEqual([2, 3, 1, 4]);
    expect(removeAt([1, 2, 3], 1)).toEqual([1, 3]);
    expect(insertAt([1, 3], 1, 2)).toEqual([1, 2, 3]);
    expect(derivePositions([{ a: 1 }, { a: 2 }]).map((x) => x.position)).toEqual([0, 1]);
    expect(() => moveInList([1], 0, 3)).toThrow(RangeError);
  });
  it('moveInList preserves elements and places item at target', () => {
    fc.assert(fc.property(fc.uniqueArray(fc.integer(), { minLength: 1 }), fc.nat(), fc.nat(), (xs, a, b) => {
      const from = a % xs.length, to = b % xs.length;
      const out = moveInList(xs, from, to);
      expect(out[to]).toBe(xs[from]);
      expect([...out].sort()).toEqual([...xs].sort());
    }));
  });
});

describe('moveCard', () => {
  const b = board([col('todo', 1, ['a', 'b', 'c']), col('done', 2, ['d'], true)]);
  it('reorders within a column using anchors', () => {
    const r = moveCard(b, 'a', 'todo', { kind: 'after', cardId: 'c' }, 'u', now);
    expect(r.ok && ids(r.value.board, 'todo')).toEqual(['b', 'c', 'a']);
  });
  it('same slot is a no-op', () => {
    const r = moveCard(b, 'b', 'todo', { kind: 'before', cardId: 'c' }, 'u', now);
    expect(r.ok && r.value.board).toBe(b);
  });
  it('crossing into Done sets completedAt and emits one event; leaving clears it', () => {
    const r = moveCard(b, 'a', 'done', { kind: 'start' }, 'u', now);
    if (!r.ok) throw new Error('expected ok');
    expect(ids(r.value.board, 'done')).toEqual(['a', 'd']);
    expect(r.value.completionEvents).toHaveLength(1);
    const a = activeCards(r.value.board.columns[1] as Column)[0] as Card;
    expect(a.completedAt).toEqual(now);
    expect(a.placementVersion).toBe(2);
    expect(a.contentVersion).toBe(1);
    const back = moveCard(r.value.board, 'a', 'todo', { kind: 'end' }, 'u', now);
    expect(back.ok && back.value.completionEvents).toHaveLength(1);
  });
  it('rejects bad anchors and destinations', () => {
    expect(moveCard(b, 'a', 'todo', { kind: 'before', cardId: 'a' }, 'u', now)).toEqual({ ok: false, error: 'INVALID_DESTINATION' });
    expect(moveCard(b, 'a', 'done', { kind: 'after', cardId: 'b' }, 'u', now)).toEqual({ ok: false, error: 'MOVE_ANCHOR_CONFLICT' });
    expect(moveCard(b, 'a', 'nope', { kind: 'end' }, 'u', now)).toEqual({ ok: false, error: 'NOT_FOUND' });
  });
  it('keeps total count and unique ordered ranks for arbitrary moves', () => {
    fc.assert(fc.property(fc.array(fc.tuple(fc.nat(5), fc.nat(1), fc.nat(6)), { maxLength: 30 }), (steps) => {
      let cur = board([col('x', 1, ['1', '2', '3', '4', '5', '6']), col('y', 2, ['7'])]);
      for (const [c, d, a] of steps) {
        const cid = String(c + 1);
        const dest = d === 0 ? 'x' : 'y';
        const dc = cur.columns.find((k) => k.id === dest) as Column;
        const list = activeCards(dc).filter((k) => k.id !== cid);
        const anchor = a >= list.length ? { kind: 'end' as const } : { kind: 'before' as const, cardId: (list[a] as Card).id };
        const r = moveCard(cur, cid, dest, anchor, 'u', now);
        if (!r.ok) throw new Error(r.error);
        cur = r.value.board;
        const idx = ids(cur, dest).indexOf(cid);
        expect(idx).toBe(a >= list.length ? list.length : a);
      }
      expect(ids(cur, 'x').length + ids(cur, 'y').length).toBe(7);
      for (const k of cur.columns) {
        const keys = activeCards(k).map((x) => x.rankKey);
        expect(new Set(keys).size).toBe(keys.length);
      }
    }));
  });
});

describe('deleteColumnWithMigration', () => {
  const b = board([col('a', 1, ['1', '2']), col('b', 2, ['3']), col('done', 3, ['4'], true), col('empty', 4, [])]);
  it('requires destination for nonempty column', () => {
    expect(deleteColumnWithMigration(b, 'a')).toEqual({ ok: false, error: 'COLUMN_NOT_EMPTY' });
  });
  it('rejects invalid destinations', () => {
    expect(deleteColumnWithMigration(b, 'a', 'a')).toEqual({ ok: false, error: 'INVALID_DESTINATION' });
    expect(deleteColumnWithMigration(b, 'a', 'zzz')).toEqual({ ok: false, error: 'INVALID_DESTINATION' });
  });
  it('migrates cards in prior order to the end of destination', () => {
    const r = deleteColumnWithMigration(b, 'a', 'b', now);
    expect(r.ok && ids(r.value, 'b')).toEqual(['3', '1', '2']);
    expect(r.ok && r.value.columns[0]?.deletedAt).toEqual(now);
  });
  it('deleting Done column clears designation and does not transfer completion', () => {
    const done = board([col('a', 1, []), col('done', 2, ['4'], true)]);
    const withDone = { ...done, columns: done.columns.map((c) => (c.id === 'done' ? { ...c, cards: c.cards.map((k) => ({ ...k, completedAt: now })) } : c)) };
    const r = deleteColumnWithMigration(withDone, 'done', 'a', now);
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.columns.some((c) => c.isDone)).toBe(false);
    expect(activeCards(r.value.columns[0] as Column)[0]?.completedAt).toBeNull();
  });
  it('moving into Done sets completedAt; empty column deletes without destination', () => {
    const r = deleteColumnWithMigration(b, 'a', 'done', now);
    expect(r.ok && activeCards(r.value.columns[2] as Column).map((c) => c.completedAt !== null)).toEqual([false, true, true]);
    const e = deleteColumnWithMigration(b, 'empty', undefined, now);
    expect(e.ok && e.value.columns[3]?.deletedAt).toEqual(now);
  });
});
