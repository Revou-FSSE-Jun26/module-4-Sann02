# Specification CHANGELOG

## Current audit revision (2026-11-30)

These entries describe documentation corrections made during this audit; they do not claim undocumented historical code changes.

### A1. Project problem made explicit
- **Before:** The project brief described the app but did not state the user problem it addresses.
- **After:** README and requirements now state the team coordination problem and how boards, columns, tasks, assignments, and discussion address it.
- **Reason:** The assessment asks for a clear problem statement alongside the project purpose.

### A2. Performance target separated from evidence
- **Before:** The README listed the p95 target among current qualities, which could imply it had been measured.
- **After:** The README labels it as a target, and NFR1 specifies the measurement procedure and links the pending E5 task.
- **Reason:** A performance claim needs measured evidence; no deployed measurement is available in this audit.

### A3. FLOAT ordering field name aligned across layers
- **Before:** “FLOAT order” could be mistaken for a database column literally named `float_order`.
- **After:** The design names `order` as the actual `db.Float` column and documents its use in the migration, API, schemas, and services.
- **Reason:** Keep assignment terminology consistent with the implemented schema and avoid introducing a breaking rename.

### A4. Deployment status made explicit
- **Before:** README wording said the apps deploy to Vercel and Neon without recording a verified public deployment.
- **After:** Vercel and Neon are identified as targets; public URLs and live verification remain pending.
- **Reason:** Avoid implying that deployment or availability was verified.

### A5. Test evidence refreshed for this audit
- **Before:** The README's “last run” table contained historical counts without distinguishing them from this audit's verification.
- **After:** It records the current backend pass (88), frontend pass (19, after rerunning with normal filesystem access), the root Vitest sandbox startup blocker, and that Playwright was not run.
- **Reason:** Report reproducible current evidence without treating test startup failures as passing tests.

Newest first. Each entry records what the Kiro-generated text said before, what it says after, and the targeted prompt or review finding that caused the change. Rounds 1 to 5 are summarised from the repository's own history logs (`docs/history/review-merge-change-log.md`, `docs/history/design-change-log.md`, and the commits listed). Round 6 is the assignment alignment done for the Flask and Next.js delivery.

## Round 7: Traceability re-review (specs vs code vs tests)

A fresh pass walked every criterion in `requirements.md` to its route or page, its task, and a test. It found criteria that were implemented but untested, and spec text that no longer matched the repository.

### 7.1 R5.2 message did not match the API
- **Finding:** "R5.2 says 400 'Title is required', but a request with no `title` returned Marshmallow's default 'Missing data for required field.'; only a blank title gave the spec text."
- **Before:** `CardCreateSchema.title` used the default `required` message.
- **After:** `error_messages={"required": "Title is required."}`. Test `test_missing_and_blank_card_title_say_title_is_required` covers both the missing and the blank case.

### 7.2 Criteria with behaviour but no test
- **Finding:** "R5.6 revert, R5.9 Column select, R6.5 '(edited)', R7.1 comment notification, R7.4 30 s polling, R8.1 300 ms debounce, R8.2 due-date filters, R8.3 grouping, R3.4 empty rename and R10.4 inline error have no test that would fail if the behaviour broke."
- **Before:** Those criteria were checked only by manual use or by an E2E step that asserted something weaker (for example the My Tasks heading instead of the grouping).
- **After:** New tests in `backend/tests/` (4), `frontend/__tests__/behaviour.test.tsx` (8), and `frontend/e2e/` (grouping assert, mobile spec). The revert test was checked by deleting `setColumns(previous)` and watching it fail.

### 7.3 NFR4 had no automated check
- **Finding:** "NFR4 (usable at 390 px) was verified once by hand."
- **Before:** No mobile project in `playwright.config.ts`.
- **After:** A `mobile-390` project runs `e2e/mobile.spec.ts`. It asserts no horizontal overflow on four pages, the card modal fits inside the viewport, and a Column-select move survives a reload.

### 7.4 Task and design text that did not match the repository
- **Finding:** "tasks.md F2 lists Dockerfiles and docker-compose.yml, which do not exist. design.md section 7 and R11.3 describe only a VPS, but the submission deploys to Vercel and Neon. specs/README.md did not list the delivery-scope files. There was no task for the React Testing Library suite."
- **Before:** F2 "Dockerfiles, docker-compose.yml, nginx config"; design section 7 "Gunicorn behind nginx on a VPS"; no E0 task.
- **After:** F2 lists the real VPS files; F2b covers Vercel and Neon; design section 7 has a two-target table and the serverless connection note; E0 and E4 tasks added; E5 records that NFR1 is still unmeasured; specs/README.md starts with the four delivery-scope files.

## Round 6: Assignment alignment (Flask + Next.js delivery scope)

### 6.1 Delivery-scope documents added at `specs/` root
- **Prompt / finding:** "The assignment requires `requirements.md`, `design.md`, `tasks.md`, `CHANGELOG.md` in `/specs`, every requirement with an acceptance criterion mapped to a route or page, every route and page with a task."
- **Before:** The long-term specification lived only in domain folders (`specs/00-overview` to `13-account-erasure`) and described a Node/Express/Kysely stack, email verification, invitations, and cookie sessions. No document mapped acceptance criteria to Flask routes or Next.js pages.
- **After:** `specs/requirements.md` (R1 to R11, IDs on every criterion), `specs/design.md` (section 3 maps every criterion to a route, section 4 to a page), `specs/tasks.md` (every route and page has a task and requirement reference). Domain folders are unchanged.

### 6.2 Card ordering switched from base-62 fractional ranks to a FLOAT column
- **Prompt / finding:** "In design.md the Card model needs `order = db.Column(db.Float)` and `PATCH /api/cards/<id>/position` validated by `CardPositionSchema`."
- **Before:** Ordering used base-62 fractional-index ranks with `COLLATE "C"` and rebalance metadata (design change S5).
- **After:** `Card.order` and `BoardColumn.order` are `db.Float`. New items get `max + 1024`; a move stores the client-computed midpoint; `CardPositionSchema` accepts a UUID `column_id` and `order > 0`. The precision trade-off is documented in `design.md` section 2.

### 6.3 Authentication simplified to JWT bearer tokens
- **Prompt / finding:** "Auth must be `POST /api/auth/register` and `POST /api/auth/login` returning a JWT with an expiry, protected by a token decorator."
- **Before:** Requirements 1 and 2 specified email verification, password reset, cookie sessions, CSRF tokens and Argon2id concurrency limits.
- **After:** R1 and R2 specify hashed-password registration, login returning a JWT with `expires_in`, and `@token_required` on every other route. Verification, reset, and CSRF are listed under out of scope.

### 6.4 Comment validation field and error matrix pinned
- **Prompt / finding:** "Comments tests must cover 201, 400 missing content, 401 unauthenticated, 403 unauthorized."
- **Before:** Comment criteria described mentions and limits but not the status code for each failure.
- **After:** R6.1 and R6.2 name the field `content` and map success to 201, missing or blank content to 400, no token to 401, another user's card to 403. Tests: `backend/tests/test_comments.py`.

### 6.5 Persistence and revert made explicit for drag and drop
- **Prompt / finding:** "Req 5 says move a card but not that the order survives a reload, or what the UI does when the API fails."
- **Before:** The move criterion ended at "the card appears in the new column".
- **After:** R5.5 requires the position to survive reload, R5.6 requires reverting to the original position with an error toast, R5.9 adds a touch fallback. E2E step 8 reloads the page and asserts the position.

## Round 5: Design stage logs (commits `f7aa6e7`, `f678350`, `d537052`)

### 5.1 Restore-time rules and Stage 1 schema
- **Finding:** design change log S1, S6, S7.
- **Before:** Column, card, and invitation uniqueness did not say whether soft-deleted rows count; indexes were not specified.
- **After:** Active partial uniqueness for column names/ranks and card ranks, pending-invitation partial uniqueness, and required indexes on user, notification, invitation, session, comment, and active content tables.

### 5.2 Request transaction and lock order
- **Finding:** design change log F1, F3.
- **Before:** The request transaction did not state isolation level or lock order.
- **After:** READ COMMITTED, lock the Board row, then read membership, then write; User-then-Board lock order for restore and erasure.

## Round 4: Cold review of requirements (merged in `docs/history/review-merge-change-log.md`)

### 4.1 Error contract
- **Finding:** cold review findings 5, 12, 13.
- **Before:** Error codes appeared inline in criteria with `CONFLICT` used as if it were a code.
- **After:** A normative Error Contract Appendix of status, code, and use, with `CONFLICT` defined as a category.

### 4.2 Notification recipients
- **Finding:** cold review finding 4.
- **Before:** Notification recipients were not defined for role changes, board deletion, or member departure.
- **After:** Recipients are snapshotted at mutation commit and defined for each of those events (requirement 14.1).

## Round 3: Contradiction and security pass

### 3.1 Optional versus normative wording
- **Finding:** Stage 2 SHALL-only rule (requirement 5.4).
- **Before:** "a Board_Administrator MAY change the time zone".
- **After:** The administrator can change the time zone, written as a normative SHALL.

### 3.2 Verification resend limit
- **Finding:** user decision on verification resend limit (requirement 1.11).
- **Before:** The resend limit was an `[OPEN]` item.
- **After:** One resend per 60 seconds and five per account per rolling hour; throttled requests return 429 `RATE_LIMITED`.

## Round 2: Review merge, structural fixes

### 2.1 Capacity values
- **Finding:** cold review finding 15 (requirements 18.14 to 18.15).
- **Before:** Capacity and invitation limit values were repeated in more than one place.
- **After:** One normative rule in 6.14 to 6.15, referenced from elsewhere.

### 2.2 Erasure and identity references
- **Finding:** cold review finding 1.
- **Before:** Erasure left identifying actor and target references in append-only records.
- **After:** Erasure pseudonymizes those references, with an explicit narrow exception to append-only immutability.

## Round 1: Initial generation and domain split

- **Before:** One large requirements, design, and tasks set under `.kiro/specs/revotask-kanban-board/`.
- **After:** Reorganised into domain folders under `specs/` with numbering preserved and exact snapshots in `specs/_source/` (commit `dac1819` and neighbours).
