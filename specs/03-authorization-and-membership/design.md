# Authorization and membership design

### Property 13: Every board user has exactly one role, always
For any sequence of membership operations (add, role change, removal) applied to a board's membership set, after each operation every remaining board user has exactly one role drawn from {member, administrator}.
**Validates: Requirements 3.1**


### Property 14: Non-member access is indistinguishable from a nonexistent board
For any board and any user who is not a board user of it, the response to any read or write on that board equals (deep-equal, modulo the board id itself) the response for a request against a randomly generated nonexistent board id.
**Validates: Requirements 3.2, 5.9, 8.8, 12.7, 15.7**


### Property 15: Member-restricted operations are rejected for members and allowed for administrators
For any board, any administrator-only operation, and any board user: if the user's role is member, the operation is rejected with an authorization error and the board state is unchanged; if the user's role is administrator, the same operation that a member is allowed to perform also succeeds for the administrator.
**Validates: Requirements 3.3, 3.4, 6.12, 8.9, 16.7, 17.7**


### Property 16: The last-administrator invariant always holds
For any sequence of role changes, removals, and leave operations applied to a board's membership, no operation is ever committed that results in zero administrators; every operation that would do so is rejected and leaves membership and roles unchanged, regardless of how many such operations are attempted concurrently against the same board.
**Validates: Requirements 3.5, 6.6, 6.8**


### Property 17: Role changes are total and immediate
For any board user and any valid new role, after the role-change operation that user has exactly one role entry equal to the new role, and no other user's role is affected.
**Validates: Requirements 3.6**


### Property 18: Invalid role assignment is rejected
For any string that is not "member" or "administrator", attempting to assign it as a role is rejected with a validation error and the target's existing role is unchanged.
**Validates: Requirements 3.7**


### Property 61: Per-resource limits are enforced exactly at the boundary with no partial writes
For any user at exactly 100 active Boards, any Board at exactly 50 Columns or 10,000 active Cards, or any Column at exactly 1,000 Cards, attempting to create one more returns the specified 409 limit code and leaves the count unchanged; creation succeeds below the limit. A Board also admits at most 100 current members and 50 pending Invitations.
**Validates: Requirements 18.5**


### Property 62: At most one Done_Column per board, administrator-only
For any board, setting a column as the Done_Column unsets it from any previously designated column such that at most one column has `isDone = true` at any time; a member attempting to change or clear the Done_Column is rejected with an authorization error and the board's Done_Column assignment is unchanged.
**Validates: Requirements 18.8**


### Property 63: Invitation limits are atomic and independent of registration status
For any Board_Administrator, creating more than 20 Invitations in a rolling hour returns HTTP 429 RATE_LIMITED and creates no Invitation.
**Validates: Requirement 6.15**


### Property 64: Per-address invitation cap applies within one Board
For any normalized email address, whether or not it belongs to a registered account, creating more than 3 Invitations for that address on the same Board in a rolling 24-hour period returns HTTP 429 RATE_LIMITED and creates no Invitation.
**Validates: Requirement 6.15**


### Property 74: Per-address invitation cap applies across all Boards
For any normalized email address, whether or not it belongs to a registered account, creating more than 5 Invitations across all Boards in a rolling 24-hour period returns HTTP 429 RATE_LIMITED and creates no Invitation.
**Validates: Requirement 6.15**


### Property 65: Invitations do not reveal current membership
For any invitation request, an address belonging to a current Board member and an unregistered address receive indistinguishable generic responses; a current member address creates no Invitation and sends no email.
**Validates: Requirements 6.1, 6.4, 6.5**
