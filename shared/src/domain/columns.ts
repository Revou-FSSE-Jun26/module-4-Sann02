import type { BoardState, Column, Id, Role } from '../types';
import { err, ok, type Result } from '../result';
import { validateBoundedText } from '../validation';
import { activeColumns } from './position';

export const COLUMN_NAME_MIN = 1;
export const COLUMN_NAME_MAX = 50;

export type ColumnNameRule = 'blank' | 'too_short' | 'too_long' | 'duplicate';
export type ColumnRuleError =
  | { code: 'FORBIDDEN' }
  | { code: 'NOT_FOUND' }
  | { code: 'VALIDATION_ERROR'; rule: ColumnNameRule | 'invalid_target_order' };

const forbidden = (): { code: 'FORBIDDEN' } => ({ code: 'FORBIDDEN' });
const invalid = (rule: ColumnNameRule | 'invalid_target_order'): ColumnRuleError => ({
  code: 'VALIDATION_ERROR',
  rule
});

// ------------------------------------------------------------------ rank keys
// Same fixed-width base-62 scheme as domain/position.ts.

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = BigInt(ALPHABET.length);
const WIDTH = 16;
const CEILING = BASE ** BigInt(WIDTH) - 1n;

const decodeRank = (key: string): bigint => {
  let value = 0n;
  // Right-pad shorter keys so numeric order matches lexicographic string order.
  for (const ch of key.padEnd(WIDTH, '0')) value = value * BASE + BigInt(ALPHABET.indexOf(ch));
  return value;
};

const encodeRank = (value: bigint): string => {
  let rest = value;
  let key = '';
  for (let i = 0; i < WIDTH; i++) {
    key = ALPHABET[Number(rest % BASE)] + key;
    rest /= BASE;
  }
  return key;
};

function rankBetween(left: string | null, right: string | null): string | null {
  const low = left === null ? 0n : decodeRank(left);
  const high = right === null ? CEILING : decodeRank(right);
  return high - low <= 1n ? null : encodeRank((low + high) / 2n);
}

function evenRankKeys(count: number): string[] {
  const step = CEILING / BigInt(count + 1);
  return Array.from({ length: count }, (_, i) => encodeRank(step * BigInt(i + 1)));
}

// ----------------------------------------------------------------- validation

const nameKey = (name: string): string => name.trim().normalize('NFC').toLowerCase();

/** Returns the normalized name, or the violated rule. `ignoreId` is excluded from the uniqueness check. */
function checkName(board: BoardState, raw: string, ignoreId?: Id): Result<string, ColumnRuleError> {
  const v = validateBoundedText(raw, COLUMN_NAME_MIN, COLUMN_NAME_MAX, { rejectBlank: true });
  if (!v.valid) return err(invalid(v.rule as ColumnNameRule));
  const name = raw.trim().normalize('NFC');
  const key = nameKey(name);
  const clash = activeColumns(board).some((c) => c.id !== ignoreId && nameKey(c.name) === key);
  return clash ? err(invalid('duplicate')) : ok(name);
}

// ----------------------------------------------------------------- operations

/** R7.1-7.2: creates a non-Done column at the last rank. `newId` is supplied by the caller. */
export function createColumn(
  board: BoardState,
  actorRole: Role,
  name: string,
  newId: Id
): Result<BoardState, ColumnRuleError> {
  if (actorRole !== 'administrator') return err(forbidden());
  const checked = checkName(board, name);
  if (!checked.ok) return checked;

  const cols = activeColumns(board);
  let rankKey = rankBetween(cols[cols.length - 1]?.rankKey ?? null, null);
  let columns = board.columns;
  if (rankKey === null) {
    const keys = evenRankKeys(cols.length + 1);
    const rekeyed = new Map(cols.map((c, i) => [c.id, keys[i] as string]));
    columns = columns.map((c) => (rekeyed.has(c.id) ? { ...c, rankKey: rekeyed.get(c.id) as string } : c));
    rankKey = keys[cols.length] as string;
  }
  const column: Column = { id: newId, name: checked.value, rankKey, isDone: false, deletedAt: null, cards: [] };
  return ok({ ...board, columns: [...columns, column] });
}

/** R7.3-7.4: renames a column; order, Done state, and cards are untouched. */
export function renameColumn(
  board: BoardState,
  actorRole: Role,
  columnId: Id,
  name: string
): Result<BoardState, ColumnRuleError> {
  if (actorRole !== 'administrator') return err(forbidden());
  if (!activeColumns(board).some((c) => c.id === columnId)) return err({ code: 'NOT_FOUND' });
  const checked = checkName(board, name, columnId);
  if (!checked.ok) return checked;
  return ok({
    ...board,
    columns: board.columns.map((c) => (c.id === columnId ? { ...c, name: checked.value } : c))
  });
}

/** R7.5-7.6: moves a column so its derived position equals `targetOrder` (0..activeCount-1). */
export function moveColumn(
  board: BoardState,
  actorRole: Role,
  columnId: Id,
  targetOrder: number
): Result<BoardState, ColumnRuleError> {
  if (actorRole !== 'administrator') return err(forbidden());
  const cols = activeColumns(board);
  const from = cols.findIndex((c) => c.id === columnId);
  if (from < 0) return err({ code: 'NOT_FOUND' });
  if (!Number.isInteger(targetOrder) || targetOrder < 0 || targetOrder > cols.length - 1) {
    return err(invalid('invalid_target_order'));
  }
  if (targetOrder === from) return ok(board);

  const rest = cols.filter((c) => c.id !== columnId);
  const left = rest[targetOrder - 1]?.rankKey ?? null;
  const right = rest[targetOrder]?.rankKey ?? null;
  const key = rankBetween(left, right);
  if (key !== null) {
    return ok({ ...board, columns: board.columns.map((c) => (c.id === columnId ? { ...c, rankKey: key } : c)) });
  }
  const ordered = [...rest.slice(0, targetOrder), cols[from] as Column, ...rest.slice(targetOrder)];
  const keys = evenRankKeys(ordered.length);
  const rekeyed = new Map(ordered.map((c, i) => [c.id, keys[i] as string]));
  return ok({
    ...board,
    columns: board.columns.map((c) => (rekeyed.has(c.id) ? { ...c, rankKey: rekeyed.get(c.id) as string } : c))
  });
}
