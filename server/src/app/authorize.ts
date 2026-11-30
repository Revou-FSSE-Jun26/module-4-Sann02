import { canPerform, type Operation, type Role } from '@revotask/shared';
import { HttpError } from './http-error';
import type { Queryable } from './transaction';

export const MAX_BOARDS_PER_USER = 100;
export const MAX_COLUMNS_PER_BOARD = 50;
export const MAX_CARDS_PER_COLUMN = 1000;

export interface BoardAccess {
  boardId: string;
  userId: string;
  role: Role;
}

export interface AuthorizeOptions {
  /** Lock the Board row (FOR UPDATE) before reading membership. Required for every mutating request. */
  lock?: boolean;
}

/** The single not-found shape for non-members and nonexistent/soft-deleted boards (R3.2, R5.9). */
export const notFound = () => new HttpError('NOT_FOUND', 'Not found');

/**
 * Single board-access gate (R3.2, R3.3, R3.6, R5.9, 8.8).
 * - Locks the active Board row first when `lock` is set, then reads the caller's role from the DB
 *   on every call so role changes apply to the next request.
 * - Non-members, missing and soft-deleted boards all produce an identical 404 NOT_FOUND.
 * - A member lacking the required operation gets 403 FORBIDDEN.
 * Must be called inside the request's transaction when `lock` is true.
 */
export async function authorizeBoardAccess(
  db: Queryable,
  userId: string,
  boardId: string,
  requiredOperation: Operation = 'board.read',
  options: AuthorizeOptions = {}
): Promise<BoardAccess> {
  if (!isUuid(boardId)) throw notFound();
  const board = await db.query(
    `SELECT id FROM boards WHERE id = $1 AND deleted_at IS NULL${options.lock ? ' FOR UPDATE' : ''}`,
    [boardId]
  );
  if (board.rowCount === 0) throw notFound();

  const member = await db.query<{ role: Role }>(
    'SELECT role FROM board_members WHERE board_id = $1 AND user_id = $2',
    [boardId, userId]
  );
  const role = member.rows[0]?.role;
  if (!role) throw notFound();
  if (!canPerform(role, requiredOperation)) throw new HttpError('FORBIDDEN', 'Forbidden');
  return { boardId, userId, role };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(v: string): boolean {
  return UUID_RE.test(v);
}

async function count(db: Queryable, sql: string, values: unknown[]): Promise<number> {
  const r = await db.query<{ n: string }>(sql, values);
  return Number(r.rows[0]?.n ?? 0);
}

/**
 * Board_Cap guard (R18.5): locks the user row so concurrent creations/acceptances serialize,
 * then counts active boards the user belongs to. Call inside a transaction.
 */
export async function assertUserBoardLimit(db: Queryable, userId: string): Promise<void> {
  await db.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
  const n = await count(
    db,
    `SELECT count(*) AS n FROM board_members bm
       JOIN boards b ON b.id = bm.board_id AND b.deleted_at IS NULL
      WHERE bm.user_id = $1`,
    [userId]
  );
  if (n >= MAX_BOARDS_PER_USER) throw new HttpError('BOARD_LIMIT_REACHED', 'Board limit reached');
}

/** Column cap guard (R18.5). The Board row must already be locked via `authorizeBoardAccess`. */
export async function assertColumnLimit(db: Queryable, boardId: string): Promise<void> {
  const n = await count(
    db,
    'SELECT count(*) AS n FROM columns WHERE board_id = $1 AND deleted_at IS NULL',
    [boardId]
  );
  if (n >= MAX_COLUMNS_PER_BOARD) throw new HttpError('COLUMN_LIMIT_REACHED', 'Column limit reached');
}

/** Card cap guard (R18.5). The Board row must already be locked via `authorizeBoardAccess`. */
export async function assertCardLimit(db: Queryable, columnId: string): Promise<void> {
  const n = await count(
    db,
    'SELECT count(*) AS n FROM cards WHERE column_id = $1 AND deleted_at IS NULL',
    [columnId]
  );
  if (n >= MAX_CARDS_PER_COLUMN) throw new HttpError('CARD_LIMIT_REACHED', 'Card limit reached');
}
