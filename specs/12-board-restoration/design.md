# Board restoration design

### Restoration (R20)

| Endpoint | Authorization | Locks | Errors |
|---|---|---|---|
| `GET /me/restorable-boards` | Authenticated captured Restore_Authority, even without current Board membership; always return an array with the same item shape containing only Board name, deletion date, and a user-bound opaque restore handle; no Board ID | None; read-only filter by current Restore_Authority and open Restore_Window | 401 AUTHENTICATION_REQUIRED |
| `POST /boards/restore` `{restoreHandle}` | Authenticated captured Restore_Authority; accepts only a handle issued to that User and before its Restore_Window closes, including without current Board membership | Resolve handle to Board, then lock captured User rows by ascending User ID followed by Board row | 401 AUTHENTICATION_REQUIRED; 404 NOT_FOUND for unknown/ineligible/expired/foreign handle; 409 BOARD_RESTORE_UNAVAILABLE if no captured administrator can be restored |
| `POST /columns/:id/restore` | Current Board_Administrator | Board row first, then read membership and role; restore the soft-deleted Column | 401 AUTHENTICATION_REQUIRED; 404 NOT_FOUND; 400 VALIDATION_ERROR for invalid replacement name; 409 RESTORE_CONFLICT for name collision without a usable replacement |
| `POST /cards/:id/restore` | Current Board_Administrator or the Card creator while a Board_User | Board row first, then read membership and role; restore under the Board lock | 401 AUTHENTICATION_REQUIRED; 404 NOT_FOUND for unauthorized/nonexistent/inaccessible Card; 409 RESTORE_CONFLICT for inactive parent; 409 CARD_LIMIT_REACHED at cap |
| `POST /comments/:id/restore` | Current Board_Administrator or the Comment author while a Board_User | Board row first, then read membership and role; restore under the Board lock | 401 AUTHENTICATION_REQUIRED; 404 NOT_FOUND for unauthorized/nonexistent/inaccessible Comment; 409 RESTORE_CONFLICT for inactive parent Card |

`POST /boards/restore` with a user-bound opaque restore handle and `GET /me/restorable-boards` are the only exceptions to Requirement 3.2. The listing always returns an array; eligible items contain only Board name, deletion date, and the handle, with no Board ID. A handle is accepted only for its receiving User and only until that Board's 30-day Restore_Window closes. Ineligible Users receive an empty array. Restore reinstates the deletion-time membership snapshot only for users below the 100-active-Board cap; at least one captured administrator must be reinstated or the operation returns 409 BOARD_RESTORE_UNAVAILABLE. Invitations revoked at deletion remain revoked. Erased users are absent from the membership snapshot and are never restored. If erasure removes every Restore_Authority entry, the Board cannot be restored and its content is purged at the end of the Restore_Window.

Restore locks all eligible captured User rows in ascending User ID order, then the Board row, before checking caps or writing restoration state. A restore conflict leaves the resource unchanged and uses the errors specified in Requirement 20 and its appendix.


### Property 66: Board restore skips members at the Board_Cap
For any Board restore, captured members already at the Board_Cap are not reinstated; if no captured administrator can be reinstated, restoration fails with BOARD_RESTORE_UNAVAILABLE and leaves the Board deleted.
**Validates: Requirements 20.2, 20.3**


### Property 67: Erased users are never reinstated
For any Board restoration, a user whose account has been erased is absent from restoration membership and authority snapshots and is never reinstated.
**Validates: Requirements 20.2, 21.5**


### Property 71: Board restore authorization is masked for ineligible users
For any deleted Board within the Restore_Window, only a captured Restore_Authority may restore it; other users receive 404 NOT_FOUND and leave the Board unchanged.
**Validates: Requirements 20.1, 20.4**


### Property 72: Child restore authorization follows creator and administrator rules
For any deleted Column, Card, or Comment, restoration is permitted only to a current Board_Administrator, except that the Card creator may restore that Card and the Comment author may restore that Comment; every other actor receives 404 NOT_FOUND.
**Validates: Requirement 20.6**


### Property 73: Child restoration obeys capacity and conflict rules atomically
For any deleted Column, Card, or Comment, a rejected restore leaves the resource unchanged and returns the specified conflict or capacity error; a successful restore applies the required parent, rank, assignee, and completion state.
**Validates: Requirement 20.5**

**Property consolidation notes:**

Several acceptance criteria collapsed into one property because one subsumes or directly implies the other:
- The "member cannot do X / administrator can do everything a member can" shape (R3.3/3.4, R6.12, R8.9, R16.7, R17.7) is one authorization property (Property 15) parameterized by operation, rather than one property per operation.
- The last-administrator guard appears under role-change, removal, and leave (R3.5, R6.6, R6.8, R6.10); it is one invariant over a membership state machine (Property 16) rather than three.
- Assignment correctness (R11.1-11.4, R11.7) and its administrator-oversight variant (R16.4, R16.5) describe the same "assign to a current member, replace any existing assignee, reject non-members" rule; they are one property (Property 42) with role as a parameter.
- Admin-may-delete-any-card (R8.6's second sentence) and the oversight deletion guarantee (R16.6) are the same deletion rule from two requirements; merged into Property 32.
- Activity-log creation-on-success/none-on-failure is restated per entity type in R15.1-15.3 and again for comments in R10.11; one general property (Property 41) parameterized by action type covers all of them, since the atomicity mechanism is identical.
- Round-trip-style "field presence" checks for card reads (R8.7), My Tasks (R13.2), and oversight (R16.1) are one pagination/field-presence property (Property 46) rather than three near-duplicates.
- The not-found-for-non-members pattern recurs for boards (R3.2, R5.9), cards/columns (R8.8), search (R12.7), and the activity log (R15.7); consolidated into Property 14, which is reused by reference rather than restated.

No property was found to be fully redundant and dropped outright; every consolidation above preserves distinct requirement references in the "Validates" line so traceability is not lost.
