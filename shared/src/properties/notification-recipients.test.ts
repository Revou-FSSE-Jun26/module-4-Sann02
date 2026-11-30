import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { notificationRecipients, type DomainEvent } from '../domain/notifications';
import { arbBoardState } from '../arbitraries';
import type { BoardState, Id } from '../types';

/** Independent oracle: every user who qualifies for the event for at least one reason (actor not yet removed). */
function qualifying(event: DomainEvent, board: BoardState): Set<Id> {
  const out = new Set<Id>();
  const add = (id: Id | null) => {
    if (id !== null) out.add(id);
  };
  const admins = board.members.filter((m) => m.role === 'administrator').map((m) => m.userId);
  switch (event.type) {
    case 'card_assigned':
      add(event.newAssigneeId);
      break;
    case 'mention':
      event.mentionedUserIds.forEach(add);
      break;
    case 'comment_added':
      event.mentionedUserIds.forEach(add);
      add(event.cardAssigneeId);
      break;
    case 'invitation_created':
    case 'invitation_revoked':
      add(event.inviteeUserId);
      break;
    case 'invitation_accepted':
    case 'invitation_declined':
      // Inviter if still an administrator, otherwise all administrators.
      if (event.inviterId !== null && admins.includes(event.inviterId)) add(event.inviterId);
      else admins.forEach(add);
      break;
    case 'member_removed':
      add(event.removedUserId);
      break;
    case 'member_left':
      admins.filter((id) => id !== event.departedUserId).forEach(add);
      break;
    case 'role_changed':
      add(event.targetUserId);
      break;
    case 'board_deleted':
      board.members.forEach((m) => add(m.userId));
      break;
  }
  return out;
}

/** Board plus an event whose ids are drawn from members, outsiders, and null; the actor often collides with other roles. */
const arbScenario = arbBoardState.chain((board) => {
  const memberIds = board.members.map((m) => m.userId);
  const outsiders = ['outsider-1', 'outsider-2'];
  const pool = [...memberIds, ...outsiders];
  const id = fc.constantFrom(...pool);
  const optId = fc.option(id, { nil: null });
  // Repeats are allowed to exercise deduplication.
  const ids = fc.array(id, { maxLength: 8 });
  const actorId = optId;
  const event: fc.Arbitrary<DomainEvent> = fc.oneof(
    fc.record({ type: fc.constant('card_assigned' as const), actorId, newAssigneeId: optId }),
    fc.record({ type: fc.constant('mention' as const), actorId, mentionedUserIds: ids }),
    fc.record({
      type: fc.constant('comment_added' as const),
      actorId,
      cardAssigneeId: optId,
      mentionedUserIds: ids
    }),
    fc.record({
      type: fc.constantFrom('invitation_created' as const, 'invitation_revoked' as const),
      actorId,
      inviteeUserId: optId
    }),
    fc.record({
      type: fc.constantFrom('invitation_accepted' as const, 'invitation_declined' as const),
      actorId,
      inviterId: optId
    }),
    fc.record({ type: fc.constant('member_removed' as const), actorId, removedUserId: id }),
    fc.record({ type: fc.constant('member_left' as const), actorId, departedUserId: id }),
    fc.record({ type: fc.constant('role_changed' as const), actorId, targetUserId: id }),
    fc.record({ type: fc.constant('board_deleted' as const), actorId })
  );
  return event.map((e) => ({ board, event: e }));
});

describe('notification recipients', () => {
  // Feature: revotask-kanban-board, Property 49: Notification recipients are deduplicated and exclude the actor
  // **Validates: Requirements 14.1, 14.2**
  it('are deduplicated, qualifying, and never include the actor', () => {
    fc.assert(
      fc.property(arbScenario, ({ board, event }) => {
        const boardSnapshot = structuredClone(board);
        const eventSnapshot = structuredClone(event);

        const recipients = notificationRecipients(event, board);

        // Inputs are not mutated.
        expect(board).toEqual(boardSnapshot);
        expect(event).toEqual(eventSnapshot);

        // No duplicates.
        expect(new Set(recipients).size).toBe(recipients.length);

        // Never the actor.
        if (event.actorId !== null) expect(recipients).not.toContain(event.actorId);

        // Exactly the qualifying recipients minus the actor.
        const expected = qualifying(event, board);
        if (event.actorId !== null) expected.delete(event.actorId);
        expect(new Set(recipients)).toEqual(expected);
      }),
      { numRuns: 200 }
    );
  });

  it('omits the actor even when mentioned and assigned at once', () => {
    const board = fc.sample(arbBoardState, 1)[0]!;
    const actor = board.members[0]!.userId;
    const event: DomainEvent = {
      type: 'comment_added',
      actorId: actor,
      cardAssigneeId: actor,
      mentionedUserIds: [actor, actor]
    };
    expect(notificationRecipients(event, board)).toEqual([]);
  });
});
