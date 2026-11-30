import type { Id, Member, Role } from '../types';
import { err, ok, type Result } from '../result';

/** Operations that require a particular board role (R3, R6, R8, R10, R16, R17). */
export const MEMBER_OPERATIONS = [
  'board.read',
  'card.create',
  'card.update',
  'card.move',
  'card.delete.own',
  'card.assign',
  'comment.create',
  'comment.edit.own',
  'comment.delete.own',
  'search',
  'activity.read',
  'board.leave'
] as const;

export const ADMIN_OPERATIONS = [
  'board.update',
  'board.delete',
  'invitation.create',
  'invitation.revoke',
  'member.list',
  'member.roleChange',
  'member.remove',
  'column.manage',
  'doneColumn.set',
  'card.delete.any',
  'card.reassign',
  'comment.delete.any',
  'oversight.read',
  'analytics.read'
] as const;

export type Operation = (typeof MEMBER_OPERATIONS)[number] | (typeof ADMIN_OPERATIONS)[number];

export type RoleError = 'VALIDATION_ERROR' | 'LAST_ADMINISTRATOR' | 'NOT_FOUND';

const MEMBER_SET: ReadonlySet<string> = new Set(MEMBER_OPERATIONS);
const ADMIN_SET: ReadonlySet<string> = new Set(ADMIN_OPERATIONS);

/**
 * Permission check (R3.3, R3.4). A null role (non-member) may do nothing.
 * Administrators can do everything members can.
 */
export function canPerform(role: Role | null, op: Operation): boolean {
  if (role === 'administrator') return MEMBER_SET.has(op) || ADMIN_SET.has(op);
  if (role === 'member') return MEMBER_SET.has(op);
  return false;
}

const isRole = (v: unknown): v is Role => v === 'member' || v === 'administrator';
const adminCount = (members: readonly Member[]) =>
  members.filter((m) => m.role === 'administrator').length;

/**
 * Change one user's role (R3.5, R3.6, R3.7, R6.6). Input is never mutated; on error
 * the caller's membership list is unchanged. Rejects roles outside the defined set
 * and any change that would leave zero administrators.
 */
export function applyRoleChange(
  members: Member[],
  target: Id,
  newRole: string
): Result<Member[], RoleError> {
  if (!isRole(newRole)) return err('VALIDATION_ERROR');
  const current = members.find((m) => m.userId === target);
  if (!current) return err('NOT_FOUND');
  if (
    current.role === 'administrator' &&
    newRole === 'member' &&
    adminCount(members) <= 1
  ) {
    return err('LAST_ADMINISTRATOR');
  }
  return ok(members.map((m) => (m.userId === target ? { ...m, role: newRole } : m)));
}

/**
 * Remove a user, whether by administrator removal or by leaving (R3.5, R6.6, R6.8).
 * Input is never mutated; removing the last administrator is rejected.
 */
export function applyRemoval(members: Member[], target: Id): Result<Member[], RoleError> {
  const current = members.find((m) => m.userId === target);
  if (!current) return err('NOT_FOUND');
  if (current.role === 'administrator' && adminCount(members) <= 1) {
    return err('LAST_ADMINISTRATOR');
  }
  return ok(members.filter((m) => m.userId !== target));
}
