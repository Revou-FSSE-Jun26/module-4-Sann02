import type { Pool, PoolClient } from 'pg';
import { withTransaction, type Queryable } from './transaction.js';

/**
 * Transactional Activity_Log and Notification (outbox) writers.
 *
 * Both writers take the caller's transaction-bound client, so the log entry and
 * outbox row commit or roll back together with the state change. Notification
 * rows themselves are created later from the outbox by the Phase 2 worker;
 * the `notifications` table does not exist in Phase 1.
 *
 * Only pseudonymous IDs and non-content metadata are stored (no names, titles,
 * comment text or email addresses).
 */

export interface ActivityEntryInput {
  boardId: string | null;
  actorId: string | null;
  /** Per-board pseudonym snapshot of the actor, if known. */
  actorPseudonym?: string | null;
  targetType: string;
  targetId?: string | null;
  targetPseudonym?: string | null;
  action: string;
  /** Non-content metadata only (IDs, positions, counts). */
  metadata?: Record<string, unknown>;
}

export interface ActivityEntry {
  seq: string;
  createdAt: Date;
}

export async function writeActivityEntry(db: Queryable, entry: ActivityEntryInput): Promise<ActivityEntry> {
  const result = await db.query<{ seq: string; created_at: Date }>(
    `INSERT INTO activity_log
       (board_id, actor_id, actor_pseudonym, target_type, target_id, target_pseudonym, action, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
     RETURNING seq, created_at`,
    [
      entry.boardId,
      entry.actorId,
      entry.actorPseudonym ?? null,
      entry.targetType,
      entry.targetId ?? null,
      entry.targetPseudonym ?? null,
      entry.action,
      JSON.stringify(entry.metadata ?? {}),
    ],
  );
  const row = result.rows[0];
  if (!row) throw new Error('Activity log insert returned no row');
  return { seq: String(row.seq), createdAt: row.created_at };
}

export interface NotificationEventInput {
  /** Notification type, e.g. 'assignment', 'mention'. Stored as outbox event_type. */
  type: string;
  boardId: string;
  /** Acting user; never notified of their own action. */
  actorId: string | null;
  actorRef?: string | null;
  recipientIds: readonly string[];
  cardId?: string | null;
  commentId?: string | null;
  invitationId?: string | null;
}

/** Recipients with duplicates and the actor removed, preserving first-seen order. */
export function resolveRecipients(recipientIds: readonly string[], actorId: string | null): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of recipientIds) {
    if (id === actorId || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Inserts one outbox row for the notification event. Returns the outbox id, or
 * null when no recipient remains (nothing is written in that case).
 */
export async function writeNotificationEvent(db: Queryable, event: NotificationEventInput): Promise<string | null> {
  const recipientIds = resolveRecipients(event.recipientIds, event.actorId);
  if (recipientIds.length === 0) return null;
  const payload = {
    recipientIds,
    boardId: event.boardId,
    actorRef: event.actorRef ?? event.actorId,
    cardId: event.cardId ?? null,
    commentId: event.commentId ?? null,
    invitationId: event.invitationId ?? null,
  };
  const result = await db.query<{ id: string }>(
    `INSERT INTO transactional_outbox (event_type, payload, next_attempt_at)
     VALUES ($1, $2::jsonb, now()) RETURNING id`,
    [event.type, JSON.stringify(payload)],
  );
  const row = result.rows[0];
  if (!row) throw new Error('Outbox insert returned no row');
  return row.id;
}

/** Callbacks collected during a transaction and run only after it commits. */
export class PostCommitHooks {
  private readonly hooks: Array<() => void | Promise<void>> = [];

  add(hook: () => void | Promise<void>): void {
    this.hooks.push(hook);
  }

  /** Runs every hook; a failing hook is reported via `onError` and never rethrown. */
  async run(onError: (error: unknown) => void = () => {}): Promise<void> {
    for (const hook of this.hooks.splice(0)) {
      try {
        await hook();
      } catch (error) {
        onError(error);
      }
    }
  }
}

/**
 * Like `withTransaction`, but hands `fn` a hook collector. Hooks run only after
 * COMMIT succeeds and are discarded on rollback. Hook failures are non-fatal.
 */
export async function withTransactionAndHooks<T>(
  pool: Pick<Pool, 'connect'>,
  fn: (client: PoolClient, hooks: PostCommitHooks) => Promise<T>,
  onHookError?: (error: unknown) => void,
): Promise<T> {
  const hooks = new PostCommitHooks();
  const result = await withTransaction(pool, (client) => fn(client, hooks));
  await hooks.run(onHookError);
  return result;
}
