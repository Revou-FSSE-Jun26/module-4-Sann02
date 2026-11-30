import type { BoardState, Card, Column, CompletionEvent, Id, MoveAnchor, MoveResult } from '../types';
import { err, ok, type Result } from '../result';

export type MoveError = 'NOT_FOUND' | 'INVALID_DESTINATION' | 'MOVE_ANCHOR_CONFLICT';
export type ColumnError = 'NOT_FOUND' | 'COLUMN_NOT_EMPTY' | 'INVALID_DESTINATION';

// ---------------------------------------------------------------- list helpers

function assertIndex(index: number, max: number, name: string): void {
  if (!Number.isInteger(index) || index < 0 || index > max) {
    throw new RangeError(`${name} must be an integer from 0 to ${max}`);
  }
}

/** Removes the item at `index` without mutating the input. */
export function removeAt<T>(items: readonly T[], index: number): T[] {
  assertIndex(index, items.length - 1, 'index');
  return [...items.slice(0, index), ...items.slice(index + 1)];
}

/** Inserts `item` so that it ends up at `index` (0..length) without mutating the input. */
export function insertAt<T>(items: readonly T[], index: number, item: T): T[] {
  assertIndex(index, items.length, 'index');
  return [...items.slice(0, index), item, ...items.slice(index)];
}

/** Reorders inside one list: the item at `from` ends up at index `to`. */
export function moveInList<T>(items: readonly T[], from: number, to: number): T[] {
  assertIndex(from, items.length - 1, 'from');
  assertIndex(to, items.length - 1, 'to');
  return insertAt(removeAt(items, from), to, items[from] as T);
}

/** Dense zero-based positions derived from the (already rank-ordered) list order. */
export function derivePositions<T>(items: readonly T[]): Array<T & { position: number }> {
  return items.map((item, position) => ({ ...item, position }));
}

// ------------------------------------------------------------------- rank keys

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = BigInt(ALPHABET.length);
const WIDTH = 16;
const CEILING = BASE ** BigInt(WIDTH) - 1n;

function decodeRank(key: string): bigint {
  let value = 0n;
  for (const ch of key) value = value * BASE + BigInt(ALPHABET.indexOf(ch));
  return value;
}

function encodeRank(value: bigint): string {
  let rest = value;
  let key = '';
  for (let i = 0; i < WIDTH; i++) {
    key = ALPHABET[Number(rest % BASE)] + key;
    rest /= BASE;
  }
  return key;
}

function rankBetween(left: string | null, right: string | null): string | null {
  const low = left === null ? 0n : decodeRank(left);
  const high = right === null ? CEILING : decodeRank(right);
  if (high - low <= 1n) return null;
  return encodeRank((low + high) / 2n);
}

function evenRankKeys(count: number): string[] {
  const step = CEILING / BigInt(count + 1);
  return Array.from({ length: count }, (_, i) => encodeRank(step * BigInt(i + 1)));
}

// ------------------------------------------------------------------ board utils

const byRank = <T extends { rankKey: string }>(a: T, b: T): number =>
  a.rankKey < b.rankKey ? -1 : a.rankKey > b.rankKey ? 1 : 0;

/** Active cards of a column in rank order. */
export function activeCards(column: Column): Card[] {
  return column.cards.filter((c) => c.deletedAt === null).sort(byRank);
}

/** Active columns of a board in rank order. */
export function activeColumns(board: BoardState): Column[] {
  return board.columns.filter((c) => c.deletedAt === null).sort(byRank);
}

/**
 * Returns the ordered list with `rankKey` assigned so that the list sorts in
 * exactly this order. Only `target` is re-keyed when a key fits between its
 * neighbours; otherwise the whole list is rebalanced.
 */
function rekey(ordered: Card[], targetId: Id): Card[] {
  const i = ordered.findIndex((c) => c.id === targetId);
  const left = ordered[i - 1]?.rankKey ?? null;
  const right = ordered[i + 1]?.rankKey ?? null;
  const key = rankBetween(left, right);
  if (key !== null) return ordered.map((c) => (c.id === targetId ? { ...c, rankKey: key } : c));
  const keys = evenRankKeys(ordered.length);
  return ordered.map((c, idx) => ({ ...c, rankKey: keys[idx] as string }));
}

function completionEvent(
  board: BoardState,
  card: Card,
  columnId: Id,
  actorId: Id | null,
  at: Date
): CompletionEvent {
  return { boardId: board.id, cardId: card.id, columnId, actorId, occurredAt: at };
}

// -------------------------------------------------------------------- moveCard

function anchorIndex(dest: readonly Card[], anchor: MoveAnchor): number | null {
  switch (anchor.kind) {
    case 'start':
      return 0;
    case 'end':
      return dest.length;
    case 'before':
    case 'after': {
      const idx = dest.findIndex((c) => c.id === anchor.cardId);
      if (idx < 0) return null;
      return anchor.kind === 'before' ? idx : idx + 1;
    }
  }
}

/**
 * Anchor-based move (R9.1-9.5). Pure: returns a new board. A move onto the
 * card's current slot is a no-op (board returned as-is, no events). Completion
 * events are produced when the move crosses the Done_Column boundary.
 */
export function moveCard(
  board: BoardState,
  cardId: Id,
  destColumnId: Id,
  anchor: MoveAnchor,
  actorId: Id,
  now: Date
): Result<MoveResult, MoveError> {
  const source = activeColumns(board).find((c) => activeCards(c).some((x) => x.id === cardId));
  const card = source && activeCards(source).find((c) => c.id === cardId);
  const dest = activeColumns(board).find((c) => c.id === destColumnId);
  if (!source || !card || !dest) return err('NOT_FOUND');
  if ((anchor.kind === 'before' || anchor.kind === 'after') && anchor.cardId === cardId) {
    return err('INVALID_DESTINATION');
  }

  const sameColumn = source.id === dest.id;
  const oldIndex = activeCards(source).findIndex((c) => c.id === cardId);
  const destWithout = activeCards(dest).filter((c) => c.id !== cardId);
  const index = anchorIndex(destWithout, anchor);
  if (index === null) return err('MOVE_ANCHOR_CONFLICT');
  if (sameColumn && index === oldIndex) return ok({ board, completionEvents: [] });

  const events: CompletionEvent[] = [];
  let completedAt = card.completedAt;
  if (!sameColumn && source.isDone !== dest.isDone) {
    completedAt = dest.isDone ? now : null;
    events.push(completionEvent(board, card, dest.id, actorId, now));
  }

  const moved: Card = {
    ...card,
    columnId: dest.id,
    completedAt,
    placementVersion: card.placementVersion + 1,
    updatedAt: now
  };
  const ordered = rekey(insertAt(destWithout, index, moved), cardId);
  const inactiveDest = dest.cards.filter((c) => c.deletedAt !== null);

  const columns = board.columns.map((col): Column => {
    if (col.id === dest.id) return { ...col, cards: [...ordered, ...inactiveDest] };
    if (col.id === source.id) return { ...col, cards: col.cards.filter((c) => c.id !== cardId) };
    return col;
  });
  return ok({ board: { ...board, columns }, completionEvents: events });
}

// ------------------------------------------------------ deleteColumnWithMigration

/**
 * Deletes a column (R7.7-7.10), migrating its active cards to `destColId` at the
 * end in prior relative order. Returns the board plus completion events.
 * Deleting the Done_Column clears the designation and never transfers
 * completion status to the destination.
 */
export function deleteColumnWithMigrationDetailed(
  board: BoardState,
  colId: Id,
  destColId: Id | undefined,
  actorId: Id | null = null,
  now: Date = new Date()
): Result<MoveResult, ColumnError> {
  const source = activeColumns(board).find((c) => c.id === colId);
  if (!source) return err('NOT_FOUND');
  const cards = activeCards(source);

  let dest: Column | undefined;
  if (cards.length > 0 && destColId === undefined) return err('COLUMN_NOT_EMPTY');
  if (destColId !== undefined) {
    dest = activeColumns(board).find((c) => c.id === destColId);
    if (!dest || dest.id === source.id) return err('INVALID_DESTINATION');
  }

  const events: CompletionEvent[] = [];
  let migrated: Card[] = [];
  let rebalancedExisting = new Map<Id, string>();
  const target = dest;
  if (target && cards.length > 0) {
    const existing = activeCards(target);
    let keys = rankTail(existing, cards.length);
    if (keys === null) {
      // No room after the last key: rebalance the whole destination column.
      const all = evenRankKeys(existing.length + cards.length);
      rebalancedExisting = new Map(existing.map((c, i) => [c.id, all[i] as string]));
      keys = all.slice(existing.length);
    }
    migrated = cards.map((card, i) => {
      // Completion follows the Done_Column designation only: after deletion the
      // source is no longer Done, so only the destination's state can apply.
      const completedAt = target.isDone ? (source.isDone ? card.completedAt : now) : null;
      if ((card.completedAt !== null) !== (completedAt !== null)) {
        events.push(completionEvent(board, card, target.id, actorId, now));
      }
      return {
        ...card,
        columnId: target.id,
        rankKey: keys[i] as string,
        completedAt,
        placementVersion: card.placementVersion + 1,
        updatedAt: now
      };
    });
  }

  const migratedIds = new Set(migrated.map((c) => c.id));
  const columns = board.columns.map((col): Column => {
    if (col.id === source.id) {
      return {
        ...col,
        isDone: false,
        deletedAt: now,
        cards: col.cards.filter((c) => !migratedIds.has(c.id))
      };
    }
    if (dest && col.id === dest.id) {
      const kept = col.cards.map((c) =>
        rebalancedExisting.has(c.id) ? { ...c, rankKey: rebalancedExisting.get(c.id) as string } : c
      );
      return { ...col, cards: [...kept, ...migrated] };
    }
    return col;
  });
  return ok({ board: { ...board, columns }, completionEvents: events });
}

/** `count` rank keys sorting after every card in `existing`, or null when there is no room. */
function rankTail(existing: readonly Card[], count: number): string[] | null {
  const last = existing.length ? decodeRank((existing[existing.length - 1] as Card).rankKey) : 0n;
  const room = CEILING - last;
  if (room <= BigInt(count) * 2n) return null;
  const step = room / BigInt(count + 1);
  return Array.from({ length: count }, (_, i) => encodeRank(last + step * BigInt(i + 1)));
}

/** Spec-named wrapper returning only the new board state. */
export function deleteColumnWithMigration(
  board: BoardState,
  colId: Id,
  destColId?: Id,
  now: Date = new Date()
): Result<BoardState, ColumnError> {
  const result = deleteColumnWithMigrationDetailed(board, colId, destColId, null, now);
  return result.ok ? ok(result.value.board) : result;
}
