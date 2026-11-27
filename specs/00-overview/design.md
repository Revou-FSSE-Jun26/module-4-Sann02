# Overview design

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
