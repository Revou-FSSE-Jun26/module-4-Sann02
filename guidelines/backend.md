---
inclusion: fileMatch
fileMatchPattern: "backend/app/blueprints/**/*"
---

# Backend Guidelines (Flask + SQLAlchemy + Marshmallow)

Scope: HTTP layer and services only. Table and column rules live in `database.md`, UI rules in `frontend.md`. Each guideline has **Rule**, **Rationale**, **Example**. Rules marked (CI) are enforced by `backend/tests/test_guidelines.py`.

## B1. One Blueprint per feature, three files each (CI)

**Rule:** Every feature lives in `app/blueprints/<feature>/` with exactly `routes.py`, `service.py`, `schema.py`. The package `__init__.py` stays empty. Blueprints are registered only in `app/blueprints/__init__.py`.
**Rationale:** The agent always knows where code goes, and an empty `__init__.py` prevents circular imports between features (auth imports users, users imports auth).
**Example:** `app/blueprints/cards/{routes,service,schema}.py`; the eight features are auth, boards, columns, cards, comments, notifications, analytics, users.

## B2. Thin route handlers (CI)

**Rule:** A route handler body is at most 5 lines: load a schema, call one service function, return the envelope. No `db.session`, no queries, no loops, no `try/except`.
**Rationale:** Logic in `service.py` is unit-testable without an HTTP request and reusable by other routes.
**Example:**
```python
@cards_bp.patch("/api/cards/<uuid:card_id>/position")
@token_required
def move_card(card_id):
    data = CardPositionSchema().load(request.get_json(silent=True) or {})
    return {"data": service.reposition_card(g.current_user, card_id, data)}, 200
```

## B3. Validate every body and query string with Marshmallow (CI-adjacent)

**Rule:** Input goes through a schema `load()` before any service call. Schemas reject unknown fields (Marshmallow default `RAISE`). Output goes through a schema `dump()`; no hand-built dicts of model attributes.
**Rationale:** Bad input never reaches the database, and an undeclared field such as `password_hash` can never leak. Rejecting unknown fields is also how `PATCH /api/users/me` refuses a password change.
**Example:** `CardPositionSchema` requires `column_id` (UUID) and `order` (float greater than 0). `UserUpdateSchema` declares only `name` and `email`.

## B4. Response envelope (CI)

**Rule:** Success is `{ "data": ... }` (plus `"meta"` for pagination). Failure is `{ "error": "message" }` or, for validation, `{ "error": { "field": "message" } }`. Never a bare list, bare object, or HTML.
**Rationale:** The frontend `apiClient` parses every response one way.
**Example:** `GET /api/notifications?page=2&per_page=2` returns `{ "data": [...], "meta": { "page": 2, "per_page": 2, "total": 5, "unread_count": 5 } }`.

## B5. `@token_required` on every route except register and login (CI)

**Rule:** All routes carry `@token_required` (from `blueprints/auth/decorators.py`) except `POST /api/auth/register`, `POST /api/auth/login`, and `GET /api/health`. The decorator sets `g.current_user`; services receive the user as an argument.
**Rationale:** One missing decorator is an open endpoint. A single decorator keeps the 401 shape identical everywhere.
**Example:** `GET /api/boards` without a header returns `401 { "error": "Unauthorized" }` before the handler runs.

## B6. Ownership checks live in the service

**Rule:** Services fetch resources through `app/access.py` (`get_owned_board`, `get_owned_column`, `get_owned_card`). A missing or soft-deleted row raises a `*NotFoundException` (404). A row on another user's board raises `UnauthorizedBoardAccessError` (403). Comment edit/delete also requires authorship (`NotOwnerError`, 403).
**Rationale:** One place decides who can touch what, so no route forgets the check.
**Example:** User B calling `POST /api/cards/<A's card>/comments` gets 403; an unknown card id gets 404.

## B7. Typed exceptions and one global handler

**Rule:** Services raise subclasses of `AppException` from `app/exceptions.py`. `app/errors.py` maps them to `{ "error": message }` plus the status code and logs a JSON line (`level`, `endpoint`, `error_type`, `status`, `user_id`). A traceback never reaches the client.
**Rationale:** Changing a status mapping is a one-line edit, and clients always receive JSON.
**Example:** `raise CardNotFoundException()` becomes `404 { "error": "Card not found" }`.

## B8. FLOAT order strategy for columns and cards

**Rule:** New items get `max(order) + ORDER_STEP` (1024.0). A move sends the target `order` (for example the midpoint of the two neighbours); the server stores it as is and does not renumber siblings. The schema rejects `order <= 0`.
**Rationale:** One row is written per move, so concurrent moves rarely conflict. Integer reindexing rewrites every sibling.
**Example:** Between cards at 1024.0 and 2048.0 the client sends 1536.0.

## B9. Secrets and configuration from the environment

**Rule:** `DATABASE_URL`, `JWT_SECRET_KEY`, `CORS_ORIGINS` come from environment variables read in `app/config.py`. Production start-up fails if `JWT_SECRET_KEY` is the development default. JWTs always carry an expiry.
**Rationale:** Secrets in code end up in Git history.
**Example:** `Config.validate()` raises `RuntimeError` when `FLASK_ENV=production` and the default secret is in use.
