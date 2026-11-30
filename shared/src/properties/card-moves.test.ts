import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { arbBoardState } from '../arbitraries';
import { activeCards, activeColumns, moveCard } from '../domain/position';
import type { BoardState, Card, MoveAnchor } from '../types';

// Feature: revotask-kanban-board, Property 35: Card moves preserve rank ordering and totals
// **Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5**

const NOW = new Date('2031-01-01T00:00:00Z');
const ACTOR = 'actor-1';

const allCards = (b: BoardState): Card[] => b.columns.flatMap((c) => c.cards);
const orderOf = (b: BoardState, colId: string): string[] =>
  activeCards(b.columns.find((c) => c.id === colId)!).map((c) => c.id);
const clone = <T>(v: T): T => structuredClone(v);

const arbNonEmptyBoard = arbBoardState.filter((b) => allCards(b).length > 0);

/** A board plus a card to move, a destination column and a raw anchor choice. */
const arbMoveCase = fc.record({
  board: arbNonEmptyBoard,
  cardPick: fc.nat(1000),
  destPick: fc.nat(1000),
  kindPick: fc.constantFrom('start', 'end', 'before', 'after') as fc.Arbitrary<MoveAnchor['kind']>,
  anchorPick: fc.nat(1000)
});

function resolve(c: { board: BoardState; cardPick: number; destPick: number; kindPick: MoveAnchor['kind']; anchorPick: number }) {
  const cards = allCards(c.board);
  const card = cards[c.cardPick % cards.length]!;
  const cols = activeColumns(c.board);
  const dest = cols[c.destPick % cols.length]!;
  const others = activeCards(dest).filter((x) => x.id !== card.id);
  let anchor: MoveAnchor;
  if ((c.kindPick === 'before' || c.kindPick === 'after') && others.length > 0) {
    anchor = { kind: c.kindPick, cardId: others[c.anchorPick % others.length]!.id };
  } else {
    anchor = { kind: c.kindPick === 'start' ? 'start' : 'end' };
  }
  const source = cols.find((col) => col.cards.some((x) => x.id === card.id))!;
  return { card, dest, source, others, anchor };
}

function expectedOrder(others: Card[], card: Card, anchor: MoveAnchor): string[] {
  const ids = others.map((x) => x.id);
  let at: number;
  if (!('cardId' in anchor)) at = anchor.kind === 'start' ? 0 : ids.length;
  else at = ids.indexOf(anchor.cardId) + (anchor.kind === 'after' ? 1 : 0);
  return [...ids.slice(0, at), card.id, ...ids.slice(at)];
}

describe('Property 35: card moves preserve rank ordering and totals', () => {
  it('valid anchor moves place the card adjacent to the anchor and preserve invariants', () => {
    fc.assert(
      fc.property(arbMoveCase, (c) => {
        const { card, dest, source, others, anchor } = resolve(c);
        const snapshot = clone(c.board);
        const result = moveCard(c.board, card.id, dest.id, anchor, ACTOR, NOW);

        // Input is never mutated.
        expect(c.board).toEqual(snapshot);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        const { board: after, completionEvents } = result.value;

        const expected = expectedOrder(others, card, anchor);
        const isNoop = source.id === dest.id && expected.join() === orderOf(c.board, dest.id).join();

        // R9.1/9.2: exact placement by derived position (rank order), adjacent to anchor.
        expect(orderOf(after, dest.id)).toEqual(expected);
        if ('cardId' in anchor) {
          const order = orderOf(after, dest.id);
          const ai = order.indexOf(anchor.cardId);
          expect(order.indexOf(card.id)).toBe(anchor.kind === 'before' ? ai - 1 : ai + 1);
        }

        // Unique, strictly ordered rank keys in every column.
        for (const col of after.columns) {
          const keys = activeCards(col).map((x) => x.rankKey);
          expect(new Set(keys).size).toBe(keys.length);
        }

        // Other columns keep their relative order; source loses the card.
        for (const col of c.board.columns) {
          if (col.id === dest.id) continue;
          const exp = orderOf(c.board, col.id).filter((id) => id !== card.id);
          expect(orderOf(after, col.id)).toEqual(exp);
        }
        // Other cards in destination keep their relative order.
        expect(orderOf(after, dest.id).filter((id) => id !== card.id)).toEqual(others.map((x) => x.id));

        // R9.5: total count and content preserved.
        expect(allCards(after).length).toBe(allCards(c.board).length);
        const moved = allCards(after).find((x) => x.id === card.id)!;
        expect(moved.columnId).toBe(dest.id);
        for (const k of ['title', 'description', 'dueDate', 'assigneeId', 'creatorId', 'contentVersion', 'createdAt'] as const) {
          expect(moved[k]).toEqual(card[k]);
        }

        if (isNoop) {
          expect(after).toBe(c.board);
          expect(completionEvents).toEqual([]);
          return;
        }
        // R9.5: placement version +1, updatedAt set, content version untouched.
        expect(moved.placementVersion).toBe(card.placementVersion + 1);
        expect(moved.updatedAt).toEqual(NOW);
        // Unmoved cards are untouched in content/versions.
        for (const x of allCards(after)) {
          if (x.id === card.id) continue;
          const orig = allCards(c.board).find((o) => o.id === x.id)!;
          expect(x.placementVersion).toBe(orig.placementVersion);
          expect(x.title).toBe(orig.title);
        }

        // R9.2: completion transitions only when crossing the Done boundary.
        const crosses = source.id !== dest.id && source.isDone !== dest.isDone;
        if (crosses) {
          expect(completionEvents).toHaveLength(1);
          expect(completionEvents[0]).toMatchObject({ cardId: card.id, columnId: dest.id });
          if (dest.isDone) expect(moved.completedAt).toEqual(NOW);
          else expect(moved.completedAt).toBeNull();
        } else {
          expect(completionEvents).toEqual([]);
          expect(moved.completedAt).toEqual(card.completedAt);
        }
      }),
      { numRuns: 200 }
    );
  });

  it('missing or deleted anchors return MOVE_ANCHOR_CONFLICT and leave placement unchanged (R9.3)', () => {
    fc.assert(
      fc.property(
        arbMoveCase,
        fc.constantFrom('before', 'after') as fc.Arbitrary<'before' | 'after'>,
        fc.boolean(),
        (c, kind, useDeleted) => {
          const { card, dest, others } = resolve(c);
          let board = c.board;
          let anchorId = 'no-such-card-anchor';
          if (useDeleted && others.length > 0) {
            // Soft-delete a destination card, then use it as the anchor.
            const victim = others[c.anchorPick % others.length]!;
            anchorId = victim.id;
            board = {
              ...board,
              columns: board.columns.map((col) => ({
                ...col,
                cards: col.cards.map((x) => (x.id === victim.id ? { ...x, deletedAt: NOW } : x))
              }))
            };
          } else if (!useDeleted) {
            // Anchor that exists, but in a different column than the destination.
            const foreign = allCards(board).find((x) => x.columnId !== dest.id && x.id !== card.id);
            if (foreign) anchorId = foreign.id;
          }
          const snapshot = clone(board);
          const result = moveCard(board, card.id, dest.id, { kind, cardId: anchorId }, ACTOR, NOW);
          expect(result).toEqual({ ok: false, error: 'MOVE_ANCHOR_CONFLICT' });
          expect(board).toEqual(snapshot);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('using the source card as its own anchor returns INVALID_DESTINATION (R9.3)', () => {
    fc.assert(
      fc.property(
        arbMoveCase,
        fc.constantFrom('before', 'after') as fc.Arbitrary<'before' | 'after'>,
        (c, kind) => {
          const { card, dest } = resolve(c);
          const snapshot = clone(c.board);
          const result = moveCard(c.board, card.id, dest.id, { kind, cardId: card.id }, ACTOR, NOW);
          expect(result).toEqual({ ok: false, error: 'INVALID_DESTINATION' });
          expect(c.board).toEqual(snapshot);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('a destination column outside the board returns NOT_FOUND and leaves placement unchanged (R9.4)', () => {
    fc.assert(
      fc.property(arbMoveCase, (c) => {
        const { card } = resolve(c);
        const snapshot = clone(c.board);
        const result = moveCard(c.board, card.id, 'column-of-another-board', { kind: 'end' }, ACTOR, NOW);
        expect(result).toEqual({ ok: false, error: 'NOT_FOUND' });
        expect(c.board).toEqual(snapshot);
      }),
      { numRuns: 100 }
    );
  });
});
