# RevoTask API

Base URL: `http://localhost:5000` locally, `https://api.<domain>` in production. Every response is `{ "data": ... }` or `{ "error": ... }`. "Auth" means `Authorization: Bearer <token>` from login; without it the API returns `401 { "error": "Unauthorized" }`. IDs are UUIDs.

## Health
- `GET /api/health` (no auth) → `200 { "data": { "status": "ok" } }`

## auth
- `POST /api/auth/register` (no auth) body `{ "name", "email", "password" (min 8) }` → `201 { "data": { id, name, email, created_at } }`. 400 field errors, 409 email taken.
- `POST /api/auth/login` (no auth) body `{ "email", "password" }` → `200 { "data": { token, token_type: "Bearer", expires_in, user } }`. 401 `Invalid email or password`.

## users
- `GET /api/users/me` → user (no password data).
- `PATCH /api/users/me` body `{ "name"?, "email"? }` → user. Any other key (e.g. `password`) → 400. Email taken → 409.

## boards
- `POST /api/boards` `{ "name" }` → 201 board.
- `GET /api/boards` → the caller's boards, newest first.
- `GET /api/boards/<id>` → `{ id, name, owner_id, columns: [{ id, name, order, cards: [...] }] }`, ordered by `order`. 403 other user, 404 missing.
- `PATCH /api/boards/<id>` `{ "name" }` → board.
- `DELETE /api/boards/<id>` → `{ "deleted": id }` (soft delete with its columns and cards).

## columns
- `POST /api/boards/<id>/columns` `{ "name" }` → 201 column, `order = max + 1024`.
- `PATCH /api/columns/<id>` `{ "name" }` → column.
- `DELETE /api/columns/<id>` → `{ "deleted": id }`.
- `PATCH /api/boards/<id>/columns/reorder` `{ "column_id": uuid, "order": float > 0 }` → ordered columns.

## cards
- `POST /api/columns/<id>/cards` `{ "title", "description"?, "label"?, "due_date"? (YYYY-MM-DD), "assignee_id"? }` → 201 card. Default assignee is the creator.
- `GET /api/cards?assignee=me&search=&label=&due_from=&due_to=` → cards with `board_id`, `board_name`, `column_name`.
- `PATCH /api/cards/<id>` any of the create fields → card.
- `DELETE /api/cards/<id>` → `{ "deleted": id }`.
- `PATCH /api/cards/<id>/position` (`CardPositionSchema`) `{ "column_id": uuid, "order": float > 0 }` → card. Moving into a column named "Done" sets `completed_at`. Column on another board → 403.

## comments
- `POST /api/cards/<id>/comments` `{ "content" }` → 201 comment `{ id, card_id, author_id, author_name, content, created_at, updated_at }`. 400 missing/blank content, 401 no token, 403 another user's card, 404 unknown card.
- `GET /api/cards/<id>/comments` → comments, oldest first.
- `PATCH /api/comments/<id>` `{ "content" }` → comment with new `updated_at`. Not the author → 403.
- `DELETE /api/comments/<id>` → `{ "deleted": id }`. Not the author → 403.

## notifications
- `GET /api/notifications?page=1&per_page=20` → `{ "data": [ { id, message, is_read, card_id, created_at } ], "meta": { page, per_page, total, unread_count } }`. `per_page` 1–100.
- `PATCH /api/notifications/<id>/read` → notification. Another user's → 404.

## analytics
- `GET /api/boards/<id>/analytics` → `{ cards_per_column: [{ column_id, column_name, card_count }], total_cards, completed_this_week, member_activity: [{ user_id, name, comments, cards_created }] }`.
