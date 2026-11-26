# Design Document: RevoTask Kanban Board

## Overview

RevoTask is a Trello-like kanban web application. This design covers registration and sessions, board-level roles, boards, invitations, columns, cards, drag-and-drop movement, comments, assignment, search, My Tasks, notifications, an activity log, administrator oversight and analytics, restoration, account erasure, and platform concerns (Requirements 1-21).

### Technology choices

The first release runs a single API instance. PostgreSQL is the source of truth for application state and LISTEN/NOTIFY fans committed board events out to connected streams. The documented scale-up path is to add Redis for cross-instance fan-out, then run multiple API instances while retaining PostgreSQL as the durable source of truth.

| Concern | Choice | Rationale |
|---|---|---|
| Language | TypeScript (frontend and backend) | One language, shared validation and types |
| Backend | Node.js 20 + Express | Common, simple REST layer |
| Database | PostgreSQL 16 | Transactions and row locking (R9.6), `ILIKE`, indexes for the performance targets (R12.9, R17.9) |
| Data access | Kysely | Parameterized queries; explicit transactions |
| Validation | Zod schemas | Shared between client and server |
| Password hashing | argon2id (`argon2` package) | Salted one-way hash (R1.6) |
| Sessions | Opaque random 256-bit token; only its SHA-256 hash is stored in `sessions` | Server-side invalidation on logout, idle expiry and password change (R2.5, R2.6, R4.5) |
| Frontend | React + Vite, TanStack Query, `@dnd-kit` | Optimistic updates for the 200 ms drop requirement (R9.12), rollback/reconciliation on failure (R9.8) |
| Realtime notifications | Server-Sent Events (SSE) with polling fallback | One-way push is enough for R14.7; unread notifications persist for later retrieval (R14.11) |
| Avatar storage | Local disk behind a `BlobStore` interface | Keeps the DB small; replaceable |
| Scheduled jobs | `node-cron` with a PostgreSQL advisory lock | Notification retention (R14.10), idle session cleanup; only one runner executes a job |
| Testing | Vitest, fast-check, Supertest, Playwright | fast-check supplies property-based testing for TypeScript |

### Key design decisions

1. **Pure domain core, thin I/O shell.** Position arithmetic, validation, role rules, filtering, sorting, mention extraction and analytics aggregation are pure functions. Services load state, call the pure functions, and persist the result in one transaction. This makes the logic property-testable without a database.
2. **One authorization gate.** Every board-scoped request passes through a single `authorizeBoardAccess(userId, boardId, requiredRole)` function. Non-members receive the same not-found response as an absent board/resource (R3.2, R5.9). Roles are read from the database on every request, so a role change applies to the next request (R3.6, R6.6).
3. **Transactional side effects.** Activity_Log and completion events are written in the same transaction as their domain mutation. Notification outbox rows also commit atomically; notification creation and delivery run asynchronously with retry and cannot fail the originating action. SSE push happens after commit and rechecks membership.
4. **Mutations serialize per board.** Every mutating board request locks its Board row first; all board changes, including card and column ordering, then run in a serial order per Board (R9.6).
5. **Positions are derived from rank keys.** Rank_Keys are stored and API responses expose zero-based positions derived from ascending rank order; rebalancing occurs atomically with a reorder.
6. **Anti-enumeration and rate limiting.** Login returns one generic error for unknown email and wrong password. Failed attempts are rate-limited in per-(normalized email, source IP) and per-IP buckets keyed by hashes, without creating a simple account-lockout denial of service (R2.2, R2.3).
7. **Explicit completion state.** Completion is defined by the `Done_Column` flag and `Completed_At`, not column position. Overdue status uses the date-only due date in the Board_Time_Zone and a null `Completed_At` (R17).
8. **Atomic invariants.** Last-administrator checks and assignee/member invariants are enforced under transaction locks; multi-User locks are acquired by ascending immutable User ID, followed by Board locks by ascending Board ID; concurrent updates use version/ETag preconditions.

### Delivery phases

- **Phase 1:** Authentication, boards, membership, columns, cards, moves, comments, assignment, search, and My Tasks.
- **Phase 2:** Notifications and realtime delivery, activity log, administrator oversight, and analytics.
- **Phase 3:** Soft deletion and restoration, account erasure, and security hardening.

## Architecture

```mermaid
flowchart LR
    subgraph Client[React SPA]
        UI[Board UI / dnd-kit]
        Q[TanStack Query cache]
        SSEc[SSE client]
    end
    subgraph API[Express API]
        MW[Auth middleware]
        R[REST routes + Zod validation]
        subgraph Svc[Service layer]
            AS[Auth_Service]
            PS[Profile_Service]
            BS[Board_Service]
            CS[Column_Service]
            KS[Card_Service]
            CM[Comment_Service]
            AG[Assignment_Service]
            SS[Search_Service]
            NS[Notification_Service]
            AL[Activity_Log]
            AN[Analytics_Service]
        end
        DOM[Pure domain core: positions, validation, roles, filters, mentions, analytics]
        REPO[Repositories]
    end
    DB[(PostgreSQL)]
    BLOB[(Blob store: avatars)]
    JOB[Scheduled jobs]

    UI --> Q --> MW --> R --> Svc
    Svc --> DOM
    Svc --> REPO --> DB
    PS --> BLOB
    DB -->|LISTEN/NOTIFY| NS
    NS -- SSE --> SSEc
    JOB --> DB
```

### Request flow

```mermaid
sequenceDiagram
    participant C as Client
    participant M as Auth middleware
    participant S as Service
    participant D as Domain (pure)
    participant DB as PostgreSQL
    C->>M: request + session cookie
    M->>DB: lookup session by token hash, check idle/absolute timeout
    M->>S: userId
    S->>DB: BEGIN at READ COMMITTED
    S->>DB: lock board row FOR UPDATE
    S->>DB: read membership and role
    S->>D: compute new state (e.g. moveCard)
    D-->>S: new positions / validation result
    S->>DB: persist + insert activity_log + transactional_outbox + ID-only board_events
    S->>DB: COMMIT
    DB-->>S: publish LISTEN/NOTIFY after commit
    S-->>C: result
    S--)C: SSE push of notifications (after commit)
```

### Card drop flow (R9.8, R9.12)

```mermaid
sequenceDiagram
    participant U as User
    participant UI as Board UI
    participant API as Card_Service
    U->>UI: drop card
    UI->>UI: optimistic move (immediately, under 200 ms)
    UI->>API: POST /cards/:id/move (10 s timeout)
    alt accepted
        API-->>UI: new positions
        UI->>UI: reconcile with server state
    else rejected
        UI->>UI: restore original column and position
        UI->>U: show returned error code
    else no response within 10 seconds (outcome unknown)
        UI->>U: show "Outcome unknown; syncing"
        UI->>UI: reconcile with authoritative state
    end
```

## Components and Interfaces

Endpoints require a valid session cookie except registration, login, email verification/resend, password-reset request/completion, and email-change confirmation routes. Errors use a common envelope `{ error: { code, message, fields? } }`; the Error Contract Appendix in `requirements.md` is normative for every code and HTTP status, including 410, 429, 500, and 503.

### Domain core (pure functions)

```ts
// Validation (R1, R4, R5, R7, R8, R10, R12)
validatePassword(pw: string): ValidationResult;        // 8-128 Unicode code points; breached-password check
validateEmail(email: string): ValidationResult;        // 3-254, one "@", domain contains "."
normalizeEmail(email: string): string;                 // trim + lowercase, used for uniqueness
validateDisplayName(name: string): ValidationResult;   // 1-50 after trim
validateBoundedText(value: string, min: number, max: number, opts?: { rejectBlank?: boolean }): ValidationResult;

// Positions (R7, R8, R9)
moveInList<T>(items: T[], from: number, to: number): T[];     // reorder inside one list
removeAt<T>(items: T[], index: number): T[];
insertAt<T>(items: T[], index: number, item: T): T[];
derivePositions<T>(items: T[]): Array<T & { position: number }>; // dense zero-based positions derived from rank order
moveCard(board: BoardState, cardId: Id, destColumnId: Id, anchor: MoveAnchor, actorId: Id, now: Date): Result<MoveResult, MoveError>;
deleteColumnWithMigration(board: BoardState, colId: Id, destColId?: Id): Result<BoardState, ColumnError>;

// Roles (R3, R6)
canPerform(role: Role | null, op: Operation): boolean;
applyRoleChange(members: Member[], target: Id, newRole: string): Result<Member[], RoleError>;  // last-admin guard
applyRemoval(members: Member[], target: Id): Result<Member[], RoleError>;

// Search and tasks (R12, R13)
searchCards(cards: CardView[], q: SearchQuery, boardLocalDateById: ReadonlyMap<Id, LocalDate>): CardView[];
sortMyTasks(tasks: TaskView[]): TaskView[];
filterMyTasks(tasks: TaskView[], status: 'overdue' | 'due7' | undefined, boardLocalDateById: ReadonlyMap<Id, LocalDate>): TaskView[];
paginate<T>(items: T[], cursor: SearchCursor | undefined, pageSize: 50): CursorPage<T>;

// Mentions (R10.9, R10.10)
extractMentionedUsers(selectedUserIds: Id[], boardUsers: BoardUser[], actorId: Id): Id[]; // validate picker IDs, deduplicate, exclude actor

// Notifications (R14.1, R14.2)
notificationRecipients(event: DomainEvent, boardState: BoardState): Id[];       // excludes actor, deduplicated

// Analytics (R16, R17)
computeAnalytics(board: BoardState, activity: ActivityEntry[], range: DateRange | undefined, now: Date): Analytics;
overdueCards(board: BoardState, boardLocalDate: LocalDate): Card[]; // due local date < current board-local date and Completed_At is null
filterOversight(cards: CardView[], f: OversightFilter, now: Date): CardView[];
```

### Auth_Service (R1, R2)

| Endpoint | Behavior |
|---|---|
| `POST /auth/register` `{displayName, email, password}` | Check queue health before lookup; validate and hash with argon2id. New addresses create an unverified account and enqueue verification atomically. Duplicate addresses perform equivalent work, create no account, send no email, and return the same 202; queue failure gives the same 503 for known and unknown addresses. |
| `POST /auth/verify`, `POST /auth/verification-resend` | Verification uses a single-use token expiring 24 hours after creation; resend throttling and generic 202/429 behavior follow Requirements 1.11 and Shared rules. |
| `POST /auth/password-reset` and completion | Requests use generic 202/429 behavior and enqueue only for eligible verified accounts. Reset tokens expire after 30 minutes; completion enforces Requirement 1.2 and invalidates all active sessions. |
| `POST /auth/login` `{email, password}` | Apply per-(normalized email, source IP) and per-IP throttles; unknown addresses and wrong passwords return INVALID_CREDENTIALS, while a correct password for an unverified account returns EMAIL_NOT_VERIFIED. Create a session only for a verified account and set a Secure, HttpOnly, SameSite cookie. |
| `POST /auth/logout` | Revoke only the presented session and clear its cookie. |
| `GET /me/sessions` | Authenticated User; read only, no row lock; return only their active sessions and activity timestamps; 401 AUTHENTICATION_REQUIRED. |
| `DELETE /me/sessions` | Authenticated User; lock the User row, then that User's Session rows ordered by ID; revoke all sessions atomically and require fresh login; 401 AUTHENTICATION_REQUIRED. |

Both session endpoints return HTTP 401 AUTHENTICATION_REQUIRED without a valid session.

The auth middleware hashes the presented cookie token, loads the session, rejects if missing, idle for 30 minutes, or older than the absolute 30-day lifetime, then updates `last_seen_at` for authenticated user actions and attaches `userId`. User actions are foreground user-initiated requests, including navigation reads and mutations; background refetches, SSE heartbeats, and unread-count polling do not extend idle expiry. `last_seen_at` is persisted at most once per minute per session. Login failures use the per-(normalized email, source IP) threshold of 5 per 15 minutes and per-IP threshold of 30 per 15 minutes; registration is limited to 10 per source IP per hour. Verification resend, reset, email-change, and other throttles follow the exact limits and generic-response rules in Requirements 1.11, 2.3, 2.9, 4.8, 6.15, 10.12, and 12.10.

### Security controls (R18.1)

State-changing cookie-authenticated requests require a synchronizer CSRF token bound to the session and sent in a request header. The session cookie is named with the `__Host-` prefix, has `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, and no `Domain` attribute. Responses use a nonce-based restrictive Content-Security-Policy, HSTS, and CORS restricted to configured origins. Token-link GET requests only render a confirmation page; a user action POSTs the token to consume it, so mail scanners cannot use a link by fetching it.

Unknown-email login executes a dummy Argon2id verification against a fixed dummy hash to match the password-verification path; unknown-email and wrong-password median response times must differ by less than 50 ms over 1,000 requests per case under the same deployment and load, as required by Requirement 2.3. Registration checks queue health before lookup; the duplicate-address path performs the equivalent account/outbox write and a decoy enqueue in a transaction that is rolled back, never delivering a message, to meet Requirement 1.4's 50 ms timing tolerance. At most 4 Argon2id hashes run concurrently; additional work is queued, and queue time counts toward the 2-second login target. The 50 ms registration timing check runs as a benchmark job with 1,000 requests per case under controlled, matched deployment and load, not as a unit test. The four-hash concurrency cap serves the login response-time requirements in Requirements 2.1 and 2.3; the `__Host-` cookie and HSTS serve Requirement 18.1; the 3-second polling fallback serves Requirement 14.7.

Avatar bytes are read only through authenticated `GET /me/avatar` or `GET /users/:id/avatar` routes. Another user's avatar route applies the shared-active-board check. Responses use `X-Content-Type-Options: nosniff` and a fixed `image/png` or `image/jpeg` content type based on the re-encoded bytes. Upload dimensions are checked from image headers before full decoding.

Invitation throttling also enforces Requirement 6.15's global cap of 5 invitations to the same normalized recipient address across all Boards per rolling 24 hours, in addition to the per-administrator and per-board/address limits. Exceeding any limit returns HTTP 429 RATE_LIMITED and creates no Invitation.

### Profile_Service (R4)

| Endpoint | Behavior |
|---|---|
| `GET /me` | Own profile: display name, email, avatar URL, registration date. |
| `PATCH /me` `{displayName?, email?, currentPassword?}` | Validate; email changes require current-password re-authentication and verification at the new address, with a 24-hour single-use token and the shared rate limits. |
| `PUT /me/avatar` (multipart) | Accept PNG/JPEG up to 2,097,152 bytes, decode and re-encode, and limit dimensions to 1024 by 1024 pixels. The previous avatar is replaced only after the new one is stored. |
| `PUT /me/password` `{current, new}` | Verify current, validate new, replace hash, delete all other sessions of the user in one transaction. |
| `GET /users/:id` | Return display name and avatar only if the viewer shares a board with the target; otherwise a "profile not available" error (same error when the user does not exist). |
| `DELETE /me` `{currentPassword}` | Authenticated account owner with password re-entry; lock the User row, then all affected Board rows in ascending Board ID order; recheck sole-administrator status after locking. Atomically apply Requirement 21; 401 AUTHENTICATION_REQUIRED, 403 INVALID_CURRENT_PASSWORD, or 409 LAST_ADMINISTRATOR. |

`DELETE /me` returns HTTP 401 AUTHENTICATION_REQUIRED without a session, HTTP 403 INVALID_CURRENT_PASSWORD for a wrong password, and HTTP 409 LAST_ADMINISTRATOR if the locked state leaves any Board without an administrator.

Email-change confirmation and destructive Confirmation_Token failures use the status/code contract in the Error Contract Appendix. The exact Confirmation_Token invalid/expired/reused status and code remain open.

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

### Account Erasure (R21)

Only the account owner may request erasure after password re-entry; self-service erasure is rejected with 409 LAST_ADMINISTRATOR while the owner is the sole administrator of any Board. The operation removes memberships and assignments, disables login, removes profile/avatar/email/display name, revokes pending Invitations addressed to the normalized email or created by the user before email release, and removes the user from restoration snapshots. Cards and Comments/content remain under per-board pseudonyms. The 30-day completion period remains provisional pending legal confirmation. Legal/operator erasure is a separate audited procedure.

Erasure first locks the target User row, then locks every affected Board row in ascending Board ID order. After acquiring all locks, it rechecks that the User is not the sole administrator of any affected Board; if any Board would have no administrator, it returns HTTP 409 LAST_ADMINISTRATOR with no changes. It then performs the erasure rewrite and membership, assignment, invitation, session, and profile changes atomically.

### Column_Service (R7)

`POST /boards/:id/columns`, `PATCH /columns/:id` (rename), `POST /columns/:id/move` (target position), `DELETE /columns/:id?destinationColumnId=`, and `POST /columns/:id/restore`. Name uniqueness is case-insensitive per board. Only administrators may reorder, delete, or restore columns. Deleting a non-empty column requires a valid destination on the same board that is not the column itself; cards are appended to the destination in original order. Deletion is soft and the Done designation is cleared when applicable. Restore locks the Board row before checking the administrator role; a conflicting name may be replaced with a valid new name, and the restored Column is placed last without Done status.

### Card_Service (R8, R9, R16.6)

`POST /columns/:id/cards`, `GET /cards/:id`, `PATCH /cards/:id` (title, description, date-only due date; absent fields unchanged; `dueDate: null` clears), `DELETE /cards/:id`, `POST /cards/:id/move` with destination column, before/after or start/end anchor, placement version, and Idempotency_Key, and `POST /cards/:id/restore`. A card creator or administrator may delete it, including after the creator leaves and rejoins by the same User ID; deletion is soft for 30 days. Content version and placement version are separate. Stale content writes return 409. Moves update placement version and last-update time without changing content version. Every successful user-requested move, including within-column reorder, is logged; rejected moves do not mutate or log. Assignment is last-write-wins in transaction commit order. A timeout leaves the client in a syncing/unknown-outcome state until authoritative fetch or live event reconciliation. Card restoration uses the Board row lock, active original Column, end position with a newly generated Rank_Key, current Board membership for the assignee (otherwise clear it), and the Requirement 20.5 Done/Completion_Event rule.

### Comment_Service (R10)

`POST /cards/:id/comments`, `GET /cards/:id/comments`, `PATCH /comments/:id`, `DELETE /comments/:id`, and `POST /comments/:id/restore`. Text is validated as 1-2000 NFC-normalized Unicode code points and not whitespace-only. Edit is author-only; delete is author or board administrator. After store/edit, `extractMentionedUsers` produces only newly added, unambiguous mention recipients. Comment creation is limited to 30 per User per rolling minute. Restore requires an active parent Card and locks its Board row before membership and role checks.

### Assignment_Service (R11, R16.4, R16.5)

`PUT /cards/:id/assignee` `{userId | null}`. Any current board member may assign any current board member; null clears assignment. Membership and assignment are checked under the board lock. The card holds at most one assignee. Oversight refers to this same mutation path and adds no separate permissions.

### Search_Service (R12, R13)

| Endpoint | Behavior |
|---|---|
| `GET /search?q=&boardId=&assignee=&columnId=&dueFrom=&dueTo=&overdue=&unassigned=&cursor=` | Authenticated User; no row locks. A board filter is authorized by current Board_User membership. Term 1-100 NFC-normalized Unicode code points, or empty with at least one filter; due-date bounds are inclusive Board-local dates, and overdue/unassigned use Requirement 12.3. Stable keyset cursor pages of at most 50. Errors: 401 AUTHENTICATION_REQUIRED, 400 VALIDATION_ERROR (including assignee plus unassigned), 404 NOT_FOUND for an inaccessible Board, 409 SEARCH_CURSOR_STALE, and 429 RATE_LIMITED. |
| `GET /me/tasks?status=&sort=dueDate&cursor=` | Cards assigned to the caller on boards they still belong to. Stable cursor pages of 50; status `overdue` or `due7`; other values give 400. |

An empty term is accepted only when at least one filter is supplied (R12.5).

Search normalizes text to NFC, applies Unicode default full case folding (not `lower()`), and escapes `!` as `!!`, `%` as `!%`, and `_` as `!_` before constructing a parameterized `LIKE ... ESCAPE '!'` predicate. Trigram indexes help terms of at least three characters; they do not accelerate shorter terms. Board-name ordering uses PostgreSQL `COLLATE "C"` for a deterministic bytewise order.

### Notification_Service (R14)

`GET /notifications?cursor=`, `GET /notifications/unread-count`, `POST /notifications/:id/read`, `POST /notifications/read-all`, and `GET /notifications/stream` (SSE). SSE uses the session cookie, a 25-second heartbeat, and event cursors retained for 24 hours. Mutations write transactional outbox rows atomically; notification creation and delivery retry with exponential backoff for 24 hours, then enter a dead-letter queue and alert an operator. Successfully processed outbox rows are retained for 7 days. Recipients follow the commit-time recipient rules in Requirement 14.1, exclude the actor, and are deduplicated by User ID per event. For an address without a verified account, transactional email is the invite notification; a RevoTask Notification is created when a verified matching account first exists. Board access is rechecked for reads and live delivery. Muting is a non-goal. Notifications older than 90 days are deleted within 24 hours.

The browser opens one multiplexed SSE stream per tab, carrying authorized events for all of that user's active Board memberships. After authenticating the session cookie, the API replays `board_events` after the supplied cursor, then listens for PostgreSQL `LISTEN/NOTIFY` fan-out and rechecks membership before sending each event. Each NOTIFY payload contains only `board_id` and `seq`; the API reads event details from `board_events`. The listener uses a dedicated PostgreSQL connection that bypasses any transaction-mode pooler. Use HTTP/2 for concurrent browser streams. Close streams on session expiry or membership removal. If SSE is unavailable, the client polls for board events every 3 seconds, preserving the 5-second delivery target.

### Activity_Log (R15)

`GET /boards/:id/activity?cursor=`. Entries are append-only and contain pseudonymous actor IDs, action and target IDs, and non-content metadata. Ordering is `created_at DESC, seq DESC`; reads are cursor-paginated. Erasure identity-reference changes follow Requirement 21 and do not alter event time, action type, target semantics, or non-content metadata.

### Analytics_Service (R16, R17)

| Endpoint | Behavior |
|---|---|
| `GET /boards/:id/oversight?assignee=&columnId=&overdue=&unassigned=` | Admin only. All cards with column, assignee or unassigned indicator, due date or empty indicator, last update. Assignee plus unassigned filter is a validation error. |
| `GET /boards/:id/analytics?from=&to=` | Admin only. Active cards per column, unfinished assignments per current user, unassigned unfinished count, overdue count, and (with a range) immutable event counts. Date-only bounds use the board's IANA time zone and inclusive calendar dates mapped to a half-open UTC interval; invalid, missing or reversed ranges give 400. |
| `GET /boards/:id/activity-counts?from=&to=` | Authenticated Board_User; actor is always derived from the session and there is no actor-ID parameter. Read-only; no row lock. Returns only the caller's counts; 401 AUTHENTICATION_REQUIRED, 404 NOT_FOUND for a non-member, 403 FORBIDDEN if a request attempts to select another actor, and 400 VALIDATION_ERROR for missing, invalid, or reversed date bounds. |

Counts are computed with SQL aggregates using `LEFT JOIN` from columns and members so zero counts appear. Historical counts use immutable pseudonymous events, including cards created in Done, transitions into/out of Done, and Done-column migrations; each transition into Done counts once with the Done column ID captured at event time. Soft deletion does not erase historical event counts. Erasure behavior follows Requirement 21. Board_Members may request only their own activity counts under Requirement 17.12; the endpoint has no actor-ID parameter.

### Frontend components

`AuthPages`, `BoardListPage`, `BoardPage` (with `ColumnView`, `CardView`, `DragLayer`), `CardDetailDrawer` (description, due date, assignee, comments), `MemberManagementPanel`, `SearchBar`, `MyTasksPage`, `NotificationBell` (SSE subscription, unread badge), `ProfilePage`, `ActivityLogPanel`, `AdminOversightPage`, `AnalyticsDashboard`. Admin-only UI is hidden for members, but the server enforces every permission.

### Accessibility (R18.3, R18.4)

The browser support matrix is the latest two stable versions of Chrome, Edge, Firefox, and Safari at release time; supported mobile browser versions remain [OPEN: mobile browser versions]. Card and column movement is available through the dnd-kit `KeyboardSensor` and through an explicit “Move to...” menu that works without dragging (WCAG 2.5.7). Touch dragging uses dnd-kit `TouchSensor` with a press delay. A shared `aria-live` region announces each result: success names the item and destination column and states “position N of M”; rejection names the returned error; after a 10-second timeout it announces “Outcome unknown; syncing” and reconciles with authoritative state, as required by Requirement 9.8.

### Operations (R18.2, R18.18)

Traffic and backups are encrypted. Backups run daily and are retained for 30 days; operators perform and record a restore drill quarterly. Operators receive an SLO report monthly. Availability, RPO, RTO, and error-budget policy remain [OPEN] as specified in Requirements 18.2 and 18.18.


## Data Models

```mermaid
erDiagram
    users ||--o{ sessions : has
    users ||--o{ board_members : joins
    boards ||--o{ board_members : has
    boards ||--o{ invitations : has
    boards ||--o{ columns : has
    columns ||--o{ cards : holds
    cards ||--o{ comments : has
    users ||--o{ cards : "assigned to"
    users ||--o{ notifications : receives
    boards ||--o{ activity_log : records
```

```sql
users(
  id uuid pk, display_name text null,               -- removed on account erasure
  email text null, email_lower text null unique,     -- released only after erasure completes
  password_hash text null, avatar_key text null,    -- login disabled and profile/avatar removed on erasure
  erased_at timestamptz null, created_at timestamptz not null)

sessions(
  id uuid pk, user_id uuid fk, token_hash bytea unique not null,
  created_at timestamptz, last_seen_at timestamptz, expires_at timestamptz)

single_use_tokens(
  id uuid pk, kind text not null check (kind in ('verification','password_reset','email_change')),
  user_id uuid not null fk, token_hash bytea not null unique,
  created_at timestamptz not null, expires_at timestamptz not null,
  used_at timestamptz null, pending_email text null)

email_queue(
  id uuid pk, token_id uuid not null fk, recipient_email text not null,
  template text not null, created_at timestamptz not null,
  attempts int not null default 0, next_attempt_at timestamptz null,
  sent_at timestamptz null, dead_lettered_at timestamptz null)
-- Kept separate from transactional_outbox: the outbox contains no email addresses.

rate_limit_events(
  id bigserial pk, hashed_key bytea not null,
  bucket_type text not null, occurred_at timestamptz not null)
-- Rolling-window counters use per-(normalized email, IP) and per-IP hashed keys.

security_audit_events(
  id uuid pk, event_type text not null, user_id uuid null, board_id uuid null,
  ip_hash bytea not null, occurred_at timestamptz not null)
-- event_type: authentication_failure, session_revocation, role_change,
-- invitation_creation, invitation_revocation, access_denied, legal_erasure_operator_action.
-- ip_hash is a keyed hash, never an IP address. No secrets or user-authored content.
-- API role: INSERT only. Retention: [OPEN: security event retention].

erasure_requests(
  id uuid pk, user_id uuid not null fk, requested_at timestamptz not null,
  completed_at timestamptz null)

boards(id uuid pk, name text not null, description text not null default '',
  time_zone text not null default 'Asia/Jakarta', version int not null default 1,
  deleted_at timestamptz null, created_at timestamptz)

board_members(
  board_id uuid fk on delete cascade, user_id uuid fk,
  role text check (role in ('member','administrator')),
  joined_at timestamptz, primary key (board_id, user_id))

invitations(
  id uuid pk, board_id uuid fk on delete cascade, normalized_email text not null,
  role text check (role in ('member','administrator')),
  status text check (status in ('pending','accepted','declined','revoked','expired')),
  created_by uuid null, created_at timestamptz not null, expires_at timestamptz not null)
-- Partial unique index: (board_id, normalized_email) WHERE status = 'pending'.
-- Acceptance compares the requester's current verified email to normalized_email.

board_delete_snapshots(
  board_id uuid pk, deleted_at timestamptz not null, restore_until timestamptz not null)
restore_memberships(
  board_id uuid fk, user_id uuid, role text, joined_at timestamptz,
  primary key (board_id, user_id))
restore_authority(
  board_id uuid fk, user_id uuid, primary key (board_id, user_id))

done_column_guard(board_id uuid unique, column_id uuid unique) -- references the explicit Done_Column if chosen

columns(
  id uuid pk, board_id uuid fk on delete cascade, name text not null,
  is_done boolean not null default false,
  deleted_at timestamptz null, name_lower text not null,
  rank_key text collate "C" not null)
-- Partial unique indexes on (board_id, name_lower) and (board_id, rank_key)
-- WHERE deleted_at IS NULL; the rank constraint matches the cards constraint.

cards(
  id uuid pk, column_id uuid fk, board_id uuid fk,           -- board_id denormalized for queries
  title text not null, description text not null default '',
  due_date date null,                  -- Board-local calendar date only
  assignee_id uuid null fk,
  rank_key text collate "C" not null, creator_id uuid null, creator_pseudonym text null, content_version int not null default 1,
  placement_version int not null default 1, completed_at timestamptz null,
  deleted_at timestamptz null, created_at timestamptz, updated_at timestamptz,
  -- Partial unique index on (column_id, rank_key) WHERE deleted_at IS NULL.
)

comments(
  id uuid pk, card_id uuid fk on delete cascade, author_id uuid null, author_pseudonym text null,
  text text not null, version int not null default 1, created_at timestamptz,
  edited_at timestamptz null, deleted_at timestamptz null)

notifications(
  id uuid pk, user_id uuid fk, outbox_event_id uuid not null fk, type text, actor_ref text,
  board_id uuid, card_id uuid null, comment_id uuid null, invitation_id uuid null,
  read boolean default false, created_at timestamptz)
-- Unique (outbox_event_id, user_id); worker claims outbox rows with
-- SELECT ... FOR UPDATE SKIP LOCKED. An account becoming verified (initial
-- verification or email-change confirmation) creates its in-app notification
-- for each pending invitation matching its current verified email, once.

completion_events(
  id uuid pk, board_id uuid fk, card_id uuid, actor_ref text,
  from_done_column_id uuid null, to_done_column_id uuid null,
  occurred_at timestamptz not null) -- immutable transition history

transactional_outbox(
  id uuid pk, event_type text, payload jsonb, created_at timestamptz not null,
  processed_at timestamptz null, attempts int not null default 0,
  next_attempt_at timestamptz null, dead_lettered_at timestamptz null)
-- ID-only recipient references; no email addresses, including in payload.

board_events(
  seq bigserial pk, board_id uuid not null, event_type text not null,
  entity_ids jsonb not null, created_at timestamptz not null)
-- ID-only payload for SSE replay; retain 24 hours, then clean up.
-- Replay index: (board_id, seq).

idempotency_results(
  user_id uuid, endpoint text, key text, payload_hash bytea,
  result_status int null, resource_id uuid null,
  created_at timestamptz not null, expires_at timestamptz not null,
  primary key (user_id, endpoint, key)) -- status/resource ID only; retain 24 hours

activity_log(
  seq bigserial pk, board_id uuid, actor_id uuid null, actor_pseudonym text null,
  target_type text, target_id uuid null, target_pseudonym text null,
  action text, metadata jsonb, created_at timestamptz)

erasure_identity_inventory(
  location text pk, identity_columns text not null,
  rewrite_rule text not null, lookup_index_plan text not null)
```

The erasure inventory specifies D3 for every listed location: each identity reference in a Board is replaced with a fresh random per-Board UUID, without preserving a mapping after the rewrite finishes. The rewrite uses indexed identity lookups; per-location indexes are included in the inventory. The API database role has no UPDATE or DELETE privileges on `activity_log`. Erasure rewrites and retention purges execute only through named `SECURITY DEFINER` functions owned by a restricted database role.

Rank keys use fractional indexing: generate a base-62 key strictly between neighboring keys, ordered under PostgreSQL `COLLATE "C"`; if no key is available, rebalance keys in visible order within the same transaction. A rebalance does not change `placement_version` or `updated_at`. The active-row partial unique constraints are identical in behavior for cards and columns.

Restoration rules: a restored column request may include a new name. If the existing name clashes and no new name is supplied, or the new name also clashes, it returns HTTP 409 RESTORE_CONFLICT; a valid supplied name is applied. A restored column is placed last and is not the Done_Column. A restored card requires its original parent column to remain active or returns HTTP 409 RESTORE_CONFLICT; if the active parent column has 1,000 active cards, restore returns HTTP 409 CARD_LIMIT_REACHED. The card is placed at the end with a new Rank_Key, and its assignee is cleared if the assignee is no longer a Board_User. A restored comment requires its parent card to remain active or returns HTTP 409 RESTORE_CONFLICT. If a restored card's original column is the Done_Column at restore time, `completed_at` is set to the restore time and a Completion_Event is written atomically; otherwise `completed_at` is null.

Indexes: `board_members(user_id)`, `notifications(user_id, created_at DESC)`, partial `notifications(user_id) WHERE read = false`, `invitations(normalized_email, status)`, `sessions(user_id)`, `comments(card_id, created_at)`, `completion_events(board_id, occurred_at)`, plus the active-row partial indexes on cards and columns. Erasure lookup indexes are recorded per identity-bearing location in `erasure_identity_inventory`.

Each board SHALL have a partial unique index on `columns(board_id) WHERE is_done = true`. Board, column, card, and comment records include soft-delete timestamps. Activity, outbox, and Notification records retain pseudonymous actor/target IDs and non-content metadata only; they do not retain names, titles, comments, email addresses, or display-name snapshots. Pseudonymous event retention follows Requirement 18.6. Processed outbox records are retained for 7 days; failed events retry for 24 hours before dead-lettering. Board time zone is stored as an IANA identifier. A date-only due date is stored as a SQL `date`, preserved when the Board_Time_Zone changes, and compared as a local date; it becomes overdue at 00:00 on the following local calendar day. Done transitions write immutable completion events atomically and update `completed_at`; leaving Done clears `completed_at`.

Restoration uses the deletion-time member snapshot (User ID, role, join date) and captured administrator authority. Requirement 20 governs the 30-day restore window, per-member Board_Cap check, and failure when no captured administrator can be reinstated. Account erasure is owner-requested after password re-entry, rejects a sole administrator, revokes sessions/memberships/assignments/invitations, and applies Requirement 21's per-board pseudonymization and retention rules. Erased users are removed from restoration snapshots and are never reinstated.

Indexes: `cards(board_id)`, `cards(assignee_id)`, `cards(board_id, due_date)`, partial active-row indexes on cards and columns, trigram GIN indexes (`pg_trgm`) on searchable text, `notifications(user_id, created_at DESC)`, partial `notifications(user_id) WHERE read = false`, and `activity_log(board_id, created_at DESC, seq DESC)`. Erasure lookup indexes are specified in the inventory below.

Read repositories use `active_boards`, `active_columns`, `active_cards`, and `active_comments` views, which filter out soft-deleted rows and inactive parents. Ordinary API query paths read content through these views; restore and purge functions use the base tables. Mutation paths independently require active resources. This makes the deleted-row predicate part of the shared read boundary rather than an optional per-query filter.

| Identity-bearing location | Rewrite under D3 | Erasure lookup index plan |
|---|---|---|
| `activity_log.actor_id`, `target_id`, and user references in `metadata` | Replace each referenced user with a fresh random UUID for that board; no mapping remains after rewrite | Partial indexes on non-null actor and target IDs; GIN index on `metadata` user-reference keys |
| `completion_events.actor_ref` | Replace the actor reference with that board's fresh random UUID | Index `(board_id, actor_ref)` |
| `notifications.actor_ref` | Replace with the per-board pseudonym; preserve recipient ownership needed for delivery/read state | Index `(board_id, actor_ref)` |
| `transactional_outbox` payload recipient lists | Replace recipient IDs with per-board pseudonyms before the event is processed or retained | GIN index on ID-only payload recipient list |
| `idempotency_results` status and resource ID | No user content is stored; preserve only status and resource ID, with no actor identity or content | Primary key `(user_id, endpoint, key)`; bounded 24-hour retention |
| `restore_memberships.user_id`, `restore_authority.user_id` | Delete rows for the erased user | Index `(user_id, board_id)` on each snapshot table |
| `cards.creator_id` | Set null and store the board-scoped pseudonym in `creator_pseudonym` | Partial index on non-null `creator_id` |
| `comments.author_id` | Set null and store the board-scoped pseudonym in `author_pseudonym` | Partial index on non-null `author_id` |
| Avatar blob referenced by `users.avatar_key` | Delete the blob and clear the user reference | Index `users(id)`; blob key is addressed directly |
| `users.email`, `email_lower`, `display_name`, and `avatar_key` | Clear identifying profile fields at erasure completion; release the normalized email only then | Primary key `users(id)` and unique active `email_lower` |
| `sessions.user_id`, `board_members.user_id`, `invitations.created_by`, and `invitations.normalized_email` | Revoke/delete sessions and memberships; revoke invitations by email and clear/rewrite creator references | Index each user reference; `invitations(normalized_email, status)` for address revocation |
| `single_use_tokens.user_id`, `pending_email`, and `email_queue.recipient_email` | Invalidate tokens and delete queue rows at erasure; pending address is not retained | Index `single_use_tokens(user_id)` and `email_queue(token_id)` |
| `notifications.user_id` and `transactional_outbox` recipient IDs | Delete or anonymize notification ownership as required; rewrite event recipient IDs by board | Index `notifications(user_id, created_at)`; GIN index on ID-only outbox recipient list |
| `erasure_requests.user_id` | Retain request association only as required to complete/audit erasure, then clear or pseudonymize | Index `(user_id, requested_at)` |
| `security_audit_events.user_id` | Apply D3: replace with a fresh per-Board pseudonym when `board_id` is present; otherwise clear to null at erasure. Preserve event type, timestamp, Board reference, and keyed `ip_hash`; never store or reconstruct the address | Index `(board_id, user_id)` for non-null user references |

The API database role has no `UPDATE` or `DELETE` privilege on `activity_log`; erasure and retention changes use only the named `SECURITY DEFINER` functions `rewrite_erased_user_references(user_id)`, `purge_expired_soft_deleted_content(cutoff)`, and `purge_expired_activity_events(cutoff)`, owned by a restricted database role. The inventory is exhaustive for user identity references; `idempotency_results` stores no content and its result is limited to status and resource ID.

Rank keys provide stable ordering; API positions are derived by rank. A rebalance occurs atomically with the ordering mutation. Completion is an explicit `is_done` flag on a column, unique per board; it is independent of column order.

### Core TypeScript types

```ts
type Role = 'member' | 'administrator';
type LocalDate = string; // YYYY-MM-DD calendar date; no time-zone offset is stored
type MoveAnchor = { kind: 'start' | 'end' } | { kind: 'before' | 'after'; cardId: Id };
interface MoveResult { board: BoardState; completionEvents: CompletionEvent[] }
interface CompletionEvent { boardId: Id; cardId: Id; columnId: Id; actorId: Id | null; occurredAt: Date }
interface Member { userId: Id; role: Role; joinedAt: Date }
interface Card { id: Id; columnId: Id; rankKey: string; title: string; description: string; dueDate: LocalDate | null;
                 assigneeId: Id | null; creatorId: Id | null; creatorPseudonym: string | null;
                 contentVersion: number; placementVersion: number; completedAt: Date | null;
                 deletedAt: Date | null; createdAt: Date; updatedAt: Date }
interface Column { id: Id; name: string; rankKey: string; isDone: boolean; deletedAt: Date | null; cards: Card[] }
interface Comment { id: Id; cardId: Id; authorId: Id | null; authorPseudonym: string | null;
                   text: string; version: number; deletedAt: Date | null; createdAt: Date; updatedAt: Date }
interface BoardState { id: Id; timeZone: string; deletedAt: Date | null; columns: Column[]; members: Member[] }
type CardView = Card & { position: number };
type ColumnView = Column & { position: number };
type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The domain core (`validate*`, `moveInList`/`removeAt`/`insertAt`/`derivePositions`, `moveCard`, `deleteColumnWithMigration`, `canPerform`/`applyRoleChange`/`applyRemoval`, `searchCards`/`sortMyTasks`/`filterMyTasks`/`paginate`, `extractMentionedUsers`, `notificationRecipients`, `computeAnalytics`/`overdueCards`/`filterOversight`) is pure and is the target of the properties below. Service-level properties use an in-memory model of the relevant tables (model-based testing) so that transactional invariants can be checked without a live database.

### Property 1: Password validation matches the defined rule
For any string, `validatePassword` accepts it if and only if its length is between 8 and 128 Unicode code points and it does not appear in the breached-password blocklist.
**Validates: Requirements 1.2**

### Property 2: Email validation and normalization are deterministic
For any string, `validateEmail` accepts it if and only if it is 3 to 254 characters long and matches the one-"@"/non-empty-local-part/domain-with-a-dot shape; for any accepted email, `normalizeEmail` is idempotent (`normalizeEmail(normalizeEmail(e)) === normalizeEmail(e)`) and always lowercase and trimmed.
**Validates: Requirements 1.3**

### Property 3: Display name and bounded-text validation match the defined rule
For any string and any (min, max, rejectBlank) configuration, `validateBoundedText`/`validateDisplayName` accepts the trimmed string if and only if its code-point length after trimming is within [min, max] and, when `rejectBlank` is set, it contains at least one non-whitespace character.
**Validates: Requirements 1.7, 4.2, 7.1, 7.2, 7.3, 7.4, 8.1, 8.2, 8.3, 8.4, 10.1, 10.2, 10.4, 10.5**

### Property 4: Registration reports exactly the invalid fields and never echoes the password
For any registration payload with any subset of {displayName, email, password} invalid, the returned error identifies exactly that subset of fields and never contains the submitted password value.
**Validates: Requirements 1.5, 1.8**

### Property 5: Duplicate email registration leaves state unchanged
For any existing account and duplicate registration attempt with its normalized email, the response is the same HTTP 202 as for a new address when the queue is healthy, no additional account or email is created, the existing account is unchanged, and the median response-time difference is under 50 ms over 1,000 requests per case under the same deployment/load conditions; if the queue is unavailable, both paths return the same HTTP 503.
**Validates: Requirements 1.4**

### Property 6: Login failure is indistinguishable and leaves no session
For any unregistered email, or any registered email paired with a non-matching password, login is rejected with the same error object (deep-equal) and no session is created.
**Validates: Requirements 2.2**

### Property 7: Login rate limiting always recovers and resets on success
For any sequence of failed login attempts against one account/IP bucket, the bucket never remains blocked indefinitely (a block always has an expiry in the future bounded by the configured window); for any sequence ending in a successful login, the account and IP failure counters are 0 immediately after.
**Validates: Requirements 2.3, 2.4**

### Property 8: Logout invalidates exactly one session
For any user with N active sessions, invalidating one session leaves exactly N-1 active sessions, all of which are the sessions other than the one logged out.
**Validates: Requirements 2.5**

### Property 9: Session validity is a pure function of time
For any session with a given `createdAt` and `lastSeenAt`, and any `now`, the session is valid if and only if `now - lastSeenAt < 30 minutes` and `now - createdAt < 30 days`. SSE heartbeats do not update `lastSeenAt`, so heartbeats alone never extend validity.
**Validates: Requirements 2.6**

### Property 10: Password-reset tokens are single-use and time-boxed
For any reset token, it authorizes a password change if and only if it has not already been consumed and it is being used within 30 minutes of issuance; using it once invalidates it for all subsequent attempts.
**Validates: Requirements 2.9**

### Property 11: Invalid session tokens never mutate state
For any request to a non-exempt route carrying a missing, malformed, invalid, expired, or logged-out token, the request is rejected with an authentication error and the modeled data store is byte-for-byte unchanged before and after the attempt.
**Validates: Requirements 2.7**

### Property 12: Valid tokens resolve to their owning user
For any created session, resolving the session's token immediately returns the user id that created it.
**Validates: Requirements 2.8**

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

### Property 19: Avatar acceptance matches the format/size/dimension rule
For any generated image descriptor (format, byte size, width, height), the avatar validator accepts it if and only if format is PNG or JPEG, byte size ≤ 2,097,152, width ≤ 1024, and height ≤ 1024; for any rejected descriptor, the returned error identifies at least one violated property and the previously stored avatar is unchanged.
**Validates: Requirements 4.3, 4.4**

### Property 20: Password change requires the correct current password and a valid new password
For any user, current password, and new password: the change succeeds if and only if the supplied current password matches the stored hash and the new password satisfies Property 1; on success all other sessions of that user are invalidated and the requesting session remains active; on failure the stored hash and all sessions are unchanged.
**Validates: Requirements 4.5, 4.6, 4.7**

### Property 21: Email change only takes effect after verification
For any pending email-change request, the user's stored email equals the pre-change value at every point before the verification event is applied, and equals the new value immediately after verification; the change is accepted only for a syntactically valid, ≤254-character, unused address.
**Validates: Requirements 4.8, 4.9**

### Property 22: Cross-board profile visibility is exactly share-based
For any two users, requesting one profile from the other returns exactly `{displayName, avatar}` (never `email` or `registrationDate`) if and only if they share at least one board; otherwise the request is denied with an error indistinguishable between "no shared board" and "profile does not exist."
**Validates: Requirements 4.10, 4.11**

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

### Property 39: Comment storage, listing, editing, and deletion follow authorship rules
For any board member with access and any comment text, storage succeeds if and only if the NFC-normalized text is 1-2000 Unicode code points and not whitespace-only; listing a card's comments always returns them sorted ascending by creation time (empty when none exist). For any comment, editing with valid text succeeds only for its author, marks it edited, records the edit time, and preserves the original author and creation time; editing with invalid text is rejected and the comment text is unchanged. Deletion succeeds for the author or for a board administrator and makes the comment absent from subsequent listings; any other member's edit or delete attempt is rejected with an authorization error and the comment is unchanged.
**Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8**

### Property 40: Mentions resolve only selected current board user IDs
For any comment submission containing mention-picker User IDs, only unique IDs for current members of the board are resolved; stale or non-member IDs return INVALID_MENTION and create no notification for that ID. The actor is excluded and duplicate IDs produce one recipient.
**Validates: Requirements 10.9, 10.10**

### Property 41: Successful mutations log exactly one entry; failed ones log none
For any modeled operation on a card, column, comment, or membership that succeeds, exactly one activity-log entry is created with the pseudonymous actor ID, action type, target ID, and timestamp, committed atomically with the operation; for any such operation that fails validation or authorization, zero activity-log entries are created.
**Validates: Requirements 10.11, 15.1, 15.2, 15.3, 15.6**

### Property 42: Assignment targets must be current board members and replacement is total
For any card and any user who is a current member of the card's board, assigning the card to that user succeeds and the card ends up with exactly that one assignee, replacing any previous assignee. For any user who is not a current member of the card's board, assignment is rejected, the card's assignee is unchanged, and no notification is created. Clearing an assignee always results in `assigneeId === null`. For any member removal, every card previously assigned to that member has its assignee set to null in the same transaction as the removal.
**Validates: Requirements 11.1, 11.2, 11.3, 11.4, 6.7, 6.10, 11.7, 16.4, 16.5**

### Property 43: Assignment notifies the new assignee exactly once, never the actor
For any assignment where the resulting assignee differs from the acting user, exactly one notification is created identifying the card and the acting user; for any assignment where the assignee equals the acting user, zero notifications are created.
**Validates: Requirements 11.5**

### Property 44: Search results are exactly the matching, authorized cards in the defined order
For any set of cards across boards and any query (term and/or filters), `searchCards` returns exactly the cards that belong to a board the caller is a member of, contain the normalized case-folded term as a substring in title or description when supplied, and satisfy every supplied filter. Results order by board name, board ID, column rank, card rank, then card ID. The cursor is bound to the filter and sort tuple; concatenating pages over a stable data set yields the ordered set with no duplicates or gaps.
**Validates: Requirements 12.1, 12.2, 12.3, 12.4**

### Property 45: Search input validation matches the term-length and filter-presence rule
For any search request, it is accepted if and only if the term is empty with at least one filter supplied, or the term is 1-100 characters; a term longer than 100 characters is always rejected regardless of filters.
**Validates: Requirements 12.5, 12.6**

### Property 46: All result pages across search, My Tasks, oversight, notifications, and activity log are bounded and self-identifying
For any result set paginated by `paginate`, every returned page has length ≤ 50, and every item in a search, oversight, or My Tasks page carries its identifying board/column/card references.
**Validates: Requirements 12.8, 13.2, 16.1**

### Property 47: My Tasks returns exactly the caller's current assignments, correctly sorted and filtered
For any set of Boards, memberships, and active Cards, My Tasks for a User returns exactly the Cards assigned to that User on Boards where the User is currently a member, excluding a Board's Cards as soon as the User is removed. Sorting by due date places Cards without a due date last, orders due dates ascending, and breaks ties (including the no-due-date group) by ascending title then ID. For each Board, `overdue` returns unfinished Cards whose date-only due date is earlier than the current local calendar date in that Board_Time_Zone, becoming overdue at local midnight at the start of the following calendar day. `due7` returns unfinished Cards whose due date is from the current local calendar date through the local date seven calendar days later, inclusive.
**Validates: Requirements 13.1, 13.3, 13.4, 13.5, 13.6**

### Property 48: Invalid My Tasks status filters are rejected
For any status filter value other than `overdue` or `due7`, the request is rejected with a validation error and returns no cards.
**Validates: Requirements 13.8**

### Property 49: Notification recipients are deduplicated and exclude the actor
For any domain event and board state, `notificationRecipients` returns a set (no duplicates) of user ids, each of which is a qualifying recipient for at least one reason, and never includes the id of the user who performed the triggering action — even when multiple reasons (e.g., mentioned and assigned) would otherwise apply to the same user.
**Validates: Requirements 14.1, 14.2**

### Property 50: Notification listing and unread count are consistent with stored state
For any user's notification set, listing returns them in stable descending creation-time order in cursor pages of at most 50, with an empty page after exhaustion; the unread-count function returns exactly the count of entries with `read === false`, as a non-negative integer.
**Validates: Requirements 14.3, 14.4**

### Property 51: Marking read is idempotent and marking-all zeroes the unread count
For any notification, marking it read sets `read = true`, and marking an already-read notification again leaves it `read = true` with no error (`markRead` is idempotent: `markRead(markRead(x)) === markRead(x)`). For any user's notification set, marking all as read results in every entry having `read = true` and an unread count of 0.
**Validates: Requirements 14.5, 14.6**

### Property 52: Notification access is owner-only
For any notification and any user who is not its addressee, reading it, listing it, or marking it read is rejected with an authorization error and the notification is unchanged; for any nonexistent notification id, the request is rejected with a not-found error.
**Validates: Requirements 14.8, 14.9**

### Property 53: Retention sweeps remove exactly the aged records
For any set of notifications and a given `now`, the 90-day retention sweep removes exactly the notifications older than 90 days and leaves all others untouched. Soft-deleted content is purged after 30 days; pseudonymous event metadata is purged only after the configured Requirement 18.6 retention period has elapsed. Successfully processed outbox records are retained for 7 days.
**Validates: Requirements 14.10, 18.6**

### Property 54: Notification push outcome never affects persisted read-state
For any notification, whether live delivery succeeds, fails, or is never attempted (no open connection), the stored notification is created the same way and remains unread until explicitly marked read.
**Validates: Requirements 14.11**

### Property 55: Activity log reads are strictly ordered and scoped to members
For any board's activity log, requesting it returns entries sorted descending by timestamp with ties broken by descending recording sequence, in pages of at most 50; for any user who is not a member of the board, the request is rejected with a not-found error and no entries are returned.
**Validates: Requirements 15.4**

### Property 56: Oversight and analytics filtering match the conjunction rule, and conflicting filters are rejected
For any board and any combination of oversight filters (assignee, column, overdue, unassigned), the result contains exactly the cards satisfying every supplied filter; supplying both an assignee filter and the unassigned filter together is always rejected with a validation error regardless of their values.
**Validates: Requirements 16.2, 16.3**

### Property 57: Per-column and per-user analytics counts are exhaustive and cross-check
For any Board state, `computeAnalytics` returns active-Card counts for every Column, including zero, whose sum equals the total active Cards. It also returns unfinished assigned-Card counts for every current Board_User, including zero, and the unfinished unassigned count; the sum of those assigned and unassigned counts equals the total active unfinished Cards.
**Validates: Requirements 17.1, 17.2, 17.6**

### Property 58: Overdue count matches the pure overdue predicate
For any Board state and its current local calendar date, the analytics overdue count equals the number of active Cards for which `overdueCards` returns true: the date-only due date is earlier than that local date (overdue beginning at 00:00 local time the following day) and Completed_At is null. The count is zero when no Cards qualify.
**Validates: Requirements 17.3**

### Property 59: Date-range analytics counts match the half-open interval exactly
For any set of timestamped events (card creations, Done_Column entries, comments, activity-log entries) and any valid `[start, end)` range, the count returned equals exactly the number of events whose timestamp falls in that half-open interval; a card that enters the Done_Column N times within the range contributes N to the moved-into-Done_Column count. Per-user activity counts within the range include 0 for current members with no entries and include departed actors by pseudonymous ID.
**Validates: Requirements 17.4, 17.5**

### Property 60: Invalid or reversed analytics date ranges are rejected
For any requested range whose end date precedes its start date, or where the start or end is missing or not a valid date, the request is rejected with a validation error identifying the invalid field (or the invalid range), and no analytics data is returned.
**Validates: Requirements 17.8, 17.10**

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

### Property 66: Board restore skips members at the Board_Cap
For any Board restore, captured members already at the Board_Cap are not reinstated; if no captured administrator can be reinstated, restoration fails with BOARD_RESTORE_UNAVAILABLE and leaves the Board deleted.
**Validates: Requirements 20.2, 20.3**

### Property 67: Erased users are never reinstated
For any Board restoration, a user whose account has been erased is absent from restoration membership and authority snapshots and is never reinstated.
**Validates: Requirements 20.2, 21.5**

### Property 68: Concurrent duplicate idempotency requests apply once
For any covered mutation, two in-flight requests with the same User, endpoint, Idempotency_Key, and canonical payload commit at most one mutation and return the same stored result.
**Validates: Requirements 9.10, 18.17**

### Property 69: Reusing an idempotency key with another payload is rejected
For any covered mutation, reusing an Idempotency_Key with a different canonical payload returns HTTP 409 IDEMPOTENCY_KEY_REUSED and does not apply the second mutation.
**Validates: Requirement 18.17**

### Property 70: Erasure preserves board-scoped pseudonymization and administrator invariants
For any User erasure request, a sole-Board_Administrator request returns HTTP 409 LAST_ADMINISTRATOR and leaves all state unchanged. An accepted erasure atomically revokes sessions, memberships, assignments, and invitations; removes identifying profile/avatar data; and rewrites retained identity references to fresh per-Board pseudonyms without a retained mapping or changes to event semantics. The normalized email is not reusable until erasure completes.
**Validates: Requirements 21.1–21.5**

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

## Error Handling

### Error envelope and status codes

Every error response uses `{ error: { code, message, fields? } }`. The normative code-to-status mapping and complete use list are in the Error Contract Appendix of `requirements.md`; this design does not add codes. `CONFLICT` is only a category for HTTP 409 responses, not an error code. The contract includes 410 for the invitee's own expired Invitation and 503 for unavailable message enqueue. An invitation to a current Board_User returns generic 202 without creating an Invitation; only a duplicate pending Invitation returns 409 INVITATION_PENDING.

### Service-layer rules

1. **Validate before touching storage.** Every mutating endpoint runs Zod schema validation, then domain validation (`validate*` functions), before opening a transaction. Invalid input never reaches the database, which guarantees the "leave X unchanged" clauses throughout the requirements (R1.5, R5.8, R7.2, R8.4, R10.2) by construction rather than by rollback.
2. **One transaction per request.** Each mutating request runs inside a single database transaction that performs the authorization check (`authorizeBoardAccess`), the state read, the pure-function computation, the write, the activity-log insert, and the notification insert. Any thrown error (including an application-level rejection such as the last-administrator guard) rolls back the entire transaction, satisfying the atomicity requirements (R3.5, R6.7, R9.9, R11.4, R15.6).
3. **Not-found masking.** `authorizeBoardAccess` is the single gate that decides between "not a member" and "resource doesn't exist" and always returns the same 404 shape for both, so no route handler can accidentally leak board existence (R3.2).
4. **Optimistic concurrency.** Card content updates and placement changes carry separate version preconditions. A stale precondition returns HTTP 409 VERSION_CONFLICT; handlers never fall back to blind overwrite (R8.10, R9).
5. **Idempotency keys.** The idempotency claim and mutation share one transaction. Before mutation work, the transaction inserts a claim keyed by `(user_id, endpoint, key)` and stores a canonical payload hash that includes the resource ID (generated before the transaction when necessary). The unique key serializes concurrent identical requests: a contender waits for the first transaction, then returns its committed result or proceeds if that transaction rolled back. Only after mutation succeeds are result status and resource ID filled in; a crash or rollback removes both claim and mutation. No user content is stored. Same-payload retries return the prior result, and a different payload returns HTTP 409 IDEMPOTENCY_KEY_REUSED (Requirements 9.10 and 18.17).
6. **Timeouts and client reconciliation.** A timed-out move displays an unknown/syncing outcome and reconciles through authoritative fetch or live event; the client does not assume rollback while the server outcome is unknown (R9.8, R9.11).
7. **Partial-write prevention at limits.** Board, Column, Card, membership, and pending-Invitation caps are checked under the required User/Board locks in the same transaction as the insert, so concurrent requests cannot exceed the caps in Requirements 6.14 and 18.5.
8. **Breached-password and format checks fail closed.** If the breached-password list is unavailable, registration and password changes are rejected rather than silently skipping the check.
9. **Avatar decode failures.** Any image that fails to decode (corrupt file, mismatched claimed vs. actual type) is treated as a format violation (400), never as a 500; the previous avatar is untouched until the new one is fully decoded, re-encoded, and stored.
10. **Mention IDs are validated.** Mention-picker IDs are validated against current board membership; invalid or stale IDs fail with INVALID_MENTION and do not create notifications for non-members (R10.9-10).
11. **Notification push failures are non-fatal.** SSE push happens after commit; if the push fails or no connection is open, the already-committed, unread row is simply returned on the next poll/request (R14.11).
12. **Unhandled exceptions.** Any error not classified above is logged with a request id (never with credentials or tokens, per R18.1) and returned without internal detail using the applicable code/status from the Error Contract Appendix; implementation must not invent an unlisted code.

## Testing Strategy

### Dual approach

Unit and integration tests cover specific examples, UI behavior, and infrastructure wiring. Property-based tests cover the pure domain core and model-based service invariants listed above, each run with randomized inputs to get coverage no fixed example set would reach.

### Property-based testing

- **Library:** [`fast-check`](https://github.com/dubzzz/fast-check) for TypeScript/JavaScript, run through Vitest (`fc.assert(fc.property(...))`).
- **Iterations:** every property test runs a minimum of 100 iterations (`{ numRuns: 100 }`, raised for cheap pure functions such as positions and validation).
- **Tagging:** every property test file includes a comment immediately above the test referencing the design property it implements, in the form:
  `// Feature: revotask-kanban-board, Property {number}: {property text}`
- **Model-based tests:** properties over pure state transitions and transactional invariants (last-administrator guard, membership/assignment atomicity, session lifecycle) use an in-memory model plus pure domain functions and `fast-check`'s `fc.commands`. These model tests complement, and do not replace, the real-PostgreSQL concurrency tests below.
- **Generators:** custom arbitraries are built once and reused — `arbEmail`, `arbDisplayName`, `arbBoundedText(min, max)`, `arbBoardState` (columns with cards), `arbMembershipSet`, `arbDueDate`, `arbImageDescriptor` — so that edge cases (empty strings, boundary lengths, Unicode, duplicate names, zero-member boards) are consistently exercised across all listed properties.
- **Scope:** pure property tests exercise pure functions and in-memory models directly, keeping them fast enough for CI on every commit. Concurrency and database privilege guarantees are tested separately against PostgreSQL.

### Unit tests

Unit tests cover concrete examples and edge cases that complement, rather than duplicate, the properties:
- Specific HTTP status/error-code mapping for each category in the Error Handling table.
- Argon2id hash verification (R1.6) — an implementation-detail check, not a property.
- Exact SSE event payload shape and the `GET /notifications/stream` wire format.
- Avatar decode/re-encode producing a valid PNG/JPEG byte stream for one representative image of each accepted format.
- Specific wording of each error message referenced by acceptance criteria (e.g., "no registered User has that email address," R6.5).
- Keyboard-accessible move controls (R18.4) dispatching the same `moveCard`/column-move calls as drag-and-drop, with an announced result string for assistive technology.

### Integration tests

Integration tests exercise the real Express routes against a real (test) PostgreSQL database with Supertest, for behavior that depends on actual persistence, timing, or infrastructure rather than pure logic:
- End-to-end request/response for each endpoint, including the full auth → authorize → transaction → commit → SSE-push path.
- Performance targets (R1.1, R2.1, R4.1, R4.3, R6.1, R9.11, R12.9, R13.1, R16.1, R17.9) measured against a seeded dataset at the stated scale (10,000 cards, 1,000 assigned cards, 100 concurrent users where feasible in CI, otherwise a documented staging benchmark per R18.7).
- Append-only enforcement on `activity_log` (R15.5): attempt an `UPDATE`/`DELETE` with the API's database role and assert it is rejected by PostgreSQL privileges, not application code.
- Cascading board deletion against real foreign keys and the tombstone retention job (R5.5, R14.10, R18.6).
- Rate limiting against the real throttling store under concurrent requests (R2.3).
- Parallel-request tests against real PostgreSQL for the last-administrator guard (R3.5, R6.6, R6.8), Board_Cap and resource caps (R6.14, R18.5), unique card/column rank ordering (R9.6), same-key idempotency and payload mismatch (R9.10, R18.17), Board restore versus Board_Cap (R20.2–R20.3), and account erasure versus restore (R20.2, R21.5). Assert committed database state and response outcomes after both requests finish.
- Registration timing benchmark for R1.4: run 1,000 duplicate-address and new-address requests per case under matched deployment and load; compare medians and require an absolute difference below 50 ms. Keep this in a benchmark job, not the per-commit test suite.
- Backup/restore verification and HTTPS/TLS configuration (R18.1, R18.2) as scheduled smoke jobs, not part of the per-commit suite.

### Acceptance-criterion test matrix

Each test uses the stated assertion. Fake clocks drive every rolling-window limit in Requirements 1.11, 2.3, 2.9, 4.8, 6.15, 10.12, and 12.10; explicit auth-limit assertions for criteria not otherwise listed are included below.

| Criterion | Test type | Exact assertion |
|---|---|---|
| 2.3 | Integration with fake clock | The sixth failed attempt in a 15-minute email/IP window or the 31st from one IP returns 429; throttled attempts do not extend the window, and successful login resets counters. |
| 2.9 | Integration with fake clock | Password-reset limits (1/account/60 seconds, 5/account/hour, 20/IP/hour) return 429 without enqueue; otherwise known and unknown requests receive the same response. |
| 4.8 | Integration with fake clock | Email-change limits (1/account/60 seconds, 5/account/hour, 20/IP/hour) return 429 and enqueue no additional message. |
| 1.9 | Integration with fake clock | A verification link expires 24 hours after token creation; expired or reused token changes no account state. |
| 1.10 | Integration | An unverified account cannot invite, accept an invitation, or receive password-reset delivery; responses do not disclose registration status. |
| 1.11 | Unit/integration with fake clock | Registration is capped at 10 per source IP per rolling hour; verification resend is capped at 1 per normalized account per 60 seconds and 5 per rolling hour; throttled attempts create no account/message and preserve generic responses. |
| 2.10 | Integration | Session listing returns only the caller’s active sessions; revoke-all atomically invalidates all of them and requires fresh login. |
| 6.2 | Integration | At Board_Cap or Board_Capacity, acceptance returns the specified 409 and leaves the invitation pending with no membership added. |
| 6.3 | Integration | Declining a pending invitation changes only its status to declined and leaves membership unchanged. |
| 6.9 | Integration | Revoking a pending invitation sets status to revoked and leaves membership unchanged. |
| 6.11 | Integration | The member list contains all members with role/join date and only unexpired invitations with current pending status. |
| 6.13 | Unit/integration with fake clock | Own expired invitation returns 410 INVITATION_EXPIRED; any other non-pending status returns 409 INVITATION_NOT_PENDING; neither changes membership. |
| 6.15 | Integration with fake clock | Rolling limits of 20/admin/hour, 3/address/Board/24 hours, and 5/address/all Boards/24 hours return 429 and create no invitation. |
| 7.11 | Integration | Changing/clearing Done_Column atomically updates affected Completed_At values and emits one completion event per affected active card; member attempt is forbidden and has no effect. |
| 10.12 | Integration with fake clock | The 31st comment by one user in a rolling minute returns 429 and creates no comment. |
| 12.10 | Integration with fake clock | The 61st search by one user in a rolling minute returns 429 and no results. |
| 13.7 | Integration | Empty My Tasks result returns an empty list and an indication that no tasks were found. |
| 14.12 | Fault injection | Force notification persistence/delivery failure; source mutation remains committed and the outbox retries without rolling it back. |
| 15.8 | Integration | A member requesting an empty Activity_Log receives an empty list without error. |
| 17.11 | Integration | Changing Board_Time_Zone changes due-date status/date comparisons and analytics calendar boundaries but preserves stored due dates and historical completion events. |
| 17.12 | Integration | A member receives only their own event counts, zero for absent event types, no other actor identifiers; selecting another actor returns 403. |
| 18.9 | UI/e2e | Analytics UI identifies the metric as activity volume and states it is not a performance rating; member view exposes only own activity count. |
| 18.12 | Parallel-request integration against real PostgreSQL | Race a board mutation against member removal: the mutation either commits before removal, or returns 404 after removal; no mutation commits after the completed removal. |
| 18.20 | Integration/benchmark | Cross-board search uses the single target and measurement rule in 18.7; no conflicting second target is applied. |
| 18.21 | Fault injection with fake clock | Fail the notification worker; source mutation stays committed, retries continue for 24 hours, then the event enters dead letter and alerts an operator. |
| 11.6 | Fault injection | Force assignment persistence to fail; response is 500 PERSISTENCE_ERROR, assignee is unchanged, and no notification/outbox event is enqueued. |

### End-to-end tests

Playwright covers the handful of flows that only make sense as full browser interactions: drag-and-drop card movement with the 200 ms optimistic-update and rejection/unknown-outcome reconciliation behavior (R9.8, R9.12), keyboard-only board navigation for WCAG 2.2 AA (R18.3, R18.4), and the SSE-driven live notification badge update (R14.7).

### Non-testable requirements

A small set of acceptance criteria describe infrastructure, operations, or subjective UX quality rather than input-dependent logic, and are intentionally out of scope for both property and example-based tests: HTTPS enforcement and log hygiene (R18.1), encryption/backup/restore cadence (R18.2), browser-version support matrix (R18.3), and the general WCAG "readability"-style language where not already covered by a concrete, automatable check. These are addressed by configuration, infrastructure-as-code review, and periodic manual/automated audits instead.

## Requirement conflicts

No due-date-instant conflicts were found. Due dates are date-only values interpreted as Board-local calendar dates; UTC intervals apply to timestamped analytics events.
