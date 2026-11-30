import type { BoardState, Id } from '../types';

/** Domain events that notify users (R14.1). Actor is the user performing the action (null for system). */
export type DomainEvent =
  | { type: 'card_assigned'; actorId: Id | null; newAssigneeId: Id | null }
  | { type: 'mention'; actorId: Id | null; mentionedUserIds: Id[] }
  | {
      type: 'comment_added';
      actorId: Id | null;
      cardAssigneeId: Id | null;
      mentionedUserIds: Id[];
    }
  | {
      type: 'invitation_created' | 'invitation_revoked';
      actorId: Id | null;
      /** Verified account matching the invitee address, if one exists. */
      inviteeUserId: Id | null;
    }
  | {
      type: 'invitation_accepted' | 'invitation_declined';
      actorId: Id | null;
      inviterId: Id | null;
    }
  | { type: 'member_removed'; actorId: Id | null; removedUserId: Id }
  | { type: 'member_left'; actorId: Id | null; departedUserId: Id }
  | { type: 'role_changed'; actorId: Id | null; targetUserId: Id }
  | { type: 'board_deleted'; actorId: Id | null };

function candidates(event: DomainEvent, board: BoardState): Array<Id | null> {
  const admins = () =>
    board.members.filter((m) => m.role === 'administrator').map((m) => m.userId);
  switch (event.type) {
    case 'card_assigned':
      return [event.newAssigneeId];
    case 'mention':
      return event.mentionedUserIds;
    case 'comment_added':
      return [...event.mentionedUserIds, event.cardAssigneeId];
    case 'invitation_created':
    case 'invitation_revoked':
      return [event.inviteeUserId];
    case 'invitation_accepted':
    case 'invitation_declined': {
      const inviterIsAdmin =
        event.inviterId !== null &&
        board.members.some((m) => m.userId === event.inviterId && m.role === 'administrator');
      return inviterIsAdmin ? [event.inviterId] : admins();
    }
    case 'member_removed':
      return [event.removedUserId];
    case 'member_left':
      return admins().filter((id) => id !== event.departedUserId);
    case 'role_changed':
      return [event.targetUserId];
    case 'board_deleted':
      return board.members.map((m) => m.userId);
  }
}

/** Recipients for one event: deduplicated, first-seen order, never the actor (R14.1, R14.2). */
export function notificationRecipients(event: DomainEvent, board: BoardState): Id[] {
  const seen = new Set<Id>();
  const out: Id[] = [];
  for (const id of candidates(event, board)) {
    if (id === null || id === event.actorId || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}
