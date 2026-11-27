# Overview and integration tasks

# Implementation Plan: RevoTask Kanban Board

## Overview

Implementation in TypeScript: Node.js 20 + Express + PostgreSQL 16 backend, React + Vite + TanStack Query + @dnd-kit frontend, Vitest + fast-check + Supertest tests. The plan builds the pure domain core first (property-testable without a database), then the backend foundation and services on top of it, then the frontend, and wires everything together at the end. Each service writes its state change, Activity_Log entry and Notifications in one transaction.

## Tasks


- [ ] 1. Set up project structure and shared foundations
  - [x] 1.1 Scaffold the monorepo and tooling
    - Create `server/`, `web/`, and `shared/` packages with TypeScript, ESLint, Vitest, fast-check, Supertest, Zod
    - Configure `vitest` with a default `numRuns` of 100 for fast-check
    - _Requirements: 18.1_

  - [x] 1.2 Create PostgreSQL migrations for Phase 1 tables only
    - Tables: `users`, `sessions`, `single_use_tokens`, `email_queue`, `rate_limit_events`, `boards`, `board_members`, `invitations`, `columns` (with `is_done`), `cards`, `comments`, `completion_events`, `transactional_outbox`, `idempotency_results`, `activity_log`, and `security_audit_events`
    - Add Phase 1 indexes only: active-row uniqueness for column names and rank keys, the Done_Column partial unique index, card rank keys and active-row indexes, board/member and user lookup indexes, session/token/email-queue/rate-limit lookups, comment ordering, activity-log ordering and pseudonymization lookups, audit-event lookup indexes, trigram GIN indexes for searchable text, and the idempotency primary key; defer indexes that depend on later-phase tables
    - Phase 1 tables have no foreign keys to later-phase tables. The declared Phase 1 foreign keys target Phase 1 tables: sessions/tokens to `users`, `email_queue` to `single_use_tokens`, `board_members` to `boards` and `users`, `invitations` to `boards`, `columns` to `boards`, `cards` to `columns`, `boards`, and `users` (assignee), `comments` to `cards`, and `completion_events` to `boards`. The design does not declare FKs for `invitations.created_by`, `completion_events.card_id`, `transactional_outbox`, or `security_audit_events`. If implementation identifies a FK from a Phase 1 table to a Phase 2 or Phase 3 table, defer that constraint to the migration that creates the referenced table. `cards.creator_id`, `comments.author_id`, and `activity_log.actor_id`/`target_id` intentionally have no user foreign key so identity references can be pseudonymized; `activity_log.board_id` also has no foreign key so retained events are independent of Board deletion.
    - Restrict the API database role to INSERT/SELECT on `activity_log`
    - The API database role may INSERT only into `security_audit_events`; apply D3 to its `user_id` identity reference.
    - _Requirements: 3.1, 5.5, 7.5, 8.10, 9.10, 15.5, 12.9, 18.8, 18.11, 21.4_

  - [x] 1.3 Define shared types, `Result`, error codes, and test arbitraries
    - `Role`, `Member`, `Card`, `Column`, `BoardState`, `Result<T,E>`, error envelope and code enum
    - fast-check arbitraries: `arbEmail`, `arbDisplayName`, `arbBoundedText`, `arbBoardState`, `arbMembershipSet`, `arbDueDate`, `arbImageDescriptor`
    - _Requirements: 1.5, 3.1_


- [x] 2. Implement domain validation
  - [x] 2.1 Implement validation functions
    - `validatePassword`, `validateEmail`, `normalizeEmail`, `validateDisplayName`, `validateBoundedText` (code-point counting, trimming, `rejectBlank`), date-only due-date parsing, avatar descriptor validation
    - _Requirements: 1.2, 1.3, 1.7, 4.2, 4.3, 4.4, 7.1, 8.1, 8.5, 10.1_

  - [x]* 2.2 Write property test for password validation
    - **Property 1: Password validation matches the defined rule**
    - **Validates: Requirements 1.2**

  - [x]* 2.3 Write property test for email validation and normalization
    - **Property 2: Email validation and normalization are deterministic**
    - **Validates: Requirements 1.3**

  - [x]* 2.4 Write property test for bounded-text validation
    - **Property 3: Display name and bounded-text validation match the defined rule**
    - **Validates: Requirements 1.7, 4.2, 7.1, 7.2, 7.3, 7.4, 8.1, 8.2, 8.3, 8.4, 10.1, 10.2, 10.4, 10.5**


- [x] 3. Implement position and column/card movement domain logic
  - [x] 3.1 Implement position helpers and move functions
    - `moveInList`, `removeAt`, `insertAt`, `derivePositions`, anchor-based `moveCard`, `deleteColumnWithMigration` (including Done_Column transfer)
    - _Requirements: 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 9.1, 9.2, 9.3, 9.4, 9.5_

  - [x]* 3.2 Write property test for column create/rename/move rules
    - **Property 28: Column creation, rename, and move obey uniqueness and rank rules**
    - **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6**

  - [x]* 3.3 Write property test for column deletion
    - **Property 29: Column deletion requires emptiness or a valid migration destination**
    - **Validates: Requirements 7.7, 7.8, 7.9, 7.10**

  - [x]* 3.4 Write property test for card moves
    - **Property 35: Card moves preserve rank ordering and totals**
    - **Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5**


- [x] 4. Implement role and authorization domain logic
  - [x] 4.1 Implement role functions
    - `canPerform`, `applyRoleChange`, `applyRemoval` with last-administrator guard
    - _Requirements: 3.1, 3.3, 3.4, 3.5, 3.6, 3.7, 6.6, 6.8_

  - [x]* 4.2 Write property test for single role per user
    - **Property 13: Every board user has exactly one role, always**
    - **Validates: Requirements 3.1**

  - [x]* 4.3 Write property test for member-restricted operations
    - **Property 15: Member-restricted operations are rejected for members and allowed for administrators**
    - **Validates: Requirements 3.3, 3.4, 6.12, 8.9, 16.7, 17.7**

  - [x]* 4.4 Write model-based property test for the last-administrator invariant
    - **Property 16: The last-administrator invariant always holds**
    - **Validates: Requirements 3.5, 6.6, 6.8**

  - [x]* 4.5 Write property test for role changes
    - **Property 17: Role changes are total and immediate**
    - **Validates: Requirements 3.6**

  - [x]* 4.6 Write property test for invalid role assignment
    - **Property 18: Invalid role assignment is rejected**
    - **Validates: Requirements 3.7**


- [x] 5. Implement search, tasks, mentions, notification recipients, and analytics domain logic
  - [x] 5.1 Implement search and My Tasks functions
    - `searchCards` (escaped substring match, filters, ordering), `sortMyTasks`, `filterMyTasks`, `paginate` (stable cursor, page size 50)
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.8, 13.2, 13.3, 13.4, 13.5, 13.8_

  - [x]* 5.2 Write property test for search results
    - **Property 44: Search results are exactly the matching, authorized cards in the defined order**
    - **Validates: Requirements 12.1, 12.2, 12.3, 12.4**

  - [x]* 5.3 Write property test for search input validation
    - **Property 45: Search input validation matches the term-length and filter-presence rule**
    - **Validates: Requirements 12.5, 12.6**

  - [x]* 5.4 Write property test for page bounds
    - **Property 46: All result pages are bounded and self-identifying**
    - **Validates: Requirements 12.8, 13.2, 16.1**

  - [x]* 5.5 Write property test for My Tasks
    - **Property 47: My Tasks returns exactly the caller's current assignments, correctly sorted and filtered**
    - **Validates: Requirements 13.1, 13.3, 13.4, 13.5, 13.6**

  - [x]* 5.6 Write property test for My Tasks status filters
    - **Property 48: Invalid My Tasks status filters are rejected**
    - **Validates: Requirements 13.8**

  - [x] 5.7 Implement mention extraction and notification recipient functions
    - `extractMentionedUsers` (case-insensitive, boundary-aware, ambiguity-safe, deduplicated, excludes actor, newly added only), `notificationRecipients`
    - _Requirements: 10.9, 10.10, 14.1, 14.2_

  - [x]* 5.8 Write property test for mention extraction
    - **Property 40: Mention extraction matches exactly the unambiguous whole-word, case-insensitive display-name matches**
    - **Validates: Requirements 10.9, 10.10**

  - [x]* 5.9 Write property test for notification recipients
    - **Property 49: Notification recipients are deduplicated and exclude the actor**
    - **Validates: Requirements 14.1, 14.2**

  - [x] 5.10 Implement analytics and oversight functions
    - `computeAnalytics`, `overdueCards` (unfinished cards with due date before the Board-local date), `filterOversight` with conflicting-filter validation, date-range validation, half-open UTC interval counting
    - _Requirements: 16.2, 16.3, 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 17.8, 17.10_

  - [x]* 5.11 Write property test for oversight filtering
    - **Property 56: Oversight and analytics filtering match the conjunction rule, and conflicting filters are rejected**
    - **Validates: Requirements 16.2, 16.3**

  - [x]* 5.12 Write property test for exhaustive analytics counts
    - **Property 57: Per-column and per-user analytics counts are exhaustive and cross-check**
    - Unfinished assigned plus unfinished unassigned equals active unfinished total.
    - **Validates: Requirements 17.1, 17.2, 17.6**

  - [x]* 5.13 Write property test for overdue count
    - **Property 58: Overdue count matches the pure overdue predicate**
    - **Validates: Requirements 17.3**

  - [x]* 5.14 Write property test for date-range analytics
    - **Property 59: Date-range analytics counts match the half-open interval exactly**
    - **Validates: Requirements 17.4, 17.5**

  - [x]* 5.15 Write property test for invalid date ranges
    - **Property 60: Invalid or reversed analytics date ranges are rejected**
    - **Validates: Requirements 17.8, 17.10**


- [ ] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.
  - Run parallel-request PostgreSQL concurrency checks and the 50 ms timing benchmark in their designated jobs, not as in-memory model tests.


- [ ] 7. Build the backend foundation
  - [x] 7.1 Create the Express app skeleton
    - App factory, Zod request validation, common error envelope and status mapping (400/401/403/404/409/423/429/500), request-id logging that never logs credentials or tokens, DB pool and `withTransaction` helper, repository base, rate-limit middleware
    - _Requirements: 18.1_

  - [x] 7.2 Implement `authorizeBoardAccess` and limit guards
    - Single gate returning identical 404 for non-members and nonexistent resources; role read from DB on each request; board-row locking; locked count checks for 100 boards/user, 50 columns/board, 1000 cards/column
    - _Requirements: 3.2, 3.3, 3.6, 5.9, 8.8, 18.5_

  - [x]* 7.3 Write property test for non-member indistinguishability
    - **Property 14: Non-member access is indistinguishable from a nonexistent board**
    - **Validates: Requirements 3.2, 5.9, 8.8, 12.7, 15.7**

  - [x] 7.4 Implement transactional Activity_Log and Notification writers
    - Helpers that insert activity entries (with actor/target snapshots) and notifications inside the caller's transaction; post-commit hook for SSE push
    - _Requirements: 14.1, 14.2, 15.1, 15.2, 15.3, 15.6_

  - [x]* 7.5 Write model-based property test for activity logging
    - **Property 41: Successful mutations log exactly one entry; failed ones log none**
    - **Validates: Requirements 10.11, 15.1, 15.2, 15.3, 15.6**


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
