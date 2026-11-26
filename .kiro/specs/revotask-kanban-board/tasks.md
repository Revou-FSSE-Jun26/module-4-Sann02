# Implementation Plan: RevoTask Kanban Board

## Overview

Implementation in TypeScript: Node.js 20 + Express + PostgreSQL 16 backend, React + Vite + TanStack Query + @dnd-kit frontend, Vitest + fast-check + Supertest tests. The plan builds the pure domain core first (property-testable without a database), then the backend foundation and services on top of it, then the frontend, and wires everything together at the end. Each service writes its state change, Activity_Log entry and Notifications in one transaction.

## Tasks

- [ ] 1. Set up project structure and shared foundations
  - [ ] 1.1 Scaffold the monorepo and tooling
    - Create `server/`, `web/`, and `shared/` packages with TypeScript, ESLint, Vitest, fast-check, Supertest, Zod
    - Configure `vitest` with a default `numRuns` of 100 for fast-check
    - _Requirements: 18.1_

  - [ ] 1.2 Create PostgreSQL migrations for Phase 1 tables only
    - Tables: `users`, `sessions`, `single_use_tokens`, `email_queue`, `rate_limit_events`, `boards`, `board_members`, `invitations`, `columns` (with `is_done`), `cards`, `comments`, `completion_events`, `transactional_outbox`, `idempotency_results`, `activity_log`, and `security_audit_events`
    - Add Phase 1 indexes only: active-row uniqueness for column names and rank keys, the Done_Column partial unique index, card rank keys and active-row indexes, board/member and user lookup indexes, session/token/email-queue/rate-limit lookups, comment ordering, activity-log ordering and pseudonymization lookups, audit-event lookup indexes, trigram GIN indexes for searchable text, and the idempotency primary key; defer indexes that depend on later-phase tables
    - Phase 1 tables have no foreign keys to later-phase tables. The declared Phase 1 foreign keys target Phase 1 tables: sessions/tokens to `users`, `email_queue` to `single_use_tokens`, `board_members` to `boards` and `users`, `invitations` to `boards`, `columns` to `boards`, `cards` to `columns`, `boards`, and `users` (assignee), `comments` to `cards`, and `completion_events` to `boards`. The design does not declare FKs for `invitations.created_by`, `completion_events.card_id`, `transactional_outbox`, or `security_audit_events`. If implementation identifies a FK from a Phase 1 table to a Phase 2 or Phase 3 table, defer that constraint to the migration that creates the referenced table. `cards.creator_id`, `comments.author_id`, and `activity_log.actor_id`/`target_id` intentionally have no user foreign key so identity references can be pseudonymized; `activity_log.board_id` also has no foreign key so retained events are independent of Board deletion.
    - Restrict the API database role to INSERT/SELECT on `activity_log`
    - The API database role may INSERT only into `security_audit_events`; apply D3 to its `user_id` identity reference.
    - _Requirements: 3.1, 5.5, 7.5, 8.10, 9.10, 15.5, 12.9, 18.8, 18.11, 21.4_

  - [ ] 1.3 Define shared types, `Result`, error codes, and test arbitraries
    - `Role`, `Member`, `Card`, `Column`, `BoardState`, `Result<T,E>`, error envelope and code enum
    - fast-check arbitraries: `arbEmail`, `arbDisplayName`, `arbBoundedText`, `arbBoardState`, `arbMembershipSet`, `arbDueDate`, `arbImageDescriptor`
    - _Requirements: 1.5, 3.1_

- [ ] 2. Implement domain validation
  - [ ] 2.1 Implement validation functions
    - `validatePassword`, `validateEmail`, `normalizeEmail`, `validateDisplayName`, `validateBoundedText` (code-point counting, trimming, `rejectBlank`), date-only due-date parsing, avatar descriptor validation
    - _Requirements: 1.2, 1.3, 1.7, 4.2, 4.3, 4.4, 7.1, 8.1, 8.5, 10.1_

  - [ ]* 2.2 Write property test for password validation
    - **Property 1: Password validation matches the defined rule**
    - **Validates: Requirements 1.2**

  - [ ]* 2.3 Write property test for email validation and normalization
    - **Property 2: Email validation and normalization are deterministic**
    - **Validates: Requirements 1.3**

  - [ ]* 2.4 Write property test for bounded-text validation
    - **Property 3: Display name and bounded-text validation match the defined rule**
    - **Validates: Requirements 1.7, 4.2, 7.1, 7.2, 7.3, 7.4, 8.1, 8.2, 8.3, 8.4, 10.1, 10.2, 10.4, 10.5**

- [ ] 3. Implement position and column/card movement domain logic
  - [ ] 3.1 Implement position helpers and move functions
    - `moveInList`, `removeAt`, `insertAt`, `derivePositions`, anchor-based `moveCard`, `deleteColumnWithMigration` (including Done_Column transfer)
    - _Requirements: 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 9.1, 9.2, 9.3, 9.4, 9.5_

  - [ ]* 3.2 Write property test for column create/rename/move rules
    - **Property 28: Column creation, rename, and move obey uniqueness and rank rules**
    - **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6**

  - [ ]* 3.3 Write property test for column deletion
    - **Property 29: Column deletion requires emptiness or a valid migration destination**
    - **Validates: Requirements 7.7, 7.8, 7.9, 7.10**

  - [ ]* 3.4 Write property test for card moves
    - **Property 35: Card moves preserve rank ordering and totals**
    - **Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5**

- [ ] 4. Implement role and authorization domain logic
  - [ ] 4.1 Implement role functions
    - `canPerform`, `applyRoleChange`, `applyRemoval` with last-administrator guard
    - _Requirements: 3.1, 3.3, 3.4, 3.5, 3.6, 3.7, 6.6, 6.8_

  - [ ]* 4.2 Write property test for single role per user
    - **Property 13: Every board user has exactly one role, always**
    - **Validates: Requirements 3.1**

  - [ ]* 4.3 Write property test for member-restricted operations
    - **Property 15: Member-restricted operations are rejected for members and allowed for administrators**
    - **Validates: Requirements 3.3, 3.4, 6.12, 8.9, 16.7, 17.7**

  - [ ]* 4.4 Write model-based property test for the last-administrator invariant
    - **Property 16: The last-administrator invariant always holds**
    - **Validates: Requirements 3.5, 6.6, 6.8**

  - [ ]* 4.5 Write property test for role changes
    - **Property 17: Role changes are total and immediate**
    - **Validates: Requirements 3.6**

  - [ ]* 4.6 Write property test for invalid role assignment
    - **Property 18: Invalid role assignment is rejected**
    - **Validates: Requirements 3.7**

- [ ] 5. Implement search, tasks, mentions, notification recipients, and analytics domain logic
  - [ ] 5.1 Implement search and My Tasks functions
    - `searchCards` (escaped substring match, filters, ordering), `sortMyTasks`, `filterMyTasks`, `paginate` (stable cursor, page size 50)
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.8, 13.2, 13.3, 13.4, 13.5, 13.8_

  - [ ]* 5.2 Write property test for search results
    - **Property 44: Search results are exactly the matching, authorized cards in the defined order**
    - **Validates: Requirements 12.1, 12.2, 12.3, 12.4**

  - [ ]* 5.3 Write property test for search input validation
    - **Property 45: Search input validation matches the term-length and filter-presence rule**
    - **Validates: Requirements 12.5, 12.6**

  - [ ]* 5.4 Write property test for page bounds
    - **Property 46: All result pages are bounded and self-identifying**
    - **Validates: Requirements 12.8, 13.2, 16.1**

  - [ ]* 5.5 Write property test for My Tasks
    - **Property 47: My Tasks returns exactly the caller's current assignments, correctly sorted and filtered**
    - **Validates: Requirements 13.1, 13.3, 13.4, 13.5, 13.6**

  - [ ]* 5.6 Write property test for My Tasks status filters
    - **Property 48: Invalid My Tasks status filters are rejected**
    - **Validates: Requirements 13.8**

  - [ ] 5.7 Implement mention extraction and notification recipient functions
    - `extractMentionedUsers` (case-insensitive, boundary-aware, ambiguity-safe, deduplicated, excludes actor, newly added only), `notificationRecipients`
    - _Requirements: 10.9, 10.10, 14.1, 14.2_

  - [ ]* 5.8 Write property test for mention extraction
    - **Property 40: Mention extraction matches exactly the unambiguous whole-word, case-insensitive display-name matches**
    - **Validates: Requirements 10.9, 10.10**

  - [ ]* 5.9 Write property test for notification recipients
    - **Property 49: Notification recipients are deduplicated and exclude the actor**
    - **Validates: Requirements 14.1, 14.2**

  - [ ] 5.10 Implement analytics and oversight functions
    - `computeAnalytics`, `overdueCards` (unfinished cards with due date before the Board-local date), `filterOversight` with conflicting-filter validation, date-range validation, half-open UTC interval counting
    - _Requirements: 16.2, 16.3, 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 17.8, 17.10_

  - [ ]* 5.11 Write property test for oversight filtering
    - **Property 56: Oversight and analytics filtering match the conjunction rule, and conflicting filters are rejected**
    - **Validates: Requirements 16.2, 16.3**

  - [ ]* 5.12 Write property test for exhaustive analytics counts
    - **Property 57: Per-column and per-user analytics counts are exhaustive and cross-check**
    - Unfinished assigned plus unfinished unassigned equals active unfinished total.
    - **Validates: Requirements 17.1, 17.2, 17.6**

  - [ ]* 5.13 Write property test for overdue count
    - **Property 58: Overdue count matches the pure overdue predicate**
    - **Validates: Requirements 17.3**

  - [ ]* 5.14 Write property test for date-range analytics
    - **Property 59: Date-range analytics counts match the half-open interval exactly**
    - **Validates: Requirements 17.4, 17.5**

  - [ ]* 5.15 Write property test for invalid date ranges
    - **Property 60: Invalid or reversed analytics date ranges are rejected**
    - **Validates: Requirements 17.8, 17.10**

- [ ] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.
  - Run parallel-request PostgreSQL concurrency checks and the 50 ms timing benchmark in their designated jobs, not as in-memory model tests.

- [ ] 7. Build the backend foundation
  - [ ] 7.1 Create the Express app skeleton
    - App factory, Zod request validation, common error envelope and status mapping (400/401/403/404/409/423/429/500), request-id logging that never logs credentials or tokens, DB pool and `withTransaction` helper, repository base, rate-limit middleware
    - _Requirements: 18.1_

  - [ ] 7.2 Implement `authorizeBoardAccess` and limit guards
    - Single gate returning identical 404 for non-members and nonexistent resources; role read from DB on each request; board-row locking; locked count checks for 100 boards/user, 50 columns/board, 1000 cards/column
    - _Requirements: 3.2, 3.3, 3.6, 5.9, 8.8, 18.5_

  - [ ]* 7.3 Write property test for non-member indistinguishability
    - **Property 14: Non-member access is indistinguishable from a nonexistent board**
    - **Validates: Requirements 3.2, 5.9, 8.8, 12.7, 15.7**

  - [ ] 7.4 Implement transactional Activity_Log and Notification writers
    - Helpers that insert activity entries (with actor/target snapshots) and notifications inside the caller's transaction; post-commit hook for SSE push
    - _Requirements: 14.1, 14.2, 15.1, 15.2, 15.3, 15.6_

  - [ ]* 7.5 Write model-based property test for activity logging
    - **Property 41: Successful mutations log exactly one entry; failed ones log none**
    - **Validates: Requirements 10.11, 15.1, 15.2, 15.3, 15.6**

- [ ] 8. Implement Auth_Service
  - [ ] 8.1 Implement registration, login, logout, sessions, and auth middleware
    - argon2id hashing, breached-password check that fails closed, uniqueness on normalized email, generic login error with dummy-hash timing equalization, account/IP rate limiting with expiring blocks, opaque tokens stored as SHA-256 hashes, 30-minute idle and 30-day absolute expiry, per-session logout
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8_

  - [ ] 8.2 Implement password reset tokens
    - Single-use tokens expiring within 30 minutes; password change via current password or valid token
    - _Requirements: 2.9_

  - [ ]* 8.3 Write property test for registration errors
    - **Property 4: Registration reports exactly the invalid fields and never echoes the password**
    - **Validates: Requirements 1.5, 1.8**

  - [ ]* 8.4 Write property test for duplicate email registration
    - **Property 5: Duplicate email registration leaves state unchanged**
    - **Validates: Requirements 1.4**

  - [ ]* 8.5 Write property test for login failure indistinguishability
    - **Property 6: Login failure is indistinguishable and leaves no session**
    - **Validates: Requirements 2.2**

  - [ ]* 8.6 Write property test for login rate limiting
    - **Property 7: Login rate limiting always recovers and resets on success**
    - **Validates: Requirements 2.3, 2.4**

  - [ ]* 8.7 Write property test for logout
    - **Property 8: Logout invalidates exactly one session**
    - **Validates: Requirements 2.5**

  - [ ]* 8.8 Write property test for session validity
    - **Property 9: Session validity is a pure function of time**
    - **Validates: Requirements 2.6**

  - [ ]* 8.9 Write property test for reset tokens
    - **Property 10: Password-reset tokens are single-use and time-boxed**
    - **Validates: Requirements 2.9**

  - [ ]* 8.10 Write property test for invalid tokens
    - **Property 11: Invalid session tokens never mutate state**
    - **Validates: Requirements 2.7**

  - [ ]* 8.11 Write property test for token resolution
    - **Property 12: Valid tokens resolve to their owning user**
    - **Validates: Requirements 2.8**

  - [ ] 8.12 Implement Phase 1 verification and password-reset email queue sender
    - Send verification and password-reset messages from `email_queue`; provide a development mailer that prints the generated link to local developer output only, never production/application logs. Retry delivery only until the token expires.
    - _Requirements: 1.1, 1.9, 2.9, 18.1_

- [ ] 9. Implement Profile_Service
  - [ ] 9.1 Implement profile endpoints
    - `GET /me`, `PATCH /me`, `PUT /me/avatar` (decode and re-encode to PNG/JPEG via `BlobStore`, replace old avatar only after success), `PUT /me/password` (invalidate other sessions in one transaction), email change with verification link, `GET /users/:id` with shared-board visibility and indistinguishable denial
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11_

  - [ ]* 9.2 Write property test for avatar validation
    - **Property 19: Avatar acceptance matches the format/size/dimension rule**
    - **Validates: Requirements 4.3, 4.4**

  - [ ]* 9.3 Write property test for password change
    - **Property 20: Password change requires the correct current password and a valid new password**
    - **Validates: Requirements 4.5, 4.6, 4.7**

  - [ ]* 9.4 Write property test for email change
    - **Property 21: Email change only takes effect after verification**
    - **Validates: Requirements 4.8, 4.9**

  - [ ]* 9.5 Write property test for profile visibility
    - **Property 22: Cross-board profile visibility is exactly share-based**
    - **Validates: Requirements 4.10, 4.11**

- [ ] 10. Implement Board_Service
  - [ ] 10.1 Implement board endpoints
    - Create (creator becomes administrator), list, get (columns and cards ordered), update, delete with confirmation and cascade; activity-log tombstones with snapshots only
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9_

  - [ ] 10.2 Implement invitations and membership management
    - Create/accept/decline/revoke invitations, member list, role change, removal and leave (atomic last-admin guard, unassign cards, close live subscriptions), transactional outbox writes and log entries; invitation email delivery is Phase 2
    - _Requirements: 3.5, 3.6, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12, 6.13_

  - [ ]* 10.3 Write property test for board creation
    - **Property 23: Board creation and validation match the name-length rule**
    - **Validates: Requirements 5.1, 5.2**

  - [ ]* 10.4 Write property test for board listing
    - **Property 24: Board listing returns exactly the caller's boards**
    - **Validates: Requirements 5.3**

  - [ ]* 10.5 Write property test for board update
    - **Property 25: Board update applies submitted fields and validates bounds**
    - **Validates: Requirements 5.4, 5.8**

  - [ ]* 10.6 Write property test for board deletion cascade
    - **Property 26: Board deletion cascades fully and tombstones never leak content**
    - **Validates: Requirements 5.5**

  - [ ]* 10.7 Write property test for board read ordering
    - **Property 27: Board reads return columns and cards in ascending position order**
    - **Validates: Requirements 5.6**

- [ ] 11. Implement Column_Service
  - [ ] 11.1 Implement column endpoints and Done_Column management
    - Create, rename, move, delete with destination, administrator-only set/clear Done_Column, activity log entries
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 15.2, 18.8_

  - [ ]* 11.2 Write property test for resource limits
    - **Property 61: Per-resource limits are enforced exactly at the boundary with no partial writes**
    - **Validates: Requirements 18.5**

  - [ ]* 11.3 Write property test for Done_Column
    - **Property 62: At most one Done_Column per board, administrator-only**
    - **Validates: Requirements 18.8**

- [ ] 12. Implement Card_Service
  - [ ] 12.1 Implement card create, read, update, delete with ETag versioning
    - Partial update, `dueDate: null` clearing, creator-or-admin deletion with renumbering, 409 on stale version, activity log entries
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 15.1, 16.6_

  - [ ] 12.2 Implement the card move endpoint
    - Board-row lock for serialization, idempotency key storage (24 h), same-position no-op without log entry, move log with source and destination
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.9, 9.10, 9.11_

  - [ ]* 12.3 Write property test for card creation and update
    - **Property 30: Card creation and partial update preserve untouched fields**
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.4**

  - [ ]* 12.4 Write property test for due dates
    - **Property 31: Due-date clearing and date-only parsing are exact**
    - **Validates: Requirements 8.5**

  - [ ]* 12.5 Write property test for card deletion
    - **Property 32: Card soft deletion preserves rank order and respects authorization**
    - **Validates: Requirements 8.6, 8.9, 16.6**

## Delivery phases

- **Phase 1:** Authentication, boards, membership, columns, cards, moves, comments, assignment, search, and My Tasks.
- **Phase 2:** Notifications, activity log, analytics, restoration, erasure, and remaining operational requirements.
- **Phase 3:** Frontend integration, accessibility, end-to-end flows, and release hardening.

## First thin slice

Build and verify registration, login, board creation, card creation, and card movement first. This exercises the selected stack, transaction and locking path, and error contract before expanding service coverage.

  - [ ]* 12.6 Write property test for card reads
    - **Property 33: Card reads return comments oldest-to-newest**
    - **Validates: Requirements 8.7**

  - [ ]* 12.7 Write property test for version preconditions
    - **Property 34: Concurrent card updates enforce the version precondition**
    - **Validates: Requirements 8.10**

  - [ ]* 12.8 Write model-based property test for concurrent moves
    - **Property 36: Concurrent moves in one column serialize to a valid contiguous outcome**
    - **Validates: Requirements 9.6**

  - [ ]* 12.9 Write property test for move logging and idempotency
    - **Property 38: Move logging is exact and move idempotency keys prevent double application**
    - **Validates: Requirements 9.9, 9.10**

- [ ] 13. Implement Comment_Service, Assignment_Service, and Activity_Log endpoint
  - [ ] 13.1 Implement comment endpoints
    - Create, list, edit (author only), delete (author or admin), mention notifications for newly added unambiguous mentions, assignee notification, activity entries
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 10.11, 14.1_

  - [ ] 13.2 Implement assignment endpoint
    - `PUT /cards/:id/assignee` with locked membership check, replacement, clearing, administrator reassignment, notification to assignee other than actor
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 16.4, 16.5_

  - [ ]* 13.3 Write property test for comments
    - **Property 39: Comment storage, listing, editing, and deletion follow authorship rules**
    - **Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8**

  - [ ]* 13.4 Write property test for assignment
    - **Property 42: Assignment targets must be current board members and replacement is total**
    - **Validates: Requirements 11.1, 11.2, 11.3, 11.4, 6.7, 6.10, 11.7, 16.4, 16.5**

  - [ ]* 13.5 Write property test for assignment notifications
    - **Property 43: Assignment notifies the new assignee exactly once, never the actor**
    - **Validates: Requirements 11.5**

  - [ ] 13.6 Implement the activity log endpoint
    - `GET /boards/:id/activity` ordered by `created_at DESC, seq DESC`, pages of 50, not-found for non-members
    - _Requirements: 15.4, 15.5, 15.7, 15.8_

  - [ ]* 13.7 Write property test for activity log reads
    - **Property 55: Activity log reads are strictly ordered and scoped to members**
    - **Validates: Requirements 15.4**

- [ ] 14. Implement Search_Service endpoints
  - [ ] 14.1 Implement `GET /search` and `GET /me/tasks`
    - Escaped `ILIKE`, filters, stable cursor pagination, My Tasks status filters, restricted to the caller's boards
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9, 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8_

- [ ] 15. Implement Notification_Service
  - [ ] 15.1 Implement Phase 2 outbox worker, notification delivery, SSE, and invitation email
    - Process Phase 1 transactional outbox rows with retries/dead-lettering; add notification list (pages of 50), unread count, mark read, mark all read, owner-only access, SSE with membership recheck, push after commit, non-fatal push failure, and transactional invitation email delivery
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7, 14.8, 14.9, 14.11_

  - [ ] 15.2 Implement scheduled retention jobs
    - Delete notifications older than 90 days, tombstone log entries older than 1 year, expired sessions
    - _Requirements: 14.10, 18.6_

  - [ ]* 15.3 Write property test for notification listing and unread count
    - **Property 50: Notification listing and unread count are consistent with stored state**
    - **Validates: Requirements 14.3, 14.4**

  - [ ]* 15.4 Write property test for mark-read
    - **Property 51: Marking read is idempotent and marking-all zeroes the unread count**
    - **Validates: Requirements 14.5, 14.6**

  - [ ]* 15.5 Write property test for notification ownership
    - **Property 52: Notification access is owner-only**
    - **Validates: Requirements 14.8, 14.9**

  - [ ]* 15.6 Write property test for retention sweeps
    - **Property 53: Retention sweeps remove exactly the aged records**
    - **Validates: Requirements 14.10, 18.6**

  - [ ]* 15.7 Write property test for push independence
    - **Property 54: Notification push outcome never affects persisted read-state**
    - **Validates: Requirements 14.11**

- [ ] 16. Implement Analytics_Service and wire the backend
  - [ ] 16.1 Implement oversight and analytics endpoints
    - `GET /boards/:id/oversight` and `GET /boards/:id/analytics` (admin only, `LEFT JOIN` zero counts, Done_Column moves from activity log, UTC half-open ranges)
    - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 17.7, 17.8, 17.9, 17.10, 18.9_

  - [ ] 16.2 Wire all routers, middleware, and jobs into the app
    - Mount every service router behind auth middleware, apply rate limits to auth, invitations, search, comments, start scheduled jobs and SSE
    - _Requirements: 2.7, 18.1_

  - [ ]* 16.3 Write integration tests for the API
    - Supertest against a test PostgreSQL: end-to-end flows, append-only `activity_log` enforcement, cascade deletion, lockout under concurrency, error-status mapping
    - Use parallel HTTP requests against real PostgreSQL to check last-administrator protection, Board_Cap, rank uniqueness, idempotency, restore-versus-cap, and erasure-versus-restore invariants.
    - Attempt `UPDATE` and `DELETE` on `activity_log` using the API database role; verify PostgreSQL denies both through privileges.
    - Add a benchmark job for Requirement 1.4's 50 ms median timing tolerance (1,000 requests per case under matched conditions).
    - Include the acceptance-criterion test matrix in the Design Document: one assertion each for 1.9, 1.10, 1.11, 2.10, 6.2, 6.3, 6.9, 6.11, 6.13, 15.8, 17.11, 17.12, 18.9, and 18.20; rolling-window limits use fake clocks.
    - Add fault-injection cases for 11.6, 14.12, and 18.21; use parallel requests against real PostgreSQL for the 18.12 removal-versus-mutation race.
    - _Requirements: 2.3, 5.5, 15.5, 18.1, 11.6, 14.12, 18.12, 18.20, 18.21_

  - [ ] 16.4 Implement security audit event writes and erasure handling
    - Write the R18.11 event types to `security_audit_events`; store only keyed `ip_hash`, never the address, secrets, or user-authored content; API role is INSERT-only; D3 rewrite `user_id` on erasure; preserve [OPEN: security event retention].
    - _Requirements: 18.11, 21.4_

  - [ ]* 16.5 Implement the acceptance-criterion test matrix
    - Add the exact assertions and test types from the Design Document's matrix, including fake-clock coverage for all rolling-window limits and the required PostgreSQL concurrency and fault-injection cases.
    - _Requirements: 1.9, 1.10, 1.11, 2.3, 2.9, 2.10, 4.8, 6.2, 6.3, 6.9, 6.11, 6.13, 6.15, 7.11, 10.12, 12.10, 13.7, 14.12, 15.8, 17.11, 17.12, 18.9, 18.12, 18.20, 18.21, 11.6_

- [ ] 17. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 18. Implement the React frontend
  - [ ] 18.1 Set up the frontend shell
    - Vite app, router, typed API client with session token handling and error envelope, TanStack Query provider, login and registration pages, route guards
    - _Requirements: 1.1, 2.1, 2.7_

  - [ ] 18.2 Implement board list and board page with drag-and-drop
    - `BoardListPage`, `BoardPage`, `ColumnView`, `CardView`, `@dnd-kit` drag layer; optimistic move reducer applied within 200 ms, 10 s timeout, rollback with error message, idempotency key per move, reconcile with server state; 5-second refresh/SSE for live moves
    - _Requirements: 5.3, 5.6, 7.1, 9.7, 9.8, 9.10, 9.11_

  - [ ]* 18.3 Write property test for client move rollback
    - **Property 37: A rejected or timed-out move leaves the client state as if it never happened**
    - **Validates: Requirements 9.8**

  - [ ] 18.4 Implement the card detail drawer
    - Title, description, due date, assignee picker, comments list and form, ETag handling and conflict message, plain-text rendering with HTML escaped
    - _Requirements: 8.3, 8.7, 8.10, 10.1, 10.3, 11.1_

  - [ ] 18.5 Implement member management panel
    - Member list, invitations, role changes, removal, leave, Done_Column selector; admin-only controls hidden for members
    - _Requirements: 6.1, 6.6, 6.7, 6.10, 6.11, 18.8_

  - [ ] 18.6 Implement search bar and My Tasks page
    - Filters, cursor pagination, overdue and due-in-7-days filters, empty-state message
    - _Requirements: 12.1, 12.3, 13.1, 13.3, 13.7_

  - [ ] 18.7 Implement the notification bell
    - SSE subscription with polling fallback, unread badge, list, mark read, mark all read
    - _Requirements: 14.3, 14.4, 14.5, 14.6, 14.7, 14.11_

  - [ ] 18.8 Implement the profile page
    - View, edit display name, avatar upload, password change, email change
    - _Requirements: 4.1, 4.2, 4.3, 4.5, 4.8_

  - [ ] 18.9 Implement activity log, oversight, and analytics views
    - `ActivityLogPanel`, `AdminOversightPage` (filters, reassign, delete), `AnalyticsDashboard` (date range), note that per-user activity counts are visible to administrators
    - _Requirements: 15.4, 16.1, 16.2, 16.4, 16.6, 17.1, 17.4, 18.9_

  - [ ] 18.10 Implement keyboard and non-drag card/column movement
    - Use dnd-kit `KeyboardSensor` and a “Move to...” menu that works without dragging; support touch with `TouchSensor` and a press delay. Announce success with item, destination column, and “position N of M”; rejection with the error; timeout with “Outcome unknown; syncing” and reconcile with server state.
    - _Requirements: 9.8, 18.3, 18.4_

  - [ ]* 18.11 Write unit tests for accessible movement and announcements
    - Verify KeyboardSensor and “Move to...” invoke the same movement operations; TouchSensor uses a press delay; aria-live success, rejection, and timeout messages match the specified item/column/position, error, and “Outcome unknown; syncing” text.
    - _Requirements: 9.8, 18.3, 18.4_

- [ ] 19. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Phase 2 schema migrations

- [ ] 20. Create Phase 2 migrations
  - Add `notifications` and `board_events`, with their phase-specific foreign keys, constraints, and indexes.
  - `transactional_outbox`, `completion_events`, and `invitations` are Phase 1 tables; their asynchronous workers, delivery, SSE, and invitation-email behavior remain Phase 2 work.

## Phase 3 schema migrations

- [ ] 21. Create Phase 3 migrations
  - Add `board_delete_snapshots`, `restore_memberships`, `restore_authority`, `erasure_requests`, and `erasure_identity_inventory`, with their phase-specific foreign keys, constraints, and indexes.
  - Keep these tables and indexes out of the Phase 1 migration.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties (Properties 1-62) with fast-check, tagged `// Feature: revotask-kanban-board, Property {n}: {text}`
- Unit and integration tests validate specific examples, infrastructure behavior, and performance targets
- Non-testable platform requirements (HTTPS, backups, browser matrix) are handled by configuration and operations, not by tasks here

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["2.1", "3.1", "4.1", "5.1", "5.7", "5.10", "7.1"] },
    { "id": 3, "tasks": ["2.2", "2.3", "2.4", "3.2", "3.3", "3.4", "4.2", "4.3", "4.4", "4.5", "4.6", "5.2", "5.3", "5.4", "5.5", "5.6", "5.8", "5.9", "5.11", "5.12", "5.13", "5.14", "5.15", "7.2", "7.4"] },
    { "id": 4, "tasks": ["7.3", "8.1", "10.1"] },
    { "id": 5, "tasks": ["8.2", "8.3", "8.4", "8.5", "8.6", "8.7", "8.8", "8.10", "8.11", "8.12", "9.1", "10.2", "10.3", "10.4", "10.5", "10.6", "10.7", "11.1", "13.6", "14.1", "15.1", "16.1"] },
    { "id": 6, "tasks": ["7.5", "8.9", "9.2", "9.3", "9.4", "9.5", "11.3", "12.1", "13.7", "15.2", "15.3", "15.4", "15.5", "15.6", "15.7"] },
    { "id": 7, "tasks": ["12.2", "12.3", "12.4", "12.5", "12.6", "12.7", "13.1", "13.2"] },
    { "id": 8, "tasks": ["11.2", "12.8", "12.9", "13.3", "13.4", "13.5"] },
    { "id": 9, "tasks": ["16.2", "18.1"] },
    { "id": 10, "tasks": ["16.3", "16.4", "16.5", "18.2", "18.5", "18.6", "18.7", "18.8", "18.9"] },
    { "id": 11, "tasks": ["18.3", "18.4", "18.10"] },
    { "id": 12, "tasks": ["18.11"] }
  ]
}
```
