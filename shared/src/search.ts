import type { Card, CardView, Id, LocalDate } from './types';
import { err, ok, type Result } from './result';
import { codePointLength } from './validation';

/** Search and My Tasks domain logic (R12, R13). Pure functions, no I/O. */

export const PAGE_SIZE = 50;
export const MAX_TERM_CODE_POINTS = 100;

/** A card together with the board/column context needed for search ordering and display. */
export type SearchCardView = CardView & {
  boardId: Id;
  boardName: string;
  columnName: string;
  columnRank: string;
};

export type TaskView = SearchCardView;

export interface SearchQuery {
  /** Raw term; may be empty when at least one filter is supplied. */
  term: string;
  assigneeId?: Id;
  columnId?: Id;
  boardId?: Id;
  /** Inclusive Board-local dates. */
  dueFrom?: LocalDate;
  dueTo?: LocalDate;
  overdue?: boolean;
  due7?: boolean;
  unassigned?: boolean;
}

export type SearchValidationError = {
  code: 'VALIDATION_ERROR';
  message: string;
  fields: Record<string, string>;
};

export type MyTasksStatus = 'overdue' | 'due7';

/** Opaque-cursor payload: query fingerprint plus last returned sort tuple. */
export interface SearchCursor {
  fingerprint: string;
  last: SortTuple;
}

export type SortValue = string | number | null;
export type SortTuple = SortValue[];

export interface CursorPage<T> {
  items: T[];
  nextCursor?: SearchCursor;
}

/* ------------------------------ text helpers ------------------------------ */

/** NFC + approximate Unicode full case folding (ß -> ss etc.), not plain lower(). */
export function foldText(s: string): string {
  return s.normalize('NFC').toUpperCase().toLowerCase().normalize('NFC');
}

/** Escapes `!`, `%`, `_` for a `LIKE ... ESCAPE '!'` predicate (design: Search_Service). */
export function escapeLike(s: string): string {
  return s.replace(/[!%_]/g, (c) => `!${c}`);
}

/** Bytewise (UTF-8 / "C" collation) comparison; equals code-point order. */
export function compareBytewise(a: string, b: string): number {
  const ia = a[Symbol.iterator]();
  const ib = b[Symbol.iterator]();
  for (;;) {
    const x = ia.next();
    const y = ib.next();
    if (x.done && y.done) return 0;
    if (x.done) return -1;
    if (y.done) return 1;
    const d = x.value.codePointAt(0)! - y.value.codePointAt(0)!;
    if (d !== 0) return d < 0 ? -1 : 1;
  }
}

/* ------------------------------ date helpers ------------------------------ */

export function addDays(date: LocalDate, days: number): LocalDate {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

const isActive = (c: Card): boolean => c.deletedAt === null;
const isUnfinished = (c: Card): boolean => c.completedAt === null;

export function isOverdue(c: Card, today: LocalDate | undefined): boolean {
  return (
    today !== undefined &&
    isActive(c) &&
    isUnfinished(c) &&
    c.dueDate !== null &&
    c.dueDate < today
  );
}

export function isDueWithin7(c: Card, today: LocalDate | undefined): boolean {
  return (
    today !== undefined &&
    isActive(c) &&
    isUnfinished(c) &&
    c.dueDate !== null &&
    c.dueDate >= today &&
    c.dueDate <= addDays(today, 7)
  );
}

/* ------------------------------- validation ------------------------------- */

const hasFilter = (q: SearchQuery): boolean =>
  q.assigneeId !== undefined ||
  q.columnId !== undefined ||
  q.dueFrom !== undefined ||
  q.dueTo !== undefined ||
  q.overdue === true ||
  q.due7 === true ||
  q.unassigned === true;

/** R12.1, R12.3, R12.5, R12.6. */
export function validateSearchQuery(q: SearchQuery): Result<SearchQuery, SearchValidationError> {
  const term = q.term.normalize('NFC');
  const fields: Record<string, string> = {};
  if (codePointLength(term) > MAX_TERM_CODE_POINTS) {
    fields.q = `Search term must be at most ${MAX_TERM_CODE_POINTS} code points`;
  } else if (term.length === 0 && !hasFilter(q)) {
    fields.q = 'A search term or filter is required';
  }
  if (q.assigneeId !== undefined && q.unassigned === true) {
    fields.unassigned = 'Cannot combine assignee with unassigned';
  }
  if (Object.keys(fields).length > 0) {
    return err({ code: 'VALIDATION_ERROR', message: Object.values(fields)[0]!, fields });
  }
  return ok({ ...q, term });
}

/** R13.8: only `overdue` and `due7` (or absent) are valid. */
export function validateMyTasksStatus(
  status: string | undefined
): Result<MyTasksStatus | undefined, SearchValidationError> {
  if (status === undefined || status === 'overdue' || status === 'due7') return ok(status);
  return err({
    code: 'VALIDATION_ERROR',
    message: 'Invalid status filter',
    fields: { status: 'Must be overdue or due7' }
  });
}

/* --------------------------------- ordering -------------------------------- */

/** Board name, Board ID, Column rank, Card rank, Card ID (R12.2, R13.1). */
export function compareBoardOrder(a: SearchCardView, b: SearchCardView): number {
  return (
    compareBytewise(a.boardName, b.boardName) ||
    compareBytewise(a.boardId, b.boardId) ||
    compareBytewise(a.columnRank, b.columnRank) ||
    compareBytewise(a.rankKey, b.rankKey) ||
    compareBytewise(a.id, b.id)
  );
}

export function boardOrderTuple(c: SearchCardView): SortTuple {
  return [c.boardName, c.boardId, c.columnRank, c.rankKey, c.id];
}

/** Due date asc, no due date last, then title, then id (R13.3). */
export function compareDueDateOrder(a: SearchCardView, b: SearchCardView): number {
  if (a.dueDate !== b.dueDate) {
    if (a.dueDate === null) return 1;
    if (b.dueDate === null) return -1;
    return a.dueDate < b.dueDate ? -1 : 1;
  }
  return compareBytewise(a.title, b.title) || compareBytewise(a.id, b.id);
}

export function dueDateOrderTuple(c: SearchCardView): SortTuple {
  return [c.dueDate, c.title, c.id];
}

/* ---------------------------------- search --------------------------------- */

/**
 * R12.1/12.3: active cards whose title or description contains the term (literal,
 * case-folded substring) and that match every supplied filter, in board order.
 * Callers pass only cards on boards the user belongs to.
 */
export function searchCards(
  cards: SearchCardView[],
  q: SearchQuery,
  boardLocalDateById: ReadonlyMap<Id, LocalDate>
): SearchCardView[] {
  const term = foldText(q.term);
  return cards
    .filter((c) => {
      if (!isActive(c)) return false;
      if (q.boardId !== undefined && c.boardId !== q.boardId) return false;
      if (term.length > 0 && !foldText(c.title).includes(term) && !foldText(c.description).includes(term)) {
        return false;
      }
      if (q.assigneeId !== undefined && c.assigneeId !== q.assigneeId) return false;
      if (q.columnId !== undefined && c.columnId !== q.columnId) return false;
      if (q.unassigned === true && c.assigneeId !== null) return false;
      if (q.dueFrom !== undefined && (c.dueDate === null || c.dueDate < q.dueFrom)) return false;
      if (q.dueTo !== undefined && (c.dueDate === null || c.dueDate > q.dueTo)) return false;
      const today = boardLocalDateById.get(c.boardId);
      if (q.overdue === true && !isOverdue(c, today)) return false;
      if (q.due7 === true && !isDueWithin7(c, today)) return false;
      return true;
    })
    .sort(compareBoardOrder);
}

/* --------------------------------- My Tasks -------------------------------- */

/** R13.3: sort by due date. */
export function sortMyTasks(tasks: TaskView[]): TaskView[] {
  return [...tasks].sort(compareDueDateOrder);
}

/** R13.1: default board order. */
export function sortMyTasksByBoard(tasks: TaskView[]): TaskView[] {
  return [...tasks].sort(compareBoardOrder);
}

/** R13.4/13.5: apply the overdue or due-within-7-days rule; no status keeps all. */
export function filterMyTasks(
  tasks: TaskView[],
  status: MyTasksStatus | undefined,
  boardLocalDateById: ReadonlyMap<Id, LocalDate>
): TaskView[] {
  if (status === undefined) return [...tasks];
  const pred = status === 'overdue' ? isOverdue : isDueWithin7;
  return tasks.filter((t) => pred(t, boardLocalDateById.get(t.boardId)));
}

/* -------------------------------- pagination ------------------------------- */

export function compareTuples(a: SortTuple, b: SortTuple): number {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i] ?? null;
    const y = b[i] ?? null;
    if (x === y) continue;
    if (x === null) return 1; // null sorts last
    if (y === null) return -1;
    if (typeof x === 'number' && typeof y === 'number') return x < y ? -1 : 1;
    return compareBytewise(String(x), String(y));
  }
  return 0;
}

export function encodeCursor(c: SearchCursor): string {
  return btoa(unescape(encodeURIComponent(JSON.stringify(c))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function decodeCursor(token: string): SearchCursor | null {
  try {
    const b64 = token.replace(/-/g, '+').replace(/_/g, '/');
    const v = JSON.parse(decodeURIComponent(escape(atob(b64)))) as unknown;
    if (
      typeof v === 'object' && v !== null &&
      typeof (v as SearchCursor).fingerprint === 'string' &&
      Array.isArray((v as SearchCursor).last) &&
      (v as SearchCursor).last.every((x) => x === null || typeof x === 'string' || typeof x === 'number')
    ) {
      return v as SearchCursor;
    }
    return null;
  } catch {
    return null;
  }
}

/** Stable fingerprint of a query/filter object (key order independent). */
export function fingerprint(params: Record<string, unknown>): string {
  const keys = Object.keys(params).filter((k) => params[k] !== undefined).sort();
  return JSON.stringify(keys.map((k) => [k, params[k]]));
}

/**
 * Keyset pagination over already-sorted `items`. Returns items strictly after the cursor's
 * tuple, at most `pageSize` (50). A malformed cursor, or one whose fingerprint differs from
 * `expectedFingerprint`, yields SEARCH_CURSOR_STALE.
 */
export function paginate<T>(
  items: T[],
  cursor: SearchCursor | string | undefined,
  pageSize: number,
  tupleOf: (item: T) => SortTuple,
  expectedFingerprint: string
): Result<CursorPage<T>, { code: 'SEARCH_CURSOR_STALE' }> {
  const size = Math.min(Math.max(1, Math.floor(pageSize)), PAGE_SIZE);
  let after: SortTuple | undefined;
  if (cursor !== undefined) {
    const c = typeof cursor === 'string' ? decodeCursor(cursor) : cursor;
    if (c === null || c.fingerprint !== expectedFingerprint) {
      return err({ code: 'SEARCH_CURSOR_STALE' });
    }
    after = c.last;
  }
  const remaining = after === undefined ? items : items.filter((i) => compareTuples(tupleOf(i), after!) > 0);
  const page = remaining.slice(0, size);
  const page_: CursorPage<T> = { items: page };
  if (remaining.length > size) {
    page_.nextCursor = { fingerprint: expectedFingerprint, last: tupleOf(page[page.length - 1]!) };
  }
  return ok(page_);
}
