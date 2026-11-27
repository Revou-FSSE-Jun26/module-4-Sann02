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

### Requirement 1: User Registration

**User Story:** As a visitor, I want to register an account, so that I can use RevoTask.

#### Acceptance Criteria

1. WHEN a visitor submits a display name, an email address, and a password that satisfy the validation rules, THE Auth_Service SHALL check verification-message queue health before looking up the normalized email. If the queue is unavailable, it SHALL return HTTP 503 MESSAGE_ENQUEUE_UNAVAILABLE before account lookup and SHALL create no account. If the queue is healthy and no active account exists for the normalized email, THE Auth_Service SHALL create an unverified User account, store the display name, normalized email and password hash, durably enqueue a verification message, and return HTTP 202 within 2 seconds. Account creation and enqueue SHALL commit atomically; on commit failure the service SHALL roll back the account and return HTTP 503 MESSAGE_ENQUEUE_UNAVAILABLE. If downstream delivery fails after enqueue, the account SHALL remain unverified and delivery SHALL be retried only until the verification token expires 24 hours after token creation; the User may request a resend under criterion 1.11.
2. THE Auth_Service SHALL require a password of 8 to 128 NFC-normalized Unicode code points and reject passwords found in a breached-password blocklist; composition rules are not required. Passwords SHALL be hashed using Argon2id with per-password salts.
3. THE Auth_Service SHALL require the email address to be 3 to 254 characters long, to be in a valid email format (one "@" separating a non-empty local part and a domain containing at least one "."), and to be unique, compared case-insensitively, among active User accounts. Email addresses SHALL be trimmed and normalized to lowercase for comparison and storage. An address released after completed erasure MAY be registered again.
4. IF a visitor submits an email address that belongs to an existing User, THEN THE Auth_Service SHALL perform the same input validation, password-hash computation, and pre-lookup queue-health check as the new-account path. If the queue is available, it SHALL execute and roll back an equivalent account-and-outbox write transaction, return the same HTTP 202 response, create no additional User, and send no email; if the queue is unavailable, it SHALL return the same HTTP 503 MESSAGE_ENQUEUE_UNAVAILABLE response as for a new address. Response bodies SHALL be identical for each outcome, and the absolute difference between median response times for existing and new addresses SHALL be under 50 ms when measured over 1,000 requests per case under the same deployment and load conditions.
5. IF a visitor submits a registration with a missing or invalid field, THEN THE Auth_Service SHALL return HTTP 400 VALIDATION_ERROR identifying each invalid field, create no User account, and not include the submitted password in the response.
6. THE Auth_Service SHALL store passwords only as salted one-way hashes.
7. THE Auth_Service SHALL require the display name to be 1 to 50 Unicode code points long after leading and trailing whitespace is removed.
8. IF a registration submission is rejected, THEN THE Auth_Service SHALL NOT include the submitted password in the returned error.
9. WHEN a visitor completes registration, THE Auth_Service SHALL issue a verification link that expires after 24 hours; account creation and message enqueue SHALL follow criterion 1.1. The token SHALL follow the Single_Use_Token rules in Shared data and security rules.
10. IF a User has not verified their email address, THEN THE Auth_Service SHALL prohibit board invitations, invitation acceptance, and password-reset delivery to that account and SHALL return a generic response that does not reveal registration status.
11. WHEN a visitor requests registration or verification resend, THE Auth_Service SHALL limit registration to 10 requests per source IP per rolling hour and verification resends to one per normalized account identifier per 60 seconds and five per account per rolling hour. Verification-resend counter behavior for known, unknown, and unverified addresses SHALL follow Shared data and security rules; a throttled registration SHALL create no account.

### Requirement 2: Login, Logout, and Sessions

**User Story:** As a User, I want to log in and out securely, so that only I can access my boards.

#### Acceptance Criteria

1. WHEN a User submits a verified email address and the matching password, THE Auth_Service SHALL create a Session, set its token in a Secure, HttpOnly, SameSite cookie, return no session token in the response body, and complete the operation within 2 seconds. Correct credentials for an unverified account SHALL follow criterion 2.2.
2. IF a User submits a correct password for an unverified account, THEN THE Auth_Service SHALL create no Session and return HTTP 403 EMAIL_NOT_VERIFIED without incrementing or resetting login-failure counters. IF the email is unknown or the password does not match an account, THEN THE Auth_Service SHALL create no Session and return HTTP 401 INVALID_CREDENTIALS; an unverified account with an incorrect password SHALL receive INVALID_CREDENTIALS and its failure SHALL count under criterion 2.3.
3. THE Auth_Service SHALL count failed login attempts per (normalized email address, source IP) pair and per source IP. A pair SHALL be limited to 5 failed attempts per 15-minute window, and a source IP SHALL be limited to 30 failed attempts per 15-minute window. Each window SHALL start with its first failed attempt and SHALL NOT be extended by attempts made while throttled. Unknown and registered email addresses SHALL receive equivalent response and throttling behavior. After a limit is reached, subsequent attempts in that window SHALL return HTTP 429 RATE_LIMITED. Source IP derivation SHALL follow the Shared data and security rules. The absolute difference between the median response times for unknown-email and wrong-password login attempts SHALL be under 50 ms over 1,000 requests per case under the same deployment and load conditions, using the measurement rule in Requirement 1.4.
4. WHEN a login attempt for an email address succeeds, THE Auth_Service SHALL reset the applicable account and source-IP failure counters.
5. WHEN a User logs out with a valid session cookie, THE Auth_Service SHALL invalidate that Session, clear the cookie, and reject later requests using it with HTTP 401 AUTHENTICATION_REQUIRED; other Sessions remain valid.
6. WHEN a Session has received no authenticated user action for 30 minutes, or reaches an absolute lifetime of 30 days, THE Auth_Service SHALL invalidate it. Live connections and heartbeats SHALL NOT extend idle expiry and SHALL close when the Session expires.
7. IF a request to any RevoTask function other than registration, login, email verification, verification resend, password-reset request or completion, and email-change confirmation carries a missing, malformed, invalid, expired, or logged-out session token, THEN THE Auth_Service SHALL reject it with HTTP 401 and code AUTHENTICATION_REQUIRED, perform no requested operation, and leave stored data unchanged.
8. WHEN a request carries a valid session cookie, THE Auth_Service SHALL identify the User who owns that Session and make the identity available for downstream authorization on that request.
9. WHEN a User requests password reset, THE Auth_Service SHALL durably enqueue a reset link to a verified email address; response and rate-limit behavior SHALL follow Shared data and security rules. Reset links expire 30 minutes after token creation; invalid, expired, or reused tokens return HTTP 401 with code INVALID_RESET_TOKEN and change no password. A valid reset token with a new password satisfying Requirement 1.2 SHALL update the password and invalidate all active sessions. A password that violates Requirement 1.2 SHALL return HTTP 400 VALIDATION_ERROR, preserve the password and sessions, and leave the token unused. The token SHALL follow the Single_Use_Token rules in Shared data and security rules. IF token and message enqueue cannot be committed, THE Auth_Service SHALL change no state and return HTTP 503 MESSAGE_ENQUEUE_UNAVAILABLE; this response SHALL be the same for existing and unknown accounts.
10. WHEN a User requests their active sessions, THE Auth_Service SHALL list only that User's sessions with creation and last-activity timestamps; revoke-all SHALL invalidate every session atomically and require a fresh login.

### Requirement 3: Board-Level Roles and Authorization

**User Story:** As a Board_Administrator, I want role-based access on each board, so that only permitted users can perform restricted actions.

#### Acceptance Criteria

1. THE Board_Service SHALL assign each Board_User exactly one role on that Board, either Board_Member or Board_Administrator.
2. IF a User who is not a Board_User of a Board requests any read or write operation on that Board or its contents, THEN THE Board_Service SHALL return HTTP 404 NOT_FOUND as specified in the Error Contract Appendix, indistinguishable from a nonexistent Board or resource, return no Board data, and leave all data unchanged. The only exceptions are the board-restore endpoint for an eligible captured Restore_Authority under Requirement 20.1 and the restricted restorable-Board listing under Requirement 20.7.
3. IF a Board_Member requests an operation reserved for Board_Administrators, THEN THE Board_Service SHALL return HTTP 403 FORBIDDEN as specified in the Error Contract Appendix and leave the Board unchanged.
4. THE Board_Service SHALL permit a Board_Administrator to perform every operation that a Board_Member can perform on the same Board.
5. IF a request would leave a Board with zero Board_Administrators (by removing the last Board_Administrator, changing the last Board_Administrator's role to Board_Member, or the last Board_Administrator leaving the Board), THEN THE Board_Service SHALL return HTTP 409 LAST_ADMINISTRATOR and leave all membership and role data unchanged. The check and write SHALL be atomic under concurrent requests.
6. WHEN a Board_Administrator changes a Board_User's role, THE Board_Service SHALL apply the new role to that Board_User's next request on that Board and SHALL retain exactly one role for that Board_User. The last-administrator invariant SHALL be enforced only by Requirement 3.5.
7. IF a request attempts to assign a role other than Board_Member or Board_Administrator to a Board_User, THEN THE Board_Service SHALL return HTTP 400 VALIDATION_ERROR and leave the Board_User's existing role unchanged.

### Requirement 4: User Profile Management

**User Story:** As a User, I want to view and edit my profile, so that other users see accurate information about me.

#### Acceptance Criteria

1. WHEN a User requests the own profile, THE Profile_Service SHALL return the display name, email address, avatar image, and registration date of that User within 2 seconds.
2. WHEN a User submits a new display name of 1 to 50 NFC-normalized Unicode code points containing at least one non-whitespace character, THE Profile_Service SHALL update the display name and return it within 2 seconds.
3. WHEN a User uploads an avatar image in PNG or JPEG format of at most 2 MB (2,097,152 bytes) and dimensions no greater than 1024 by 1024 pixels, THE Profile_Service SHALL decode and re-encode it, store it as that User's avatar, replace any previous avatar, and confirm within 5 seconds.
4. IF a User uploads an avatar image in a format other than PNG or JPEG, larger than 2 MB, or with dimensions greater than 1024 by 1024 pixels, THEN THE Profile_Service SHALL return HTTP 400 INVALID_AVATAR identifying the invalid property and keep the existing avatar unchanged.
5. WHEN a User submits the current password and a new password that satisfies the password rules, THE Profile_Service SHALL replace the stored password hash, invalidate all other Sessions of that User, and keep the Session that submitted the request active.
6. IF a User submits an incorrect current password in a password change request, THEN THE Profile_Service SHALL return HTTP 403 INVALID_CURRENT_PASSWORD, and keep the existing password and all Sessions unchanged.
7. IF a User submits a new password that does not satisfy the password rules, THEN THE Profile_Service SHALL return HTTP 400 VALIDATION_ERROR identifying which password rule was violated, and keep the existing password and all Sessions unchanged.
8. WHEN a User requests an email change to a valid, unused address of at most 254 characters and re-authenticates with the current password, THE Profile_Service SHALL durably enqueue a verification link that expires after 24 hours; it SHALL change the email only after verification succeeds. The token SHALL follow the Single_Use_Token rules in Shared data and security rules. Requests SHALL follow the limits in Shared data and security rules. IF token and message enqueue cannot be committed, THE Profile_Service SHALL change no state and return HTTP 503 MESSAGE_ENQUEUE_UNAVAILABLE.
9. IF an email-change address is invalid or already in use, THE Profile_Service SHALL return HTTP 400 VALIDATION_ERROR or HTTP 409 EMAIL_IN_USE and preserve the current address. Invalid, expired, or reused verification tokens SHALL return HTTP 401 INVALID_VERIFICATION_TOKEN and preserve the current address.
10. WHEN a User views another User's profile, THE Profile_Service SHALL return display name and avatar only if both are current members of a shared active Board; otherwise it SHALL return HTTP 404 with code PROFILE_NOT_AVAILABLE. Board logs SHALL use pseudonymous actor IDs and retain no display-name snapshots.
11. WHEN a User requests an avatar URL, THE Profile_Service SHALL require a valid authenticated session. It SHALL return the requesting User's own avatar if present; for another User's avatar it SHALL return the image only if both Users are current members of a shared active Board. Otherwise it SHALL return HTTP 404 PROFILE_NOT_AVAILABLE.

### Requirement 5: Board Creation and Management

**User Story:** As a User, I want to create and manage boards, so that I can organize work for my team.

#### Acceptance Criteria

1. WHEN a User submits a board name of 1 to 100 NFC-normalized Unicode code points after trimming and optionally supplies a valid IANA Board_Time_Zone, THE Board_Service SHALL create a Board, assign the creator the Board_Administrator role, and return the Board. If omitted, the time zone SHALL default to Asia/Jakarta.
2. IF a User submits an empty or overlong board name or supplies an invalid Board_Time_Zone, THEN THE Board_Service SHALL return HTTP 400 with code VALIDATION_ERROR and field details and create no Board.
3. WHEN a User requests the list of Boards, THE Board_Service SHALL return only active Boards of which that User is a Board_User, and SHALL return an empty list if none exist.
4. WHEN a Board_Administrator submits one or more valid Board fields (name: 1 to 100 NFC-normalized Unicode code points after trimming; description: 0 to 500 NFC-normalized Unicode code points; time zone: valid IANA identifier), THE Board_Service SHALL update only submitted fields and return the Board with an incremented version. Updates SHALL require the current Board version; stale updates return HTTP 409 VERSION_CONFLICT. A Board_Administrator SHALL be able to change the Board_Time_Zone.
5. WHEN a Board_Administrator requests Board deletion with a valid Confirmation_Token, THE Board_Service SHALL capture each Board_User's User ID, role, and join date in the restoration membership snapshot and capture the Board_Administrators as Restore_Authority before revoking memberships. It SHALL then soft-delete the Board and its contents, revoke memberships and invitations, and make it unavailable to all users. Restoration during the 30-day Restore_Window SHALL follow Requirement 20. After 30 days, content SHALL be purged while pseudonymous event metadata remains for the Requirement 18.6 event-retention period.
6. WHEN a Board_User requests a Board, THE Board_Service SHALL return the Board with its Columns and Cards in ascending Rank_Key order and expose zero-based Position values. Cards created by other Board_Users SHALL appear in the shared board. Date_Only_Due_Dates SHALL display their retained submitted local calendar date.
7. IF a Board_Member submits an update or deletion request for a Board, THEN THE Board_Service SHALL return HTTP 403 with code FORBIDDEN and leave the Board unchanged.
8. IF a Board_Administrator submits an update with a board name that is empty or longer than 100 NFC-normalized Unicode code points, or a description longer than 500 NFC-normalized Unicode code points, THEN THE Board_Service SHALL return HTTP 400 with code VALIDATION_ERROR and field details, and leave the Board unchanged.
9. IF a User requests a Board that does not exist or of which that User is not a Board_User, THEN THE Board_Service SHALL return HTTP 404 with code NOT_FOUND and no Board data.

### Requirement 6: Board Invitations and Membership Access Control

**User Story:** As a Board_Administrator, I want to manage who can access my board and with which role, so that I can control team access.

#### Acceptance Criteria

1. IF a Board_Administrator submits an email address with invalid syntax or a role outside the defined Board roles, THEN THE Board_Service SHALL return HTTP 400 VALIDATION_ERROR and create no Invitation or message. WHEN a Board_Administrator submits a syntactically valid email address and a defined Board role, THE Board_Service SHALL normalize the address using Requirement 1.3, create a pending Invitation keyed by that normalized address, durably enqueue an invitation message through transactional email, and return the same HTTP 202 response regardless of whether a User with that address exists or is verified. If invitation creation and message enqueue cannot be committed atomically, the service SHALL create no Invitation and return HTTP 503 MESSAGE_ENQUEUE_UNAVAILABLE. A verified User whose normalized sign-in email matches the Invitation SHALL be able to see and act on it. At or after 14 days from creation, every Invitation read, accept, decline, and pending-capacity calculation SHALL evaluate expiry and persist the expired status; an expired Invitation SHALL not count toward pending capacity and SHALL not be accepted or declined.
2. WHEN a verified User whose normalized sign-in email matches an Invitation accepts that pending Invitation and is below the Board_Cap and the Board's member cap, THE Board_Service SHALL add the User to the Board with the role specified in the Invitation, set the Invitation status to accepted, and record the join date. If the User is at the Board_Cap, it SHALL return HTTP 409 BOARD_LIMIT_REACHED; if the board has 100 members, it SHALL return HTTP 409 BOARD_CAPACITY_REACHED. In either case the Invitation remains pending. The inviter notification follows Requirement 14.
3. WHEN an invited User declines a pending Invitation, THE Board_Service SHALL set the Invitation status to declined and leave membership unchanged. The inviter notification follows Requirement 14.
4. IF a Board_Administrator submits an Invitation to an address that belongs to a current Board_User, THE Board_Service SHALL perform capacity and rate-limit checks before checking membership, then return the same generic HTTP 202 response as a new Invitation without creating an Invitation or sending email. Response-time distributions SHALL follow the tolerance in Requirement 1.4. IF the address instead has a pending Invitation, THEN THE Board_Service SHALL return HTTP 409 INVITATION_PENDING and create no new Invitation.
5. IF a Board_Administrator submits a syntactically valid email address that does not match an existing verified account, THEN THE Board_Service SHALL still create and email a pending Invitation under criterion 6.1; response body, status, timing, member-list fields, capacity behavior, and rate-limit behavior SHALL NOT disclose whether the address is registered or verified.
6. WHEN a Board_Administrator changes a Board_User's role, THE Board_Service SHALL update it and apply the new role to the User's next request. The update SHALL use the atomic guard in Requirement 3.5.
7. WHEN a Board_Administrator removes a Board_User, THE Board_Service SHALL revoke access and live subscriptions, unassign the User from all Cards on the Board, and hide board-scoped notification content on the next request, atomically. The removal notification follows Requirement 14.
8. Role change, removal, and leave operations SHALL use the atomic last-administrator guard defined in Requirement 3.5; rejection status and code SHALL follow that criterion.
9. WHEN a Board_Administrator revokes a pending Invitation, THE Board_Service SHALL set it to revoked and leave membership unchanged. The invitee notification follows Requirement 14.
10. WHEN a Board_User chooses to leave a Board and another Board_Administrator exists, THE Board_Service SHALL remove the User from the Board, close live subscriptions, and unassign the User from all Cards on the Board in one transaction. Notifications follow Requirement 14.
11. WHEN a Board_Administrator requests the member list, THE Board_Service SHALL return every Board_User with role and join date, and every unexpired Invitation with its current pending status; expiry SHALL be evaluated under criterion 6.1 before listing.
12. IF a Board_Member attempts to create or revoke an Invitation, change a role, remove a Board_User, or request the member list, THEN THE Board_Service SHALL return HTTP 403 with code FORBIDDEN and leave the Board unchanged. Non-members receive the same HTTP 404 and NOT_FOUND response as a nonexistent Board. An invitee may read, accept, or decline only their own Invitation. The invitee's own expired Invitation follows criterion 6.13; every other unknown or unauthorized invitation ID returns HTTP 404 with code NOT_FOUND.
13. IF the invitee attempts to accept or decline their own expired Invitation, THEN THE Board_Service SHALL return HTTP 410 with code INVITATION_EXPIRED and leave its expired status and Board membership unchanged. IF the Invitation is in any other non-pending status, THEN THE Board_Service SHALL return HTTP 409 with code INVITATION_NOT_PENDING and leave the Invitation status and Board membership unchanged.
14. THE Board_Service SHALL permit at most 100 current members and 50 pending Invitations per Board. Before evaluating pending-invitation capacity, expiry SHALL be evaluated under criterion 6.1. A request that would exceed either limit SHALL return HTTP 409 BOARD_CAPACITY_REACHED and create no membership or Invitation.
15. THE Board_Service SHALL limit Invitation creation to 20 per Board_Administrator per rolling hour, no more than 3 invitations to the same normalized email address for the same Board in any rolling 24-hour period, and no more than 5 invitations to the same normalized email address across all Boards in any rolling 24-hour period. Exceeding any limit SHALL return HTTP 429 RATE_LIMITED and create no Invitation. The cross-Board recipient limit SHALL be applied to every address without regard to whether it belongs to a registered account.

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

### Requirement 10: Card Comments

**User Story:** As a Board_User, I want to comment on cards, so that I can collaborate with teammates.

#### Acceptance Criteria

1. WHEN a Board_User who has access to the Board containing a Card submits a comment of 1 to 2000 NFC-normalized Unicode code points on that Card, THE Comment_Service SHALL store the Comment with its author and creation time, and return the stored Comment to the submitter within 2 seconds.
2. IF a Board_User submits an empty comment, a comment consisting only of whitespace characters, or a comment longer than 2000 NFC-normalized Unicode code points, THEN THE Comment_Service SHALL reject the request with HTTP 400 VALIDATION_ERROR identifying the length or empty-content violation, and store no Comment.
3. WHEN a Board_User requests the Comments of a Card, THE Comment_Service SHALL return all active Comments in ascending order of creation time and stable cursor pages of at most 50; an exhausted cursor SHALL return an empty page.
4. WHEN the author of a Comment edits text of 1 to 2000 NFC-normalized Unicode code points with the current comment version, THE Comment_Service SHALL update text, mark it edited, record edit time, and preserve author and creation time. A stale version SHALL return HTTP 409 VERSION_CONFLICT and leave the Comment unchanged.
5. IF the author of a Comment submits an edit that is empty, whitespace-only, or longer than 2000 NFC-normalized Unicode code points, THEN THE Comment_Service SHALL return HTTP 400 VALIDATION_ERROR and leave the existing Comment text unchanged.
6. WHEN the author of a Comment deletes it, THE Comment_Service SHALL soft-delete it so that it is no longer returned in active comment reads and can be restored within 30 days.
7. WHEN a Board_Administrator deletes a Comment authored by another User, THE Comment_Service SHALL soft-delete it under the same retention and restore rules as criterion 6.
8. IF a Board_Member attempts to edit or delete a Comment authored by another User, THEN THE Comment_Service SHALL return HTTP 403 FORBIDDEN and leave the Comment unchanged.
9. WHEN a Board_User inserts a Mention using the mention picker, THE Comment_Service SHALL store the referenced User ID in structured comment metadata and render the current display name. Duplicate IDs in one comment SHALL produce one mention event per submission. On comment edits, only newly added Mention IDs SHALL trigger mention notifications; retaining an existing Mention SHALL NOT notify again.
10. IF a comment request includes a Mention for a User who is not a current Board_User, THEN THE Comment_Service SHALL return HTTP 400 with code INVALID_MENTION and store no comment.
11. WHEN the author edits or deletes a Comment, or a Board_Administrator deletes another User's Comment, THE Activity_Log SHALL record the action atomically with the comment change.
12. THE Comment_Service SHALL limit comment creation to 30 per User per rolling minute; exceeding the limit SHALL return HTTP 429 RATE_LIMITED and store no Comment.

### Requirement 11: Card Assignment

**User Story:** As a Board_User, I want to assign cards to teammates, so that responsibility is clear.

#### Acceptance Criteria

1. WHEN a Board_User assigns a Card to a Board_User of the same Board, THE Assignment_Service SHALL set that User as the assignee of the Card and return a confirmation to the requester within 2 seconds; concurrency behavior SHALL follow criterion 11.4.
2. IF a Board_User assigns a Card to a User who is not a Board_User of the Card's Board, THEN THE Assignment_Service SHALL return HTTP 400 VALIDATION_ERROR, leave the assignee unchanged, and create no Notification.
3. WHEN a Board_User clears the assignee of a Card, THE Assignment_Service SHALL store the Card with no assignee and return a confirmation to the requester within 2 seconds; concurrency behavior SHALL follow criterion 11.4.
4. WHEN a Board_User assigns, replaces, or clears a Card's assignee, THE Assignment_Service SHALL apply successful requests in transaction commit order (last-write-wins). Assignment and membership validation SHALL be atomic; removing a member SHALL clear their assignments in the same transaction. Concurrently committed assignment operations SHALL leave exactly one valid assignee or no assignee.
5. WHEN a Card is assigned to a User other than the acting User, THE Assignment_Service SHALL enqueue one event for the assignee in the same transaction; notification creation and delivery SHALL follow Requirement 14 and SHALL NOT fail the assignment.
6. IF the Assignment_Service fails to persist an assignment or assignee clearing, THEN THE Assignment_Service SHALL return HTTP 500 with code PERSISTENCE_ERROR, leave the Card's assignee unchanged, and enqueue no event.
7. WHEN a Board_Member assigns or reassigns a Card, THE Assignment_Service SHALL permit any current Board_User as the target, consistent with criterion 11.1. A target who is not a current Board_User SHALL be rejected under criterion 11.2.

### Requirement 12: Card Search

**User Story:** As a Board_User, I want to search cards, so that I can find tasks quickly.

#### Acceptance Criteria

1. WHEN a Board_User submits a search term of 1 to 100 Unicode code points, or an empty term with at least one filter, THE Search_Service SHALL return active Cards whose title or description contains the NFC-normalized term as a Unicode case-folded substring, restricted to Boards of which the User is a Board_User.
2. THE Search_Service SHALL use keyset pagination ordered by Board name, Board ID, Column rank, Card rank, then Card ID, with the cursor carrying the last returned sort tuple and a fingerprint of the query and filters. IF the cursor is malformed or its query or filters differ from the request, THE Search_Service SHALL return HTTP 409 SEARCH_CURSOR_STALE with no results and the client SHALL restart pagination. Concurrent Card moves or other data changes SHALL NOT make the cursor stale; skipped or repeated rows across pages are acceptable.
3. WHERE filters for assignee, Column, due date range, overdue state, or unassigned state are supplied, THE Search_Service SHALL return only Cards that match every supplied filter; date-only due-date range bounds SHALL compare the stored local calendar dates inclusively. Overdue and unassigned follow the Search_Filter definitions in the Glossary and Shared rules. Combining an assignee filter with unassigned state SHALL return HTTP 400 VALIDATION_ERROR; this is the normative rule for that combination.
4. WHEN no Card matches, THE Search_Service SHALL return an empty result and no error.
5. IF a Board_User submits an empty search term without filters, THEN THE Search_Service SHALL return HTTP 400 VALIDATION_ERROR indicating that a search term or filter is required, and return no Cards.
6. IF a Board_User submits a search term longer than 100 NFC-normalized Unicode code points, THEN THE Search_Service SHALL return HTTP 400 VALIDATION_ERROR indicating the maximum term length of 100 code points, and return no Cards.
7. IF a Board_User submits a search constrained to a Board the User cannot access, THEN THE Search_Service SHALL return HTTP 404 with code NOT_FOUND and no Cards.
8. THE Search_Service SHALL return results in pages of at most 50 Cards, each result identifying the Board, Column, and Card. Filter-only requests are valid when at least one filter is supplied; an empty term without filters is invalid.
9. WHEN a search is executed on a Board with up to 10,000 Cards, THE Search_Service SHALL return the first page within 1 second at the server-side 95th percentile under the load defined in Requirement 18.7.
10. THE Search_Service SHALL limit each User to 60 search requests per rolling minute; exceeding the limit SHALL return HTTP 429 RATE_LIMITED and no results.

### Requirement 13: My Tasks

**User Story:** As a Board_User, I want a list of cards assigned to me, so that I can track my work.

#### Acceptance Criteria

1. WHEN a User requests My Tasks, THE Search_Service SHALL return active assigned Cards across Boards of which the User is a Board_User, ordered by ascending Board name, Board ID, Column rank, Card rank, then Card ID, in stable cursor pages of at most 50 Cards, within 2 seconds at the server-side 95th percentile under Requirement 18.7's load for up to 1,000 assigned Cards. The cursor SHALL bind to this sort tuple and all filters unless the due-date sort in criterion 13.3 is selected.
2. WHEN a User requests My Tasks, THE Search_Service SHALL include for each returned Card the Board name, Column name, Card title, and due date, and SHALL indicate an empty due date for Cards without one.
3. WHEN a User requests My Tasks sorted by due date, THE Search_Service SHALL order Cards by ascending due date, list Cards without a due date after all Cards with a due date, and order Cards with equal due dates (or no due date) by ascending Card title then Card identifier; the cursor SHALL bind to that tuple and all filters.
4. WHERE an overdue status filter is supplied, THE Search_Service SHALL apply the overdue rule in Search_Filter.
5. WHERE a due-within-7-days status filter is supplied, THE Search_Service SHALL apply the due-within-7-days rule in Search_Filter.
6. WHEN a User is removed from a Board, THE Search_Service SHALL exclude Cards of that Board from My Tasks of that User on the User's next My Tasks request.
7. IF a User requests My Tasks and has no assigned Cards, or the supplied filter matches no Cards, THEN THE Search_Service SHALL return an empty list and an indication that no tasks were found.
8. IF a status filter value other than overdue or due within 7 days is supplied, THEN THE Search_Service SHALL return HTTP 400 VALIDATION_ERROR identifying the invalid filter and SHALL return no Cards.

### Requirement 14: Notifications

**User Story:** As a User, I want to receive notifications about relevant activity, so that I stay informed.

#### Acceptance Criteria

1. WHEN a Card is assigned, a User is mentioned by ID, a Comment is added to an assigned Card, an Invitation is created/accepted/declined/revoked, a User is removed, a role changes, or a Board is deleted, THE Notification_Service SHALL enqueue one event per affected recipient and event in the Transactional_Outbox. The recipient set SHALL be captured at the source mutation's commit: invitee for invitation creation/revocation when a verified matching account exists; current inviter if still an administrator, otherwise current administrators for invitation response; removed user for removal; all Board_Users immediately before board deletion for board deletion; remaining administrators for member departure; changed User for a role change; new assignee for assignment; mentioned users and assignee for comment events. For an address without a verified account, transactional email SHALL be the invitation notification; a RevoTask Notification SHALL be created when a verified account matching the Invitation first exists. The outbox SHALL contain no board names, card titles, comment text, email addresses, or display-name snapshots.
2. THE Notification_Service SHALL omit the acting User and deduplicate recipients by User ID for each triggering event.
3. WHEN a User requests Notifications, THE Notification_Service SHALL return only that User's Notifications in descending order of creation time, then descending Notification ID, using a stable cursor and pages of at most 50 Notifications; an exhausted cursor SHALL return an empty page.
4. WHEN a User requests the unread count, THE Notification_Service SHALL return an integer equal to the number of persisted unread Notifications. Notification muting is a non-goal for this release.
5. WHEN a User marks one of their own Notifications as read, THE Notification_Service SHALL set its state to read, and marking an already read Notification SHALL leave it read and complete without error.
6. WHEN a User marks all Notifications as read, THE Notification_Service SHALL set every Notification of that User to read, and the unread count of that User SHALL then be 0.
7. WHILE a User has the application open, THE Notification_Service SHALL deliver each new Notification for that User to the user interface within 5 seconds of notification creation. Board access SHALL be rechecked for live delivery and reads; removal SHALL hide board-scoped payload content and close affected live subscriptions.
8. IF a User requests, reads, or marks as read a Notification addressed to another User, THEN THE Notification_Service SHALL return HTTP 404 with code NOT_FOUND and SHALL leave the Notification unchanged.
9. IF a User requests a Notification that does not exist, THEN THE Notification_Service SHALL return the same HTTP 404 with code NOT_FOUND and SHALL leave all Notifications unchanged.
10. WHEN a Notification is older than 90 days, THE Notification_Service SHALL delete it within 24 hours of reaching that age. Successfully processed outbox records SHALL be retained for 7 days.
11. IF delivery of a new Notification to the user interface fails or the User does not have the application open, THEN THE Notification_Service SHALL retain the Notification as unread so that it is returned the next time the User requests Notifications.
12. IF notification persistence or delivery fails, THEN the originating domain mutation SHALL remain committed; THE Transactional_Outbox SHALL retry with backoff under Requirement 18.21. Notification creation and delivery failures SHALL NOT roll back the source domain mutation.

### Requirement 15: Board Activity Log

**User Story:** As a Board_User, I want to see a history of board activity, so that I understand what changed and who changed it.

#### Acceptance Criteria

1. WHEN a Board_User creates, updates, moves, assigns, or deletes a Card, THE Activity_Log SHALL record one entry containing pseudonymous actor ID, action type, target ID, and timestamp atomically with the successful operation; it SHALL NOT store names, titles, descriptions, or other user content.
2. WHEN a Board_User creates, renames, reorders, or deletes a Column, THE Activity_Log SHALL record one entry containing pseudonymous actor ID, action type, target ID, and timestamp atomically with the successful operation; it SHALL NOT store names or content.
3. WHEN a Comment is added, edited, or deleted, or a membership change or role change occurs, THE Activity_Log SHALL record pseudonymous actor and target IDs, action type, and timestamp atomically with the successful operation. Erasure handling SHALL follow Requirement 21.
4. WHEN a Board_User requests the Activity_Log, THE Activity_Log SHALL return entries in descending order of timestamp using stable cursor pages of at most 50 entries, with identical timestamps ordered by descending recording sequence; an exhausted cursor SHALL return an empty page.
5. THE Activity_Log SHALL store entries append-only, so that no User can edit or delete an entry. Identity-reference changes during erasure SHALL follow Requirement 21.
6. IF an operation fails, THEN THE Activity_Log SHALL NOT record an entry for that operation.
7. IF a User who is not a member of the Board requests the Activity_Log, THEN THE Activity_Log SHALL return HTTP 404 with code NOT_FOUND and no entries.
8. WHEN a Board_User requests the Activity_Log for a Board that has no recorded entries, THE Activity_Log SHALL return an empty list and no error.

### Requirement 16: Administrator Oversight of All Cards

**User Story:** As a Board_Administrator, I want to see and manage all cards on my board, so that I can oversee work across the team.

#### Acceptance Criteria

1. WHEN a Board_Administrator requests the oversight view of a Board the administrator administers, THE Analytics_Service SHALL return each active Card's Column, assignee or unassigned indicator, due date or empty indicator, and last update time in stable cursor pages of at most 50 Cards. The 2-second server-side 95th-percentile target applies to Boards of up to 1,000 Cards under Requirement 18.7's load.
2. WHERE filters for assignee, Column, overdue state, or unassigned state are supplied, THE Analytics_Service SHALL return only Cards that match all supplied filters; no matches SHALL return an empty page. Oversight filters SHALL use the Search_Filter definitions in the Glossary and Shared rules.
3. Assignee plus unassigned-state filter validation SHALL follow Requirement 12.3.
4. Assignment and reassignment SHALL use Requirement 11; this requirement adds no separate assignment permission or mutation path.
5. IF a Board_Administrator reassigns a Card to a User who is not a member of the Board, or reassigns a Card that does not exist, THEN THE Assignment_Service SHALL return HTTP 400 VALIDATION_ERROR for a non-member target or HTTP 404 NOT_FOUND for a missing Card, and SHALL leave the Card's assignee unchanged. A non-member assignee SHALL use the same status and code as Requirement 11.2.
6. Card deletion SHALL use Requirement 8; soft-deleted Cards SHALL disappear from oversight immediately and SHALL be excluded from active-card counts.
7. IF a Board_Member requests the oversight view, THE Analytics_Service SHALL return HTTP 403 with code FORBIDDEN and no Cards.

### Requirement 17: Board Analytics and Team Activity Monitoring

**User Story:** As a Board_Administrator, I want analytics about my board, so that I can monitor team progress and workload.

#### Acceptance Criteria

1. WHEN a Board_Administrator requests analytics for a Board, THE Analytics_Service SHALL return active Card counts for every Column, including 0 for empty Columns.
2. WHEN a Board_Administrator requests analytics for a Board, THE Analytics_Service SHALL return active unfinished assigned-card counts per current Board_User, including 0, and the number of active unfinished unassigned Cards.
3. WHEN a Board_Administrator requests analytics for a Board, THE Analytics_Service SHALL return active Overdue_Card count using Completed_At and the Board_Time_Zone, or 0 if none qualify.
4. WHEN a Board_Administrator requests analytics for date-only start and end values, THE Analytics_Service SHALL interpret the inclusive calendar days in the Board_Time_Zone and query the equivalent half-open UTC interval. It SHALL return separate Analytics_Event_Counts for Card creation, Comment creation, and entry into Done. Cards created directly in Done count as both a Card creation and a Done entry; each transition into Done counts once, including transitions caused by column migration, using the Done_Column ID captured at event time. Deletion SHALL NOT remove event counts; Card and Comment creation counts remain after soft deletion.
5. WHEN a Board_Administrator requests analytics for a date range, THE Analytics_Service SHALL return each Analytics_Event_Count per current Board_User ID and pseudonymous departed actor ID, including zero for current members without events. Events SHALL be attributed to the User who caused them; automated events without a human actor SHALL be reported in a separate system-actor bucket. Erasure handling SHALL follow Requirement 21.
6. THE Analytics_Service SHALL return counts such that active Cards per Column sum to total active Cards, and unfinished assigned-card counts plus unfinished unassigned-card count equal total active unfinished Cards.
7. IF a Board_Member requests board-wide or another User's analytics, THEN THE Analytics_Service SHALL return HTTP 403 with code FORBIDDEN and no analytics data. A Board_Member's request for only their own activity count SHALL follow criterion 17.12.
8. IF the requested date range has an end date earlier than its start date, THEN THE Analytics_Service SHALL return HTTP 400 VALIDATION_ERROR identifying the invalid range and return no analytics data.
9. WHEN a Board_Administrator requests analytics for a Board with up to 10,000 Cards, THE Analytics_Service SHALL return results within 3 seconds at the server-side 95th percentile under Requirement 18.7's load.
10. IF the requested date range is missing a start date or an end date, or contains a value that is not a valid date, THEN THE Analytics_Service SHALL return HTTP 400 VALIDATION_ERROR identifying the invalid field and return no analytics data.
11. WHEN a Board_Administrator changes the Board_Time_Zone to a valid IANA identifier, THE Board_Service SHALL apply it to due-date status and date-range comparisons and analytics calendar boundaries; existing submitted local due dates and historical Completion_Events SHALL NOT change.
12. WHEN a Board_Member requests their own activity count for a Board and date range, THE Analytics_Service SHALL return only that member's counts for Card creation, Comment creation, and Done_Column entry using the date semantics in criterion 17.4. It SHALL return zero for any event type with no matching events and no counts or identifiers for other actors. A request for another actor's counts SHALL return HTTP 403 FORBIDDEN.

### Requirement 18: Platform Reliability, Accessibility, and Scope

**User Story:** As a User, I want the application to remain secure, recoverable, and usable with different input methods, so that I can rely on it for team work.

#### Acceptance Criteria

1. THE RevoTask SHALL require HTTPS, set Secure/HttpOnly/SameSite cookies, enforce CSRF tokens on state-changing requests, set a restrictive CSP, allow only configured CORS origins, and SHALL NOT log credentials, tokens, email addresses, or user-authored content. Rate limits SHALL follow Requirements 1.11, 2.3, 2.9, 4.8, 6.15, 10.12, and 12.10. A request rejected for exceeding a rate limit SHALL return HTTP 429 with code RATE_LIMITED.
2. THE RevoTask SHALL encrypt traffic and backups, create daily backups, retain them for 30 days, and verify restoration quarterly. Availability target SHALL be [OPEN: availability]; recovery point objective SHALL be [OPEN: RPO]; recovery time objective SHALL be [OPEN: RTO].
3. THE RevoTask SHALL support the latest two stable versions of Chrome, Edge, Firefox, and Safari at release time and meet WCAG 2.2 AA for core workflows, including touch operation on supported mobile browsers [OPEN: mobile browser versions].
4. THE RevoTask SHALL provide keyboard and touch alternatives for drag-and-drop card and column movement; each move result SHALL be announced to assistive technology.
5. THE RevoTask SHALL support at most 100 Boards per User, 50 Columns per Board, 1,000 Cards per Column, and 10,000 active Cards per Board. A User's board cap SHALL count boards created or joined. Board creation or invitation acceptance at the cap SHALL return HTTP 409 with code BOARD_LIMIT_REACHED and create no Board or membership; an Invitation remains pending. Column and Card creation at their respective caps SHALL return HTTP 409 COLUMN_LIMIT_REACHED or CARD_LIMIT_REACHED and create no resource. Board member and pending-invitation capacities are defined in Requirement 6.14.
6. THE RevoTask SHALL retain soft-deleted boards, columns, cards, and comments for 30 days; after expiry, content SHALL be purged. Pseudonymous event metadata SHALL be retained for [OPEN: event retention period]. Notification records SHALL be retained for 90 days; successfully processed outbox records SHALL be retained for 7 days under Requirement 14.10.
7. Server response targets SHALL be measured at the 95th percentile under 100 concurrent active Users on a documented production-equivalent deployment, excluding network transit. Client-render targets SHALL measure from input event to rendered frame. Targets guarantee: search up to 10,000 cards per board; oversight up to 1,000; analytics up to 10,000. Larger-board targets are [OPEN: performance targets]. Cross-board search over up to 100 Boards has a first-page target of [OPEN: cross-board search latency target], measured at the 95th percentile under this criterion's load.
8. A Board SHALL have at most one Done_Column. Only a Board_Administrator may set or clear it. Changing the Done_Column SHALL atomically emit completion events and update Completed_At for affected active cards. Deleting the Done_Column SHALL clear its designation and SHALL NOT transfer completion state to a destination Column, including when its Cards are migrated.
9. Board_Administrators SHALL see per-user activity event counts; Board_Members SHALL see only their own count as provided by Requirement 17.12. The interface SHALL state that the metric is activity volume and is not a performance rating.
10. Account-erasure behavior and timing SHALL follow Requirement 21. Backup copies SHALL expire within the stated 30-day backup retention.
11. THE RevoTask SHALL emit security audit events for authentication failures, session revocation, role changes, invitation creation/revocation, access-denied responses, and legal erasure operator actions, retaining them for [OPEN: security event retention]. Audit events SHALL exclude secrets and user-authored content.
12. Mutating board requests SHALL follow the lock order and atomicity rule in Shared data and security rules, recheck membership/role immediately before commit, then commit or roll back all board state. A request racing a completed removal SHALL fail with HTTP 404 NOT_FOUND; a mutation that obtains the required locks and commits before removal SHALL be considered authorized and complete before the removal.
13. Account-erasure behavior SHALL follow Requirement 21.
14. Invitation and membership mutations SHALL enforce Requirement 6.14.
15. Invitation creation SHALL enforce Requirement 6.15.
16. Card and Column ordering SHALL be stored using Rank_Keys and exposed as zero-based Positions. A rank-key rebalance SHALL preserve the user-visible order and occur within the same transaction as the ordering mutation.
17. The operations and per-User, per-endpoint Idempotency_Key scope covered by Requirement 9.10 SHALL persist the key and canonical payload hash for 24 hours. A reused key with a different payload SHALL return HTTP 409 IDEMPOTENCY_KEY_REUSED; an expired key SHALL be treated as new only after its result record is purged.
18. A production service availability target of [OPEN: availability SLO] and incident objective of [OPEN: error-budget policy] SHALL be measured monthly and reported to operators.
19. Every error code and status used in these Requirements SHALL follow the normative Error Contract Appendix. Search-cursor failure behavior SHALL follow Requirement 12.2. CONFLICT is a category for HTTP 409 responses, not an error code.
20. Cross-board Search_Service performance SHALL use the single target and measurement rule in criterion 18.7.
21. A failed Transactional_Outbox event SHALL retry with exponential backoff for 24 hours, then enter a dead-letter queue and alert an operator; the source domain mutation SHALL remain committed.

### Requirement 19: Explicit Non-Goals

**User Story:** As a RevoTask delivery team, I want the release boundaries stated explicitly, so that implementation and acceptance remain focused on the agreed scope.

#### Acceptance Criteria

1. Labels, checklists, attachments, and email delivery of activity notifications SHALL NOT be implemented as part of this release.
2. Notification muting and transfer of Done_Column completion state during deletion SHALL NOT be implemented as part of this release. Account-erasure behavior SHALL follow Requirement 21.

### Requirement 20: Board Restoration

**User Story:** As a captured Board_Administrator, I want to restore a recently deleted Board, so that a mistaken deletion can be reversed.

#### Acceptance Criteria

1. WHEN a User listed in a deleted Board's Restore_Authority requests restoration within the 30-day Restore_Window, THE Board_Service SHALL authorize the request even though that User is not currently a Board_User, consistent with the exception in Requirement 3.2.
2. WHEN an eligible Restore_Authority requests restoration, THE Board_Service SHALL restore the Board and reinstate each captured membership and role only if that User is not erased and remains below the 100-active-Board Board_Cap. Members at the cap SHALL remain outside the restored Board and may be re-invited; Invitations revoked by deletion SHALL remain revoked.
3. IF restoration cannot reinstate at least one captured administrator, THEN THE Board_Service SHALL return HTTP 409 BOARD_RESTORE_UNAVAILABLE and leave the Board soft-deleted. If erasure removes all Restore_Authority entries, the Board SHALL remain unrestorable and its content SHALL be purged at the end of the Restore_Window.
4. IF a User who is not in the Board's captured Restore_Authority requests restoration, or the request occurs after the 30-day Restore_Window, THEN THE Board_Service SHALL return HTTP 404 NOT_FOUND and SHALL leave the Board unchanged.
5. DURING the Restore_Window, a restore request for a soft-deleted Column MAY include an optional new name. If the existing name conflicts with an active Column and no new name is supplied, or the supplied new name also conflicts, THE Column_Service SHALL return HTTP 409 RESTORE_CONFLICT and leave the Column unchanged. A supplied new name SHALL satisfy Requirement 7.1 and SHALL be applied on restore. A restored Column SHALL be placed last and SHALL NOT be the Done_Column. A restore request for a soft-deleted Card SHALL restore it to its original Column if that Column is active; if its original Column is not active, THE Card_Service SHALL return HTTP 409 RESTORE_CONFLICT and leave the Card unchanged. If that Column already contains 1,000 active Cards, THE Card_Service SHALL return HTTP 409 CARD_LIMIT_REACHED and leave the Card unchanged. A restored Card SHALL be placed at the end of its Column with a new Rank_Key and its assignee SHALL be cleared if the assignee is no longer a Board_User. If the original Column is the Done_Column at restore time, THE Card_Service SHALL set Completed_At to the restore time and write a Completion_Event atomically; otherwise Completed_At SHALL be null. A restore request for a soft-deleted Comment whose parent Card is not active SHALL return HTTP 409 RESTORE_CONFLICT and leave the Comment unchanged.
6. WHEN a User requests restoration of a soft-deleted Column, Card, or Comment during the Restore_Window, THE RevoTask SHALL authorize the request only if the User is a current Board_Administrator, except that the Card's creator MAY also restore that Card and the Comment's author MAY also restore that Comment. IF any other User requests restoration, THEN THE relevant Service SHALL return HTTP 404 NOT_FOUND, indistinguishable from a nonexistent or inaccessible resource, and leave the resource unchanged. Soft-deleted Columns, Cards, and Comments SHALL be omitted from ordinary reads and SHALL be visible for restoration only to the eligible actors in this criterion. Board restoration authorization remains governed by criteria 20.1–20.4.
7. WHEN a captured Restore_Authority member requests the list of Boards they may restore, THE Board_Service SHALL permit the request even if that User is no longer a Board_User. The response SHALL always be an array of items with the same structure; each item SHALL contain only the Board name, deletion date, and an opaque restore handle valid only for the User who received it, accepted only by the board-restore endpoint, and valid only until that Board's Restore_Window closes. The array SHALL include a Board only while its 30-day Restore_Window is open and the User remains in its Restore_Authority list; erased Users and expired Boards SHALL never appear. Any ineligible or other User SHALL receive an empty array, not an error. The restore request in criterion 20.1 and this restricted listing are the only exceptions to Requirement 3.2.

### Requirement 21: Account Erasure

**User Story:** As an account owner, I want my account erased, so that my identifying account data is removed while board content is retained without identifying authorship.

#### Acceptance Criteria

1. WHEN a User requests erasure of their own account after re-entering their password, THE RevoTask SHALL accept the request unless that User is the sole Board_Administrator of any Board; in that case it SHALL return HTTP 409 LAST_ADMINISTRATOR and make no changes. The sole-administrator check and accepted erasure SHALL be atomic across affected Boards. No Board_Administrator may request erasure of another User. Legal erasure SHALL use a separate audited operator procedure under Requirement 18.11.
2. WHEN erasure is accepted, THE RevoTask SHALL revoke all Sessions, remove the User's memberships and assignments, disable login, remove the User's profile, avatar, normalized email, and display name, and complete these changes within [OPEN: provisional 30 days; confirm against legal requirements]. The normalized email SHALL NOT be released for re-registration until erasure completion.
3. WHEN erasure is accepted, THE RevoTask SHALL revoke all pending Invitations addressed to the User's normalized email and all pending Invitations created by that User before releasing the email for re-registration. This revocation SHALL complete atomically with the erasure request.
4. WHEN erasure is accepted, THE RevoTask SHALL retain the User's Cards and Comments and their content and remove identifying profile, avatar, email, and display-name fields. Erasure MAY replace the Card creator, Comment author, and Activity_Log actor/target identity references with non-reversible Per_Board_Pseudonym IDs, consistently within a Board and differently across Boards; this replacement SHALL NOT alter event time, action type, target semantics, or non-content metadata.
5. WHEN erasure is accepted for a User included in a Board restoration membership snapshot, THE Board_Service SHALL remove that User's User ID, role, and join date from that snapshot. Requirement 20 SHALL reinstate only users remaining in the snapshot, so an erased User SHALL be excluded by absence.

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
