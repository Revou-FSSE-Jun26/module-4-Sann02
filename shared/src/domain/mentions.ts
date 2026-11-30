import { err, ok, type Result } from '../result';
import type { Id } from '../types';

export interface BoardUser {
  userId: Id;
}

export interface InvalidMentionError {
  code: 'INVALID_MENTION';
  invalidIds: Id[];
}

/**
 * Resolve mention-picker user IDs (R10.9, R10.10).
 *
 * - Every selected ID must belong to a current board user, otherwise the whole
 *   submission fails with INVALID_MENTION (no partial result).
 * - Result is deduplicated, keeps first-seen order, and excludes the actor.
 * - On edits, pass `previousMentionIds`; only newly added IDs are returned.
 */
export function extractMentionedUsers(
  selectedUserIds: readonly Id[],
  boardUsers: readonly BoardUser[],
  actorId: Id,
  previousMentionIds: readonly Id[] = []
): Result<Id[], InvalidMentionError> {
  const current = new Set(boardUsers.map((u) => u.userId));
  const invalidIds: Id[] = [];
  for (const id of selectedUserIds) {
    if (!current.has(id) && !invalidIds.includes(id)) invalidIds.push(id);
  }
  if (invalidIds.length > 0) return err({ code: 'INVALID_MENTION', invalidIds });

  const previous = new Set(previousMentionIds);
  const seen = new Set<Id>();
  const out: Id[] = [];
  for (const id of selectedUserIds) {
    if (id === actorId || previous.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return ok(out);
}
