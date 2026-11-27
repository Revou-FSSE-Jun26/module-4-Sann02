# Specification CHANGELOG

Newest first. Each entry records what the Kiro-generated text said before, what it says after, and the targeted prompt or review finding that caused the change. Rounds 1 to 5 are summarised from the repository's own history logs (`docs/history/review-merge-change-log.md`, `docs/history/design-change-log.md`, and the commits listed). Round 6 is the assignment alignment done for the Flask and Next.js delivery.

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
