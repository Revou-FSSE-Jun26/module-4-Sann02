# RevoTask Design (Assignment Scope)

Implements `requirements.md`. Backend in `backend/`, frontend in `frontend/`. Rules the code follows are in `guidelines/`.

## 1. Architecture

```
Browser ──HTTPS──> Next.js (App Router, Server + Client Components)
                      │  apiClient: API_BASE_URL (server) / NEXT_PUBLIC_API_BASE_URL (browser)
                      ▼
                   Flask API (Gunicorn)  ── SQLAlchemy ──> PostgreSQL
```

- Stateless JWT authentication (Flask-JWT-Extended, HS256, expiry from `JWT_EXPIRES_HOURS`, default 12 h).
- Request flow: route (thin) → Marshmallow schema `load` → service → SQLAlchemy → schema `dump` → `{ "data": ... }`.
- Errors: services raise `AppException` subclasses; one global handler returns `{ "error": ... }` with the status code.
- Notifications use HTTP polling (30 s). No WebSockets.

## 2. Data model (PostgreSQL, SQLAlchemy)

Every table inherits `BaseModel`: `id` UUID primary key, `created_at`, `updated_at`, nullable `deleted_at`.

```python
class User(BaseModel):          # users
    email = db.Column(db.String(255), unique=True, nullable=False)
    name = db.Column(db.String(100), nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)   # werkzeug.security, never plaintext

class Board(BaseModel):         # boards
    name = db.Column(db.String(255), nullable=False)
    owner_id = db.Column(db.Uuid, db.ForeignKey("users.id"), nullable=False)

class BoardColumn(BaseModel):   # board_columns
    name = db.Column(db.String(255), nullable=False)
    order = db.Column(db.Float, nullable=False)
    board_id = db.Column(db.Uuid, db.ForeignKey("boards.id"), nullable=False)

class Card(BaseModel):          # cards
    title = db.Column(db.String(255), nullable=False)
    description = db.Column(db.Text)
    order = db.Column(db.Float, nullable=False)                  # FLOAT order strategy
    label = db.Column(db.String(50))
    due_date = db.Column(db.Date)
    completed_at = db.Column(db.DateTime)
    column_id = db.Column(db.Uuid, db.ForeignKey("board_columns.id"), nullable=False)
    creator_id = db.Column(db.Uuid, db.ForeignKey("users.id"), nullable=False)
    assignee_id = db.Column(db.Uuid, db.ForeignKey("users.id"))

class Comment(BaseModel):       # comments: content (Text), card_id, author_id
class Notification(BaseModel):  # notifications: message, is_read, user_id, card_id
```

`order` is the persisted FLOAT ordering column for both `BoardColumn` and `Card` (the assignment's “float order” field). It is named `order` in the SQLAlchemy model, migration, API payloads, schemas, and services; there is no separate `float_order` column.

Relationships: a User owns many Boards; a Board has many BoardColumns; a BoardColumn has many Cards; a Card belongs to one creator and optionally one assignee; a Card has many Comments and Notifications; a Comment belongs to one author; a Notification belongs to one recipient. The corresponding foreign keys are shown in the model listing. Soft-deleted boards and columns are excluded from active reads, and deletes stamp their descendants.

Why FLOAT order: a drag writes one row (the midpoint of the neighbours) and concurrent moves rarely conflict. Integer positions require renumbering every sibling. Trade-off: repeated halving eventually loses float precision; a rebalance job is a future task (see `tasks.md` T-future).

## 3. API contract (requirement → route → code)

All routes are under `backend/app/blueprints/<feature>/` (`routes.py`, `service.py`, `schema.py`). "Auth" = `@token_required`.

| Req | Method and path | Auth | Request | Success | Errors |
|---|---|---|---|---|---|
| R11.1 | `GET /api/health` | no | | 200 `{data:{status}}` | |
| R1.1–R1.3 | `POST /api/auth/register` | no | `name,email,password` | 201 user | 400, 409 |
| R2.1–R2.2 | `POST /api/auth/login` | no | `email,password` | 200 `{token,expires_in,user}` | 400, 401 |
| R3.1 | `POST /api/boards` | yes | `name` | 201 board | 400, 401 |
| R3.2 | `GET /api/boards` | yes | | 200 boards | 401 |
| R3.3 | `GET /api/boards/<id>` | yes | | 200 board + columns + cards | 401, 403, 404 |
| R3.4 | `PATCH /api/boards/<id>` | yes | `name` | 200 board | 400, 403, 404 |
| R3.5 | `DELETE /api/boards/<id>` | yes | | 200 `{deleted}` | 403, 404 |
| R4.1 | `POST /api/boards/<id>/columns` | yes | `name` | 201 column | 400, 403, 404 |
| R4.2 | `PATCH /api/columns/<id>` | yes | `name` | 200 column | 400, 403, 404 |
| R4.3 | `DELETE /api/columns/<id>` | yes | | 200 `{deleted}` | 403, 404 |
| R4.4 | `PATCH /api/boards/<id>/columns/reorder` | yes | `column_id, order>0` | 200 ordered columns | 400, 403, 404 |
| R5.1–R5.2 | `POST /api/columns/<id>/cards` | yes | `title,...` | 201 card | 400, 403, 404 |
| R5.3 | `PATCH /api/cards/<id>` | yes | any card field | 200 card | 400, 403, 404 |
| R5.4 | `DELETE /api/cards/<id>` | yes | | 200 `{deleted}` | 403, 404 |
| R5.5–R5.8 | `PATCH /api/cards/<id>/position` | yes | `CardPositionSchema`: `column_id` UUID, `order` float > 0 | 200 card | 400, 403, 404 |
| R8.1–R8.3 | `GET /api/cards?assignee=me&search=&label=&due_from=&due_to=` | yes | query | 200 cards with `board_name`, `column_name` | 400 |
| R6.1–R6.2 | `POST /api/cards/<id>/comments` | yes | `content` | 201 comment | 400, 401, 403, 404 |
| R6.5 | `GET /api/cards/<id>/comments` | yes | | 200 comments | 403, 404 |
| R6.3–R6.4 | `PATCH /api/comments/<id>` | yes | `content` | 200 comment | 400, 403, 404 |
| R6.4 | `DELETE /api/comments/<id>` | yes | | 200 `{deleted}` | 403, 404 |
| R7.2 | `GET /api/notifications?page&per_page` | yes | | 200 list + `meta` | 400 |
| R7.3 | `PATCH /api/notifications/<id>/read` | yes | | 200 notification | 404 |
| R9.1–R9.4 | `GET /api/boards/<id>/analytics` | yes | | 200 `{cards_per_column, total_cards, completed_this_week, member_activity}` | 403, 404 |
| R10.1 | `GET /api/users/me` | yes | | 200 user | 401 |
| R10.2–R10.3 | `PATCH /api/users/me` | yes | `name?, email?` | 200 user | 400, 409 |

Analytics computation (`blueprints/analytics/service.py`): `cards_per_column` is `BoardColumn LEFT JOIN Card GROUP BY column`; `completed_this_week` joins `Card` to `BoardColumn` filtered on `completed_at >= now - 7 days`; `member_activity` joins `Comment → Card → BoardColumn` and groups by author.

## 4. Frontend pages and components (requirement → page)

| Req | Route / file | Type | Data |
|---|---|---|---|
| R1 | `/register` → `app/register/page.tsx` + `components/auth/AuthForm.tsx` | Client form | `POST /api/auth/register` |
| R2 | `/login` → `app/login/page.tsx` + `AuthForm` | Client form | `POST /api/auth/login`, token to AuthContext and cookie |
| R2.4 | `proxy.ts` | Edge proxy | redirects to `/login` without the cookie |
| R3.2 | `/` → `app/page.tsx` | Server Component | `GET /api/boards` |
| R3.3, R4, R5 | `/boards/[id]` → `app/boards/[id]/page.tsx` + `components/board/BoardView.tsx` | Server page, Client board | `GET /api/boards/<id>` |
| R5.5–R5.6 | `hooks/useDragAndDrop.ts` | hook | native HTML5 DnD, optimistic update, revert |
| R6 | `components/card/CardDetailModal.tsx`, `CommentList.tsx` inside `components/shared/BaseModal.tsx` | Client | comments endpoints |
| R7.4 | `hooks/useNotifications.ts`, `components/NotificationBell.tsx` | hook + component | polls every 30 s |
| R8.1–R8.2 | `components/SearchBar.tsx` + `hooks/useDebouncedValue.ts` | Client | `GET /api/cards` |
| R8.3 | `/my-tasks` → `app/my-tasks/page.tsx` | Server Component | `GET /api/cards?assignee=me` |
| R10.4 | `/profile` → `app/profile/page.tsx` | Client form | `PATCH /api/users/me` |
| NFR3 | `hooks/useErrorHandler.ts`, `components/ErrorBoundary.tsx`, `lib/toast.ts` | | maps `ApiError` status to toasts |
| All | `lib/apiClient.ts`, `lib/errors.ts` | | typed fetch wrapper, `ApiError(statusCode, message)` |
| NFR4 | `components/shared/BaseButton.tsx`, `BaseBadge.tsx`, `BaseModal.tsx` | | variants primary/secondary/destructive |

Analytics (R9) has an API only in this release.

## 5. Error mapping

| Exception | Status |
|---|---|
| `ValidationFailed`, Marshmallow `ValidationError` | 400 |
| `InvalidCredentialsError`, missing/invalid/expired JWT | 401 |
| `UnauthorizedBoardAccessError`, `NotOwnerError` | 403 |
| `*NotFoundException` | 404 |
| `ConflictError` | 409 |
| anything else | 500 `{ "error": "Internal server error" }` |

Frontend `useErrorHandler`: 401 "Your session expired", 403 "You do not have access", 404 "This item no longer exists", 400/409 server message, 500 "Something went wrong", status 0 "Cannot reach the server".

## 6. Security decisions

- Passwords hashed with `werkzeug.security.generate_password_hash` (scrypt).
- The JWT is also kept in a non-HttpOnly cookie so Server Components can read it. Trade-off: readable by injected script. Mitigations: React escapes output, no `dangerouslySetInnerHTML`, SameSite=Lax. An HttpOnly cookie plus a Next.js route handler proxy is the hardening path.
- Login returns the same 401 message for unknown email and wrong password.
- CORS restricted to `CORS_ORIGINS`.

## 7. Deployment

Two supported targets, same code; only environment variables differ.

| Target | Frontend | API | Database | Files |
|---|---|---|---|---|
| Vercel (submission) | Vercel project, root `frontend/` | Vercel Python function: `backend/api/index.py`, every path rewritten to it by `backend/vercel.json` | Neon PostgreSQL. API uses the pooled host (`-pooler`); migrations run with the direct host | `backend/vercel.json`, `.vercelignore` |
| VPS (planned) | `next start` behind nginx | Gunicorn behind nginx, systemd | local or managed PostgreSQL | `deploy/`, `docs/DEPLOYMENT.md` |

Serverless note: idle Vercel instances are frozen, so `SQLALCHEMY_ENGINE_OPTIONS` sets `pool_pre_ping` and `pool_recycle=280` to drop stale connections. Migrations never run inside the function; they run once from a developer machine with `flask db upgrade`.
