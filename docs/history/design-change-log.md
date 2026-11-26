# Design Change Log

## Stage 1 — Schema

| Label | Change |
|---|---|
| D1 | Chose one API instance for the first release, PostgreSQL state, LISTEN/NOTIFY fan-out, and documented Redis/multiple-instance upgrade path. |
| D6 | Fixed stack choices to Kysely, local disk behind `BlobStore`, and `node-cron` with a PostgreSQL advisory lock. |
| S1 | Added active partial uniqueness for column names/ranks and card ranks, fractional ordering support, and restore conflict/parent/assignee/completion rules. |
| S2 | Added single-use token, separate email queue, rolling rate-limit event, and erasure-request tables. |
| S3 | Added ID-only `board_events` for 24-hour SSE replay. |
| S4 | Added the notification/outbox event uniqueness rule, `SKIP LOCKED` worker claim, and verified-account invitation notification trigger behavior. |
| S5 | Specified base-62 fractional indexing with `COLLATE "C"`, symmetric active rank constraints, and rebalance metadata behavior. |
| S6 | Added pending invitation partial uniqueness and request-time verified-email acceptance authorization. |
| S7 | Added required user, unread notification, invitation, session, comment, completion-event, and active content indexes. |
| S8 | Added the identity-reference inventory and index plan, D3 pseudonym rewrite, minimal idempotency result, and append-only activity-log database privileges with `SECURITY DEFINER` rewrite/purge functions. |

## Stage 1 review notes

- The restore-time `completed_at` rule and restore-conflict error contract were approved and added to Requirements 20 and the Error Contract Appendix in a separate requirements change.
- Requirement conflicts: none identified. The requirements specify date-only due dates; the stale UTC-instant property text is corrected in Stage 4.
- Requirements were read from `.kiro/specs/revotask-kanban-board/requirements.md`; that file was not edited.

## Stage 2 — Flows

| Label | Change |
|---|---|
| F1 | Rewrote the request transaction as READ COMMITTED, lock Board row, read membership/role, compute, write, commit; serialization is per Board. |
| F2 | Specified SSE replay from `board_events`, ID/sequence-only LISTEN/NOTIFY payloads, dedicated listener connection, one multiplexed stream per tab, HTTP/2, session/membership closure, and 3-second polling fallback. |
| F3 | Documented User-then-Board lock ordering for restore and erasure, including the post-lock sole-administrator recheck. |
| F4 | Added an idempotency claim in the mutation transaction, uniqueness-based in-flight serialization, rollback-safe result handling, and canonical payload hashing including the resource ID. |
| F5 | Added CSRF, CSP, CORS, HSTS, `__Host-` cookie, POST token confirmation, timing equalization, four concurrent Argon2id hashes with queueing, authenticated avatar reads, metadata-first dimension checks, and global invitation throttling. |
| F6 | Specified Unicode full case folding, LIKE escaping, trigram limitations for terms under 3 characters, and `COLLATE "C"` Board-name ordering. |
| F7 | Defined foreground user actions for session touch, excluded background refetch and unread-count polling, and limited `last_seen_at` writes to once per minute. |
| F8 | Added active-resource views as the required repository read boundary and required active checks for mutations. |

## Stage 2 review notes

- New `[OPEN]` items from F5 were subsequently resolved by user decision: Argon2id concurrency is capped at 4 with excess work queued; global invitation cap is 5 per normalized recipient per rolling 24 hours; `RESTORE_CONFLICT` is now in the requirements appendix.
- Requirement conflicts: none for due-date instants. A search for “instant” found only the UTC Glossary definition; Requirements 12.3, 13.4, 13.5, and 17.3 use local date/Done semantics; 17.4's UTC interval is for timestamped analytics events.
- Follow-up decisions closed the Stage 2 open items: Argon2id concurrency is set to 4 with excess work queued; the global invitation cap is 5 per normalized recipient per rolling 24 hours; RESTORE_CONFLICT was added to the requirements appendix.

## Stage 3 — Endpoint contracts

| Label | Change |
|---|---|
| E1 | Added session listing and revoke-all routes, self-service account erasure, restricted restorable-board discovery, board/column/card/comment restore routes, caller-only activity counts, and overdue/unassigned search filters. Applied Requirement 20.6 restore authorization, lock order, and appendix errors. |

## Stage 3 review notes

- Requirement conflicts: searching `requirements.md` for “instant” finds only the UTC Glossary entry. Requirements 12.3, 13.4, and 13.5 define due-date filters using local calendar dates; 17.3 defines overdue using `Completed_At` and `Board_Time_Zone`; 17.4 maps date-only analytics bounds to a half-open UTC interval for timestamped events. No due-date-instant conflict remains in those criteria.

## Stage 4 — Stale text

| Label | Change |
|---|---|
| T1 | Aligned stale properties, domain functions, TypeScript types, card-drop behavior, key decisions, scope, and delivery phases with rank-derived positions, date-only due dates, completion state, soft deletion, ID-based mentions, and the current requirements. Added Properties 63–66 for invitations, restoration, erasure, and idempotency. |

## Stage 4 review notes

- `requirements.md` contains no due-date-as-instant statements; its only “instant” match is the UTC Glossary definition for timestamped range boundaries. The Requirement conflicts section therefore contains no due-date entries.

## Stage 5 — Test strategy and task plan

| Label | Change |
|---|---|
| T2 | Updated the test strategy to require real PostgreSQL with parallel requests for concurrency properties, a benchmark job for the 50 ms registration timing requirement, and API-role privilege tests proving `activity_log` rejects UPDATE and DELETE. Updated the task list's Phase 1 scope and ordered thin slice: register, verify, log in, create a board, create a card, and move it. |


## Stage 6 — Spec v1.2 amendments

| Label | Change |
|---|---|
| A1 | Added the Requirement 2.3 median response-time difference limit for unknown-email and wrong-password logins: under 50 ms over 1,000 requests per case, following Requirement 1.4's measurement rule. |
| A2 | Added Requirement 20.7's restricted restore-board listing with a same-shape array, user-bound opaque handles, Board name and deletion date only, and explicit Requirement 3.2 exceptions for listing and restoration. |
| B1 | Specified keyboard, non-drag menu, and delayed-touch movement, exact live announcements, and the supported-browser matrix with mobile versions open. |
| B2 | Added `security_audit_events`, keyed IP hashing, INSERT-only API access, open retention, and its D3 erasure-inventory rule. |
| B3 | Documented encryption, daily 30-day backups, quarterly restore drills, monthly SLO reports, and open availability/RPO/RTO/error-budget values. |
| B4 | Added criterion-level test assertions, fake-clock rolling-window coverage, required fault injection, and the real-PostgreSQL removal/mutation race. |
| B5 | Corrected Property 31 traceability to Requirements 5.6, 8.3, 8.5, and 17.11. |
| B6 | Kept requirement-backed security/performance controls and recorded the requirements each serves. |
| C1 | Scoped Phase 1 migrations to the Phase 1 tables, including invitations, transactional outbox, completion events, and security audit events; retained notifications/board events in Phase 2 and restore/erasure tables in Phase 3. Confirmed no Phase 1 foreign keys target later-phase tables and documented deferral. |
| C2 | Added task coverage for keyboard/non-drag/touch accessibility, security audit event handling, and the acceptance-criterion test matrix. |
| C3 | Added a Phase 1 verification/password-reset queue sender using a local development mailer, with production log exclusion and retries bounded by token expiry. |
