# Columns, cards and movement requirements

### Requirement 7: Column Management

**User Story:** As a Board_Administrator, I want to manage columns and the Done_Column, so that the board structure reflects the team's workflow.

#### Acceptance Criteria

1. WHEN a Board_Administrator submits a column name of 1 to 50 NFC-normalized Unicode code points after trimming that is unique within the Board (compared case-insensitively), THE Column_Service SHALL create a Column at the last Rank_Key of the Board and return the created Column with its derived Position. A newly created Column is not the Done_Column. A Board_Member request SHALL return HTTP 403 FORBIDDEN and create no Column. Column-cap enforcement and its failure response SHALL follow Requirement 18.5.
2. IF a Board_Administrator submits a column name that is empty, longer than 50 NFC-normalized Unicode code points, or a duplicate of an existing Column name on the same Board (compared case-insensitively), THEN THE Column_Service SHALL return HTTP 400 VALIDATION_ERROR identifying the violated rule and leave the Board's Columns unchanged. A Board_Member request SHALL return HTTP 403 FORBIDDEN and leave the Columns unchanged.
3. WHEN a Board_Administrator renames a Column with a name of 1 to 50 NFC-normalized Unicode code points after trimming that is unique within the Board (compared case-insensitively, excluding the Column being renamed), THE Column_Service SHALL update the name and leave its order, Done_Column state, and Cards unchanged. A Board_Member request SHALL return HTTP 403 FORBIDDEN and leave the Column unchanged.
4. IF a Board_Administrator renames a Column with a name that is empty, longer than 50 NFC-normalized Unicode code points, or a duplicate of another Column name on the same Board (compared case-insensitively), THEN THE Column_Service SHALL return HTTP 400 VALIDATION_ERROR identifying the violated rule and keep the existing Column name. A Board_Member request SHALL return HTTP 403 FORBIDDEN and leave the Column unchanged.
5. WHEN a Board_Administrator moves a Column to an integer target order from 0 to the number of active Columns minus 1, THE Column_Service SHALL set its Rank_Key so its derived Position equals that target, preserving the relative order of other Columns and Done_Column state. A Board_Member request SHALL return HTTP 403 FORBIDDEN and leave the order unchanged.
6. IF a Board_Administrator moves a Column to a target that is not an integer or is outside the range 0 to the number of active Columns minus 1, THEN THE Column_Service SHALL return HTTP 400 VALIDATION_ERROR indicating the target order is invalid and leave the order unchanged. A Board_Member request SHALL return HTTP 403 FORBIDDEN and leave the order unchanged.
7. WHEN a Board_Administrator deletes an empty Column, THE Column_Service SHALL soft-delete it and preserve remaining order. A Board_Member request SHALL return HTTP 403 with code FORBIDDEN and leave the Column unchanged. Deletion of the Done_Column SHALL clear its designation. Soft-deleted Columns SHALL be restorable for 30 days.
8. IF a Board_Administrator requests deletion of a nonempty Column without naming a destination Column, THEN THE Column_Service SHALL return HTTP 409 with code COLUMN_NOT_EMPTY and leave the Column and Cards unchanged.
9. IF a Board_Administrator requests deletion of a nonempty Column and names a valid destination on the same Board, THEN THE Column_Service SHALL move its Cards to the destination in their prior relative order, soft-delete the source Column, and atomically update Completed_At and emit a Completion_Event for each Card whose completion state changes. Deleting the Done_Column SHALL clear the designation and SHALL NOT transfer completion status to the destination.
10. IF a Board_Administrator names a destination Column that does not exist, is on another Board, or is the source Column, THEN THE Column_Service SHALL return HTTP 400 with code INVALID_DESTINATION and leave the Board unchanged.
11. WHEN a Board_Administrator changes or clears the Done_Column, THE Column_Service SHALL atomically update the designation and emit a Completion_Event for each affected active Card, updating or clearing Completed_At as appropriate; a Board_Member request SHALL return HTTP 403 with code FORBIDDEN and leave the designation and Cards unchanged.


### Requirement 8: Card Management

**User Story:** As a Board_User, I want to create and edit cards, so that I can describe and track tasks.

#### Acceptance Criteria

1. WHEN a Board_User submits a card title of 1 to 200 NFC-normalized Unicode code points for an existing Column, THE Card_Service SHALL create a Card at the last Rank_Key of that Column, with the description empty, no due date, and no assignee. Card-cap enforcement and its failure response SHALL follow Requirement 18.5.
2. IF a Board_User submits an empty card title, a card title longer than 200 NFC-normalized Unicode code points, or a card title consisting only of whitespace characters, THEN THE Card_Service SHALL return HTTP 400 VALIDATION_ERROR identifying the title as invalid and leave the Column unchanged.
3. WHEN a Board_User submits changes to title (1 to 200 NFC-normalized Unicode code points), description (0 to 5000 NFC-normalized Unicode code points), or due date, THE Card_Service SHALL update supplied fields, preserve omitted fields, update the content version, and return the new version. A supplied Date_Only_Due_Date SHALL store the submitted local calendar date only.
4. IF a Board_User submits a description longer than 5000 NFC-normalized Unicode code points or an invalid title or due date when updating a Card, THEN THE Card_Service SHALL return HTTP 400 VALIDATION_ERROR identifying the invalid field and leave the Card unchanged.
5. WHEN a Board_User clears the due date of a Card, THE Card_Service SHALL store no due date and increment the Card content version.
6. WHEN the Card's creator or a Board_Administrator requests Card deletion with a valid Confirmation_Token, THE Card_Service SHALL soft-delete the Card and its comments and make it unavailable. The creator right SHALL be tied to immutable User ID and persist if that same User rejoins the Board. The Card SHALL be restorable for 30 days.
7. WHEN a Board_User requests an existing Card, THE Card_Service SHALL return the title, description, due date, assignee, Column, Position, creator, creation time, last update time, and Comments of the Card, with Comments ordered by creation time from oldest to newest.
8. IF a Board_User creates, updates, deletes, or requests a Card or Column that does not exist or belongs to a Board the requester cannot access, THEN THE relevant Service SHALL return HTTP 404 NOT_FOUND and leave all data unchanged.
9. IF a Board_Member attempts to delete a Card created by another User, THEN THE Card_Service SHALL return HTTP 403 with code FORBIDDEN and leave the Card unchanged. Creator rights are tied to immutable User ID and remain if that same User rejoins.
10. WHEN two Users edit Card content concurrently, THE Card_Service SHALL require a content-version or ETag precondition; stale content updates SHALL return HTTP 409 with code VERSION_CONFLICT and SHALL NOT overwrite newer content. Placement and content versions SHALL be independent, so a move does not invalidate a content edit.


### Requirement 9: Drag-and-Drop Card Movement

**User Story:** As a Board_User, I want to drag cards within and between columns, so that I can update task status quickly.

#### Acceptance Criteria

1. WHEN a Board_User drops a Card before or after a valid anchor Card in the same Column, THE Card_Service SHALL place it adjacent to that anchor and preserve a unique rank order. A drop target SHALL also support `{Column_ID, start}` and `{Column_ID, end}` to place the Card at the beginning or end of a Column.
2. WHEN a Board_User drops a Card before or after a valid anchor Card in another Column of the same Board, THE Card_Service SHALL move it adjacent to that anchor and record completion transitions if the move crosses the Done_Column boundary. A drop target SHALL also support `{Column_ID, start}` and `{Column_ID, end}` across Columns in the same Board.
3. IF a move anchor does not exist in the destination Column or was deleted before commit, THEN THE Card_Service SHALL return HTTP 409 with code MOVE_ANCHOR_CONFLICT and leave placement unchanged. IF the source Card is supplied as its own anchor, THEN THE Card_Service SHALL return HTTP 400 with code INVALID_DESTINATION and leave placement unchanged.
4. IF a Board_User drops a Card into a Column that belongs to a different Board, THEN THE Card_Service SHALL return HTTP 404 with code NOT_FOUND and leave placement unchanged.
5. WHEN a move completes, THE Card_Service SHALL preserve card content and total card count, update placement version and the Card's last-update timestamp, and preserve the exact rank order invariant. A move SHALL NOT update the content version.
6. WHEN two Board_Users move Cards concurrently, THE Card_Service SHALL serialize rank-key changes within the Board transaction and leave a unique deterministic order. Rank-key rebalance SHALL preserve visible order.
7. The user-interface drop rendering behavior SHALL follow the single measurable criterion in 9.12.
8. IF the Card_Service rejects a move, THEN THE RevoTask SHALL restore the prior display state and show the returned error code. If no response arrives within 10 seconds, THE RevoTask SHALL show “Outcome unknown; syncing” and reconcile with authoritative state; it SHALL NOT claim failure until rejection is confirmed.
9. WHEN a Board_User moves or reorders a Card to a different Position, THE Activity_Log SHALL record the source and destination Columns and Positions, acting User, and move time; a same-position no-op SHALL create no entry. A same-Column reorder SHALL be logged.
10. WHEN a covered mutation is retried with the same Idempotency_Key and canonical payload within 24 hours, THE RevoTask SHALL return the original result without repeating the mutation. The key SHALL be unique per User and mutation endpoint; a User's key SHALL NOT retrieve another User's result. Reuse by the same User and endpoint with a different payload SHALL return HTTP 409 IDEMPOTENCY_KEY_REUSED. Covered idempotency endpoints are Card creation (8.1), Comment creation (10.1), Card move/reorder (9.1–9.2), assignment/reassignment/clearing (11.1, 11.3–11.4), Card deletion (8.6), and Comment deletion (10.6–10.7).
11. WHEN any board mutation commits, THE RevoTask SHALL publish it to authorized live Board_User sessions within 5 seconds; the connection SHALL close on session expiry or access revocation. SSE SHALL authenticate by session cookie, send a heartbeat every 25 seconds, and retain/replay event cursors for 24 hours.
12. WHEN a User drops a Card, THE RevoTask SHALL render the optimistic placement within 200 ms on the client, measured from drop event to next rendered frame, independent of server latency.
