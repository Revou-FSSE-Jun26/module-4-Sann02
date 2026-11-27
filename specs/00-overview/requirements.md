# Overview requirements

# Requirements Document

## Introduction

RevoTask is a Trello-like kanban board web application. Visitors register and log in before using the application. Any registered User may create a Board and becomes its first Board_Administrator; Board_Member means a User with the member role on an existing Board. Board users organize columns, create and move cards with drag-and-drop, comment, search cards, and track assigned tasks. Board administrators manage member access, oversee all cards, and monitor team activity through board analytics. All users manage a personal profile and receive activity notifications.

## Glossary

- **RevoTask**: The kanban board application as a whole, including its backend and user interface.
- **Auth_Service**: The component that handles registration, login, logout, and sessions.
- **Profile_Service**: The component that manages user profile data.
- **Board_Service**: The component that manages boards, invitations, and board membership.
- **Column_Service**: The component that manages columns and column order within a board.
- **Card_Service**: The component that manages cards, card positions, and card moves.
- **Comment_Service**: The component that manages card comments.
- **Assignment_Service**: The component that manages assignment of cards to board users.
- **Search_Service**: The component that searches cards and lists assigned tasks.
- **Notification_Service**: The component that creates and delivers notifications.
- **Activity_Log**: The per-board chronological record of actions performed on that board.
- **Analytics_Service**: The component that computes board analytics for administrators.
- **User**: A person with an active registered RevoTask account.
- **Board**: A workspace containing columns and cards, shared among its users.
- **Board_Member**: A User who belongs to a Board and has the member role on it.
- **Board_Administrator**: A User who belongs to a Board and has the administrator role on it. The User who creates a Board is its first Board_Administrator.
- **Board_User**: Either a Board_Member or a Board_Administrator of a given Board.
- **Column**: An ordered vertical list within a Board that contains Cards (for example "To Do").
- **Card**: A task item with a title, description, optional due date, and optional assignee, located in exactly one Column.
- **Position**: The dense zero-based index of an active Column within its Board or an active Card within its Column, derived from Rank_Key order and returned by the API.
- **Session**: An authenticated period of a User, identified by a session token.
- **Invitation**: A request addressed to a normalized email address to join a Board with a specified role; only a verified account signing in with the matching address may act on it. For an address without a verified account, its transactional email is the notification until a matching verified account exists.
- **Notification**: A message addressed to one User about an event, with a read or unread state.
- **Overdue_Card**: An active Card with a Date_Only_Due_Date that is before the current local calendar date in its Board_Time_Zone and with null Completed_At.
- **Done_Column**: A Column explicitly marked as complete for its Board. A Board has at most one Done_Column; if none is configured, no Column is treated as complete and no Card is considered overdue-exempt.
- **UTC**: Coordinated Universal Time, used for stored timestamps and instant-based date-range boundaries.
- **Verified_Email**: An email address confirmed through a single-use verification token before its account can accept an Invitation or authorize account recovery.
- **Board_Time_Zone**: The Board's configured IANA time-zone identifier used to interpret date-only due dates and analytics calendar-day boundaries.
- **Board_Cap**: The maximum number of active Boards of which a User may be a member, counting both created and joined Boards.
- **Restore_Window**: The 30-day period following soft deletion during which a Board, Column, Card, or Comment may be restored; after that period its content is purged.
- **Completed_At**: The timestamp at which a Card most recently entered the Done_Column; null while the Card is not complete.
- **Completion_Event**: An immutable event recording a Card's transition into or out of the Done_Column, identified by stable User and Column IDs.
- **Mention**: A reference to a Board_User by stable User ID, inserted using the application's mention picker.
- **Rank_Key**: An internal sortable key used to order Cards or Columns; API responses expose zero-based Position values derived from rank order.
- **Idempotency_Key**: A client-generated key bound to one canonical mutation request, unique within the pair of authenticated User ID and mutation endpoint.
- **Transactional_Outbox**: A durable record committed with a domain mutation and processed asynchronously for notification creation and delivery.
- **Invitation_Limit**: At most 20 invitations created by one Board_Administrator in a rolling hour, and at most 3 invitations to the same normalized email address for one Board in a rolling 24-hour period.
- **Board_Capacity**: At most 100 current members and 50 pending Invitations on a Board.
- **Search_Cursor**: An opaque keyset-pagination continuation token containing a query-and-filter fingerprint and the last returned sort tuple.
- **Soft_Deleted**: Unavailable to ordinary reads and writes but recoverable during the 30-day Restore_Window.
- **Search_Filter**: The shared filter set for Search_Service and administrator oversight: assignee, Column, due-date range, overdue state, due-within-7-days state, and unassigned state. Overdue means active, unfinished, and with a due local date earlier than the current local calendar date in the Board_Time_Zone. Due within 7 days means unfinished and due from the current local date through the local date seven calendar days later, inclusive. Unassigned means the Card has no assignee.
- **Analytics_Event_Count**: Per-actor counts separated by event type: Card creation, Comment creation, and entry into the Done_Column.
- **System_Actor**: The non-human application actor recorded when an automated operation has no human initiator.
- **Restore_Authority**: Board_Administrators captured when a Board is deleted, excluding any User erased during the Restore_Window; a remaining captured administrator may request restoration during that window.
- **Date_Only_Due_Date**: A calendar date entered without a time and stored as that local date only. It becomes overdue at 00:00 at the start of the following calendar day in the Board_Time_Zone. Date-range searches compare local calendar dates.
- **Trusted_Proxy_Hop_Count**: The configured number of trusted reverse-proxy hops used to derive a request's source IP; when unset, the socket peer address is the source IP.
- **Single_Use_Token**: A cryptographically random token of at least 128 bits, stored only as a hash and usable once before expiry.
- **Per_Board_Pseudonym**: A board-scoped identifier used in place of a User's identity; its use for erasure SHALL follow Requirement 21.
- **Confirmation_Token**: A single-use value issued by the server for one destructive action and expiring five minutes after issuance.

### Shared data and security rules

- Text length limits count Unicode code points after Unicode NFC normalization. Names and titles are trimmed at both ends before validation; whitespace-only values are invalid wherever a minimum length is 1. Descriptions and comments preserve intentional internal whitespace. Board, column, and display names are trimmed.
- User-authored text is rendered as plain text with HTML escaped. Comments do not support HTML or Markdown. Avatar uploads SHALL have their actual format and dimensions inspected from image metadata before full pixel decoding; uploads larger than 1024 by 1024 pixels are rejected before full decode. Accepted images are decoded and re-encoded as PNG or JPEG; claimed extension and content type are not trusted.
- Avatar URL authentication and shared-Board visibility SHALL follow Requirement 4.11.
- Board-scoped requests by non-members return the same not-found response as requests for nonexistent boards or their contents, except that an eligible captured Restore_Authority may use the restore endpoint under Requirement 20.1 and may list restorable Boards under Requirement 20.7. The listing SHALL return only the Board name and deletion date. These are the only exceptions to Requirement 3.2. Registration and invitation responses use generic responses that do not reveal whether an email is registered. Notification reads for missing and foreign IDs return the same not-found response.
- Each mutating request checks authorization inside the transaction immediately before commit. Membership, role, assignment, and last-administrator invariants use a per-board row lock. Domain changes and activity/completion events commit atomically. Notification outbox rows commit atomically with domain changes; notification creation and delivery are retried after commit and cannot fail the originating action.
- Operations enforcing per-user limits or spanning multiple Boards SHALL serialize on the affected User rows and Board rows in a consistent lock order: User rows by ascending immutable User ID, then Board rows by ascending Board ID. Board_Cap checks and membership mutations SHALL lock the affected User row; board-scoped capacity, assignment, membership, and invitation mutations SHALL lock the Board row. All checks and writes SHALL commit or roll back together.
- Access tokens are stored only in Secure, HttpOnly, SameSite cookies; state-changing cookie-authenticated requests require CSRF protection. Responses set a restrictive Content-Security-Policy and CORS allows only configured origins. Live connections authenticate using the session cookie, never a query-string token, and close on session expiry or membership removal.
- Transactional email for account verification, password reset, and board invitations is in scope. Email activity-notification delivery is out of scope. Activity_Log, outbox, and Notification records retain only pseudonymous actor/target IDs and non-content event metadata; board names, card titles, comment text, email addresses, and display-name snapshots are not retained in those records.
- Account-erasure behavior SHALL follow Requirement 21.
- Labels, checklists, attachments, and activity-notification email are non-goals. Board, column, card, and comment deletions are soft-deleted and restorable during the retention window in Requirement 18.
- Capacity and rate limits are enforced atomically with the operation they protect; invitation limits and board capacity use Requirements 6.14–6.15 as their single source of truth.
- Search-cursor behavior and stale-cursor conditions SHALL follow Requirement 12.2.
- Search_Service and administrator oversight SHALL apply the Search_Filter definitions above. Search cursors for My Tasks SHALL bind to the selected sort tuple and filters.
- Password-reset requests and email-change verification requests SHALL each be limited to one request per normalized account per 60 seconds, five requests per account per rolling hour, and 20 requests per source IP per rolling hour. Exceeding any limit returns HTTP 429 RATE_LIMITED and sends no additional message.
- Verification-resend and password-reset requests SHALL return the same HTTP 202 response for known, unknown, and unverified account identifiers unless a limit is reached. Their rate-limit counters SHALL use normalized email keys and any applicable source-IP keys and SHALL be checked before account lookup, identically for known, unknown, and unverified identifiers; a reached limit SHALL return the same HTTP 429 RATE_LIMITED response for each.
- Password-reset, email-verification, and email-change verification tokens SHALL be Single_Use_Tokens. A successful token request SHALL issue a new token and invalidate earlier tokens of the same kind for that account; a failed enqueue SHALL leave existing tokens unchanged. Token values SHALL never appear in logs. Pages that receive or process token links SHALL set `Referrer-Policy: no-referrer`.
- Each token's lifetime and delivery-retry window SHALL start at token creation, and retries SHALL stop when that token expires. A new request SHALL issue a new token under the rule above. The email-change verification token lifetime is 24 hours.
- Confirmation_Tokens SHALL be bound to the destructive action for which they were issued, stored only as hashes, never logged, and usable once before their five-minute expiry. An invalid, expired, or reused Confirmation_Token SHALL cause no destructive mutation and return [OPEN: HTTP status and error code for an invalid, expired, or reused Confirmation_Token].
- A password-reset queue-unavailable response SHALL be determined before account lookup and SHALL be identical for existing and unknown account identifiers, preserving the generic response rule in Requirement 2.9.
- Registration-message queue health SHALL be checked before account lookup. A queue failure SHALL return the same HTTP 503 MESSAGE_ENQUEUE_UNAVAILABLE response for known, unknown, and unverified account addresses. Verification-resend and password-reset rate-limit counters SHALL be checked before account lookup as specified above.
- Rate limits keyed by account SHALL use the normalized email defined in Requirement 1.3. The source IP SHALL be the socket peer address unless a Trusted_Proxy_Hop_Count is configured; when configured, the application SHALL derive the address using exactly that many trusted proxy hops and ignore untrusted forwarding data.
- Date_Only_Due_Dates SHALL preserve the submitted local calendar date when the Board_Time_Zone changes. Due-date status and date-range comparisons SHALL use that local date in the Board's current time zone as defined in the Glossary.
- Board restoration SHALL follow Requirement 20.
- Completion state is defined only by the configured Done_Column and Completed_At. Deleting the Done_Column clears the designation and does not transfer completion state to its destination; this applies to both ordinary column deletion and deletion with card migration.

## Requirements


## Error Contract Appendix (normative)

CONFLICT is a category for HTTP 409 responses and SHALL NOT be emitted as an error code. Codes below are the complete set of error codes used in this Requirements document. Validation failures include field details where applicable; other responses SHALL NOT expose protected resource existence or sensitive input.

| Code | HTTP status | Requirements that use the code |
|---|---:|---|
| AUTHENTICATION_REQUIRED | 401 | 2.5, 2.7 |
| BOARD_CAPACITY_REACHED | 409 | 6.2, 6.14 |
| BOARD_LIMIT_REACHED | 409 | 6.2, 18.5 |
| BOARD_RESTORE_UNAVAILABLE | 409 | 20.3 |
| CARD_LIMIT_REACHED | 409 | 18.5, 20.5 |
| COLUMN_NOT_EMPTY | 409 | 7.8 |
| COLUMN_LIMIT_REACHED | 409 | 18.5 |
| EMAIL_IN_USE | 409 | 4.9 |
| EMAIL_NOT_VERIFIED | 403 | 2.2 |
| FORBIDDEN | 403 | 3.3, 5.7, 6.12, 7.1–7.7, 7.11, 8.9, 10.8, 16.7, 17.7, 17.12 |
| IDEMPOTENCY_KEY_REUSED | 409 | 9.10, 18.17 |
| INVALID_CREDENTIALS | 401 | 2.2 |
| INVALID_AVATAR | 400 | 4.4 |
| INVALID_CURRENT_PASSWORD | 403 | 4.6 |
| INVALID_DESTINATION | 400 | 7.10, 9.3 |
| INVALID_MENTION | 400 | 10.10 |
| INVALID_RESET_TOKEN | 401 | 2.9 |
| INVALID_VERIFICATION_TOKEN | 401 | 4.9 |
| INVITATION_EXPIRED | 410 | 6.13 |
| INVITATION_NOT_PENDING | 409 | 6.13 |
| INVITATION_PENDING | 409 | 6.4 |
| LAST_ADMINISTRATOR | 409 | 3.5, 6.8, 18.13 |
| MESSAGE_ENQUEUE_UNAVAILABLE | 503 | 1.1, 2.9, 4.8, 6.1 |
| MOVE_ANCHOR_CONFLICT | 409 | 9.3 |
| NOT_FOUND | 404 | 3.2, 5.9, 6.12, 8.8, 9.4, 12.7, 14.8–14.9, 15.7, 16.5, 18.12, 20.4, 20.6 |
| PERSISTENCE_ERROR | 500 | 11.6 |
| PROFILE_NOT_AVAILABLE | 404 | 4.10–4.11 |
| RATE_LIMITED | 429 | 1.11, 2.3, 2.9, 4.8, 6.15, 10.12, 12.10, 18.1 |
| RESTORE_CONFLICT | 409 | 20.5 |
| SEARCH_CURSOR_STALE | 409 | 12.2 |
| VALIDATION_ERROR | 400 | 1.5, 2.9, 3.7, 4.7, 4.9, 5.2, 5.8, 6.1, 7.2, 7.4, 7.6, 8.2, 8.4, 10.2, 10.5, 11.2, 12.3, 12.5–12.6, 13.8, 16.5, 17.8, 17.10 |
| VERSION_CONFLICT | 409 | 5.4, 8.10, 10.4 |

Requirement 16.3 is a reference to the normative validation rule in Requirement 12.3; it does not independently use VALIDATION_ERROR.
