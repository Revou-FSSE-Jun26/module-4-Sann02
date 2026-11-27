# Columns, cards and movement design

### Column_Service (R7)

`POST /boards/:id/columns`, `PATCH /columns/:id` (rename), `POST /columns/:id/move` (target position), `DELETE /columns/:id?destinationColumnId=`, and `POST /columns/:id/restore`. Name uniqueness is case-insensitive per board. Only administrators may reorder, delete, or restore columns. Deleting a non-empty column requires a valid destination on the same board that is not the column itself; cards are appended to the destination in original order. Deletion is soft and the Done designation is cleared when applicable. Restore locks the Board row before checking the administrator role; a conflicting name may be replaced with a valid new name, and the restored Column is placed last without Done status.


### Card_Service (R8, R9, R16.6)

`POST /columns/:id/cards`, `GET /cards/:id`, `PATCH /cards/:id` (title, description, date-only due date; absent fields unchanged; `dueDate: null` clears), `DELETE /cards/:id`, `POST /cards/:id/move` with destination column, before/after or start/end anchor, placement version, and Idempotency_Key, and `POST /cards/:id/restore`. A card creator or administrator may delete it, including after the creator leaves and rejoins by the same User ID; deletion is soft for 30 days. Content version and placement version are separate. Stale content writes return 409. Moves update placement version and last-update time without changing content version. Every successful user-requested move, including within-column reorder, is logged; rejected moves do not mutate or log. Assignment is last-write-wins in transaction commit order. A timeout leaves the client in a syncing/unknown-outcome state until authoritative fetch or live event reconciliation. Card restoration uses the Board row lock, active original Column, end position with a newly generated Rank_Key, current Board membership for the assignee (otherwise clear it), and the Requirement 20.5 Done/Completion_Event rule.


### Property 28: Column creation, rename, and move obey uniqueness and rank rules
For any board and candidate column name, create/rename succeeds if and only if the trimmed name is 1-50 NFC-normalized Unicode code points and case-insensitively unique among the board's other column names; an administrator move to a valid target order preserves unique Rank_Key ordering, while a member move is forbidden and leaves order unchanged. The Done flag remains unchanged by reorder.
**Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6**


### Property 29: Column deletion requires emptiness or a valid migration destination
For any column, deletion is permitted only to an administrator. If empty, the column is soft-deleted and its Done designation is cleared when set. If nonempty, deletion succeeds only with a valid destination column on the same board; cards are moved in their previous relative order and source deletion clears Done designation without transferring it. Each card crossing the Done boundary emits one completion event in the same transaction. On rejection, columns, cards, and completion state remain unchanged.
**Validates: Requirements 7.7, 7.8, 7.9, 7.10**


### Property 30: Card creation and partial update preserve untouched fields
For any valid title, a created card has that title, empty description, no due date, no assignee, and a new last Rank_Key; active cards are returned in Rank_Key order with zero-based Positions derived from that order. For any card and any valid subset of {title, description, dueDate}, updating with that subset changes exactly the submitted fields, bumps content_version and updated_at, and leaves every other field byte-for-byte equal to its prior value. For any invalid subset (bad title/description length, invalid date-only due date), the update is rejected and the Card is entirely unchanged.
**Validates: Requirements 8.1, 8.2, 8.3, 8.4**


### Property 31: Due-date clearing and date-only parsing are exact
For any card, clearing its due date results in `dueDate === null` and a bumped content version and updated_at. A valid due-date string parses and persists as the same LocalDate/SQL date without conversion to a UTC instant; changing the Board_Time_Zone preserves that local calendar date.
**Validates: Requirements 5.6, 8.3, 8.5, 17.11**


### Property 32: Card soft deletion preserves rank order and respects authorization
For any active Card, deletion by its creator or a Board_Administrator soft-deletes the Card and its Comments. Active Cards retain their Rank_Key order, and their dense zero-based Positions are derived from the remaining active Cards without rewriting stored ranks. Deletion by another member is rejected with an authorization error and leaves the Card and Comments unchanged.
**Validates: Requirements 8.6, 8.9, 16.6**


### Property 33: Card reads return comments oldest-to-newest
For any card with any number of comments, requesting the card returns its comments sorted strictly ascending by creation time, alongside the title, description, due date, assignee, column, position, creator, creation time, and last update time.
**Validates: Requirements 8.7**


### Property 34: Concurrent card updates enforce the version precondition
For any card and any two updates submitted with versions v1 < v2 ≤ current, applying the update carrying the stale version after the other has committed fails with a conflict and does not overwrite the state produced by the newer update.
**Validates: Requirements 8.10**


### Property 35: Card moves preserve rank ordering and totals
For any source and destination column in the same board, an anchor-based move places the card immediately before or after the valid anchor, preserves card content and card count, increments placement version, and maintains unique rank order. Missing or deleted anchors return MOVE_ANCHOR_CONFLICT without changing placement. A move across the Done boundary updates Completed_At and emits an immutable completion event atomically.
**Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5**


### Property 36: Concurrent moves serialize to a unique rank order
For any board and any set of concurrently issued card or column move operations, the final state is identical to applying the same operations in some serial order: rank keys are unique, exposed positions have no duplicates, and no card or column is lost or duplicated.
**Validates: Requirements 9.6**


### Property 37: A rejected or timed-out move leaves the client state as if it never happened
For any optimistic client move followed by a confirmed server rejection, the client returns to the prior placement. For a timeout with unknown server outcome, the client shows syncing and reconciles to authoritative state rather than assuming rollback.
**Validates: Requirements 9.8**


### Property 38: Move logging is exact and move idempotency keys prevent double application
For any move that changes column or rank, exactly one activity-log entry is created recording source/destination columns and positions, the acting user, and the time; a same-position no-op creates zero entries. For any move request replayed with the same idempotency key and payload, the board state after replay equals the state after the first request.
**Validates: Requirements 9.9, 9.10**


### Property 68: Concurrent duplicate idempotency requests apply once
For any covered mutation, two in-flight requests with the same User, endpoint, Idempotency_Key, and canonical payload commit at most one mutation and return the same stored result.
**Validates: Requirements 9.10, 18.17**


### Property 69: Reusing an idempotency key with another payload is rejected
For any covered mutation, reusing an Idempotency_Key with a different canonical payload returns HTTP 409 IDEMPOTENCY_KEY_REUSED and does not apply the second mutation.
**Validates: Requirement 18.17**
