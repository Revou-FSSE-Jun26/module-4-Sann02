# Boards design

### Board_Service (R3, R5, R6)

| Endpoint | Behavior |
|---|---|
| `POST /boards` | Name 1-100 Unicode code points after trimming; accepts an IANA Board_Time_Zone; creator becomes administrator. Omitted time-zone default is Asia/Jakarta. |
| `GET /boards` | Only boards where the caller is a member. |
| `GET /boards/:id` | Board with columns and cards ordered by Rank_Key, exposing derived zero-based positions. Non-members get the same not-found response as nonexistent boards. |
| `PATCH /boards/:id` | Admin only. Name 1-100, description 0-500, optional valid IANA Board_Time_Zone; update requires current Board version. |
| `DELETE /boards/:id` | Admin only; captures each member's User ID, role, and join date plus captured administrator restore authority before revoking memberships; soft-deletes the Board and contents for the 30-day Restore_Window. Restore follows Requirement 20; purge follows Requirement 18.6. |
| `POST /boards/:id/invitations` `{email, role}` | Admin only. Validate email syntax and role; valid invitations are created by normalized email and transactionally emailed with generic HTTP 202 behavior whether or not an account exists. A current member address gets the same generic 202 after capacity/rate checks, without Invitation creation or email. Limits are 20 per admin per rolling hour, 3 per normalized address/Board per rolling 24 hours, and 50 pending per Board; member cap is 100. Pending invitations expire after 14 days; verified matching accounts may act on them. |
| `GET /invitations`, `POST /invitations/:id/accept`, `POST /invitations/:id/decline` | Only the verified matching invitee may access an Invitation. Expiry is evaluated on every read and action; own expired invitation returns 410 INVITATION_EXPIRED, other unknown/unauthorized IDs return 404 NOT_FOUND. Board_Cap and Board_Capacity are checked atomically on acceptance. |
| `DELETE /boards/:id/invitations/:invId` | Admin only; pending to revoked. |
| `GET /boards/:id/members` | Admin only: members with role and join date, plus unexpired pending invitations; response fields do not disclose invitee registration/verification status. |
| `PATCH /boards/:id/members/:userId` `{role}` | Admin only; last-admin guard. |
| `DELETE /boards/:id/members/:userId` | Admin removes; also unassigns that user's cards. |
| `POST /boards/:id/leave` | Member leaves; last-admin guard; unassigns that user's cards. |


### Property 23: Board creation and validation match the name-length rule
For any string, board creation succeeds with the creator set as administrator if and only if the trimmed name is 1 to 100 characters; otherwise no board is created and the error indicates the allowed length.
**Validates: Requirements 5.1, 5.2**


### Property 24: Board listing returns exactly the caller's boards
For any set of boards and memberships and any user, the list-boards result set equals exactly the boards for which that user has a membership entry, including the empty set.
**Validates: Requirements 5.3**


### Property 25: Board update applies submitted fields and validates bounds
For any board and any submitted (name, description, time zone) fields, the update succeeds and replaces exactly the submitted fields if and only if name (when submitted) is 1-100 NFC-normalized code points after trimming, description (when submitted) is 0-500 NFC-normalized code points, and time zone (when submitted) is a valid IANA identifier; updates require the current Board version, otherwise the invalid field or stale-version error is returned and the Board is unchanged.
**Validates: Requirements 5.4, 5.8**


### Property 26: Board soft deletion masks ordinary reads and preserves only permitted event metadata
For any board with columns, cards, comments, and invitations, after administrator deletion ordinary board-scoped reads cannot retrieve the Board or its content. Content remains recoverable only under Requirement 20 during the 30-day Restore_Window, then is purged under Requirement 18.6. Pseudonymous activity events follow the configured event-retention period and contain no names, titles, email addresses, or comment content.
**Validates: Requirements 5.5**


### Property 27: Board reads return columns and cards in ascending rank order
For any board state, requesting the board returns columns and cards in ascending Rank_Key order and exposes zero-based positions derived from that order.
**Validates: Requirements 5.6**
