# RevoTask Requirements (Assignment Scope)

This file is the delivery-scope specification for the Flask + Next.js build. The domain folders `specs/00-overview` to `specs/13-account-erasure` hold the larger long-term product specification and are kept unchanged. Anything here that is narrower than those folders is a deliberate scope cut, listed under "Out of scope".

## 1. Project brief

**Problem statement.** Small teams need a shared view of work that makes task ownership and progress visible. RevoTask addresses this by keeping tasks, workflow stages, assignment, and discussion together on a board.

**Overview.** RevoTask is a Trello-like task management web app. People organise work on boards of columns and cards, move cards between columns by drag and drop, discuss cards in comments, track assigned tasks, and see unread notifications.

**User roles.**

| Role | Can | Cannot |
|---|---|---|
| Visitor (unauthenticated) | Register, log in | Open any board, card, or API resource (401 / redirect to /login) |
| Board member (user) | Create and manage own boards, columns, cards, comments; drag cards; search; read own notifications; edit own profile | Read or change another user's board, edit another user's comment, change password through the profile endpoint |
| Board administrator (the board owner) | Everything a member can on that board, plus delete the board and columns and read its analytics | Access boards of other users |

In this release a board has one administrator, its owner. Multi-member boards and invitations are specified in `specs/03-authorization-and-membership` and are out of scope here.

**Core features.** Boards, columns, cards, comments, drag-and-drop with FLOAT ordering, notifications (HTTP polling), card search, My Tasks, board analytics, user profile.

**Tech stack.** Frontend: Next.js (App Router), React, TypeScript, Tailwind CSS, react-hot-toast, Playwright. Backend: Flask, SQLAlchemy, Flask-Migrate, Flask-JWT-Extended, Marshmallow, Gunicorn. Database: PostgreSQL.

**Non-functional requirements** are in section 4.

**Out of scope.** File attachments, email, WebSockets (notifications use polling), invitations and multi-member boards, password reset, account erasure.

## 2. Glossary

- **Envelope:** every API response is `{ "data": ... }` on success or `{ "error": ... }` on failure.
- **FLOAT order:** `order` is a positive float. New items get `max(order) + 1024`. A move stores the order the client computed (midpoint of the two neighbours).
- **Done column:** a column named "Done" (case-insensitive). A card in it has `completed_at` set.

## 3. Functional requirements

Acceptance criteria use EARS. IDs (R1.1) are referenced from `design.md` and `tasks.md`.

### R1. Registration
**User story:** As a visitor, I want to register, so that I can own boards.
1. R1.1 WHEN a visitor submits a name, a valid email, and a password of at least 8 characters to `POST /api/auth/register` THE SYSTEM SHALL create the user with a hashed password and respond 201 with the user without any password field.
2. R1.2 IF the email is already registered THEN THE SYSTEM SHALL respond 409 `{ "error": "Email already registered" }`.
3. R1.3 IF a field is missing or invalid THEN THE SYSTEM SHALL respond 400 with a field-keyed error and the `/register` form SHALL show the message next to the field before submitting.

### R2. Login and session
**User story:** As a user, I want to log in, so that my boards are private.
1. R2.1 WHEN valid credentials are posted to `POST /api/auth/login` THE SYSTEM SHALL respond 200 with a JWT, `expires_in`, and the user.
2. R2.2 IF the credentials are wrong THEN THE SYSTEM SHALL respond 401 `{ "error": "Invalid email or password" }` and the login form SHALL show the message.
3. R2.3 IF a request to any protected API route has no valid token THEN THE SYSTEM SHALL respond 401 `{ "error": "Unauthorized" }`.
4. R2.4 WHEN an unauthenticated visitor opens a protected page THE SYSTEM SHALL redirect to `/login`. WHEN a user logs out THE SYSTEM SHALL clear the session and redirect to `/login`.
5. R2.5 WHEN login succeeds THE SYSTEM SHALL store the JWT in AuthContext and in a cookie readable by Server Components, and redirect to `/`.

### R3. Boards
**User story:** As a board administrator, I want to create and manage boards, so that I can organise projects.
1. R3.1 WHEN a user posts a non-empty name to `POST /api/boards` THE SYSTEM SHALL create the board owned by that user and respond 201.
2. R3.2 WHEN a user calls `GET /api/boards` THE SYSTEM SHALL return only their boards and the Dashboard SHALL list them.
3. R3.3 WHEN a user calls `GET /api/boards/<id>` THE SYSTEM SHALL return the board with its columns and cards nested, ordered by `order`.
4. R3.4 WHEN the owner patches the name THE SYSTEM SHALL update it. IF the name is empty THEN respond 400.
5. R3.5 WHEN the owner deletes a board THE SYSTEM SHALL soft delete it and its columns and cards, and later reads SHALL return 404.
6. R3.6 IF a user requests another user's board THEN THE SYSTEM SHALL respond 403.

### R4. Columns
**User story:** As a board administrator, I want columns, so that I can model workflow stages.
1. R4.1 WHEN the owner posts a name to `POST /api/boards/<id>/columns` THE SYSTEM SHALL append a column with order `max + 1024`.
2. R4.2 WHEN the owner patches a column name THE SYSTEM SHALL update it.
3. R4.3 WHEN the owner deletes a column THE SYSTEM SHALL soft delete it and its cards.
4. R4.4 WHEN the owner patches `/api/boards/<id>/columns/reorder` with a `column_id` and a positive float `order` THE SYSTEM SHALL store that order and return the ordered columns. IF `order <= 0` THEN respond 400.

### R5. Cards and drag-and-drop
**User story:** As a board member, I want to create cards and drag them between columns, so that I can show progress.
1. R5.1 WHEN a user posts a non-empty title to `POST /api/columns/<id>/cards` THE SYSTEM SHALL add the card at the bottom, assigned to the creator.
2. R5.2 IF the title is empty THEN THE SYSTEM SHALL respond 400 "Title is required".
3. R5.3 WHEN a user patches a card THE SYSTEM SHALL update title, description, label, due date, or assignee.
4. R5.4 WHEN a user deletes a card, the UI SHALL ask for confirmation, then THE SYSTEM SHALL soft delete it.
5. R5.5 WHEN a user drops a card on a column THE SYSTEM SHALL move it optimistically in the UI and call `PATCH /api/cards/<id>/position` with a UUID `column_id` and a positive float `order`. WHEN the page is reloaded THE SYSTEM SHALL show the card in the new column and position.
6. R5.6 IF the position request fails THEN THE SYSTEM SHALL restore the card to its original column and position and show an error toast.
7. R5.7 IF `column_id` is not a UUID or `order <= 0` THEN respond 400. IF the target column is on another board THEN respond 403.
8. R5.8 WHEN a card enters a column named "Done" THE SYSTEM SHALL set `completed_at`. WHEN it leaves, clear it.
9. R5.9 WHILE the device has no drag support (touch) THE SYSTEM SHALL offer a "Column" select in the card modal that performs the same move.

### R6. Comments
**User story:** As a board member, I want to comment on a card, so that the team discusses work in context.
1. R6.1 WHEN a user posts non-empty `content` to `POST /api/cards/<id>/comments` THE SYSTEM SHALL save it and respond 201 with the author name.
2. R6.2 IF `content` is missing or blank THEN respond 400. IF there is no valid token THEN respond 401. IF the card is on another user's board THEN respond 403.
3. R6.3 WHEN the author patches a comment THE SYSTEM SHALL update `content` and `updated_at`.
4. R6.4 IF a user other than the author edits or deletes a comment THEN respond 403.
5. R6.5 WHEN a comment is listed THE SYSTEM SHALL show author, time, and "(edited)" when changed. WHILE a card has no comments THE SYSTEM SHALL show "No comments yet".

### R7. Notifications
**User story:** As a user, I want to see unread notifications, so that I notice changes.
1. R7.1 WHEN a user registers THE SYSTEM SHALL create a welcome notification. WHEN a card is assigned to another user or another user's card receives a comment THE SYSTEM SHALL notify the assignee.
2. R7.2 WHEN a user calls `GET /api/notifications?page=&per_page=` THE SYSTEM SHALL return that page plus `meta` with `page`, `per_page`, `total`, `unread_count`. IF `per_page` is outside 1..100 THEN respond 400.
3. R7.3 WHEN the owner of a notification patches `/read` THE SYSTEM SHALL mark it read. A notification of another user SHALL return 404.
4. R7.4 WHILE a user is logged in THE SYSTEM SHALL poll `GET /api/notifications` every 30 seconds and the header bell SHALL show the unread count.

### R8. Search and My Tasks
**User story:** As a board member, I want to find my cards, so that I can focus.
1. R8.1 WHEN the user types in the search box THE SYSTEM SHALL wait 300 ms after the last keystroke before calling `GET /api/cards?search=`.
2. R8.2 THE SYSTEM SHALL support filters `label`, `due_from`, `due_to`, and `assignee=me`. IF `assignee` is any other value THEN respond 400.
3. R8.3 WHEN the user opens `/my-tasks` THE SYSTEM SHALL list cards assigned to them, grouped by board name.

### R9. Analytics
**User story:** As a board administrator, I want board metrics, so that I can monitor progress.
1. R9.1 WHEN the owner calls `GET /api/boards/<id>/analytics` THE SYSTEM SHALL return cards per column, computed with SQLAlchemy joins and `GROUP BY`.
2. R9.2 THE SYSTEM SHALL return `completed_this_week`, the count of cards completed in the last 7 days.
3. R9.3 THE SYSTEM SHALL return member activity (comments and cards created per user).
4. R9.4 IF another user requests the analytics THEN respond 403.

### R10. Profile
**User story:** As a user, I want to edit my profile, so that my details stay correct.
1. R10.1 WHEN a user calls `GET /api/users/me` THE SYSTEM SHALL return the profile without password data.
2. R10.2 WHEN a user patches `name` or `email` THE SYSTEM SHALL update them. IF the email belongs to another user THEN respond 409.
3. R10.3 IF the body contains `password` or any other unknown field THEN respond 400, so the password cannot change through this endpoint.
4. R10.4 THE `/profile` page SHALL pre-populate the form from AuthContext, show a success toast, and show an inline error on failure.

## 4. Non-functional requirements

- **NFR1 Performance.** Target: p95 of API requests is under 300 ms on the deployed instance with 100 boards for one user. **Acceptance check:** run a recorded latency sample against the deployed API and verify the p95 is below 300 ms. This remains unverified until deployment; see E5 in `tasks.md`.
- **NFR2 Security.** Passwords are stored only as salted hashes. No secret is committed. `JWT_SECRET_KEY` must be set in production or start-up fails. CORS allows only configured origins. **Acceptance check:** inspect the password storage path and configuration, verify production rejects the development secret, and scan tracked files for credentials.
- **NFR3 Reliability.** A moved card keeps its position after reload. Every API failure is JSON in the envelope, never a traceback. **Acceptance check:** the card movement E2E reload assertion passes, and API error tests assert JSON envelopes without traceback content.
- **NFR4 Responsive and accessible.** Pages are usable at 390 px width without clipped content. Forms have labels, buttons have visible focus, and the modal is a `role="dialog"`. **Acceptance check:** the 390 px Playwright checks report no horizontal overflow; inspect form labels, focus styles, and dialog role.
- **NFR5 Testability.** Backend and frontend automated suites pass. The Playwright suite passes with no `waitForTimeout`. **Acceptance check:** run `python -m pytest -v` from `backend/`, `npm test` from `frontend/`, and `npx playwright test` from `frontend/`; confirm the E2E sources contain no `waitForTimeout`.

## 5. Deployment requirements

- **R11.1** `GET /api/health` returns 200 `{ "data": { "status": "ok" } }`.
- **R11.2** `flask db upgrade` creates the schema on an empty PostgreSQL database.
- **R11.3** The Flask API and the Next.js app are reachable on public URLs. Submission target: Vercel (frontend and API) with Neon PostgreSQL. A VPS deployment (`docs/DEPLOYMENT.md`) follows later with no code changes.
