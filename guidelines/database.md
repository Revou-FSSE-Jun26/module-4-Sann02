---
inclusion: fileMatch
fileMatchPattern: "backend/app/models/**/*"
---

# Database Guidelines (PostgreSQL + SQLAlchemy + Flask-Migrate)

Scope: tables, columns, types, relationships, migrations. HTTP rules live in `backend.md`. Rules marked (CI) are enforced by `backend/tests/test_guidelines.py`.

## D1. Plural snake_case tables, snake_case columns (CI)

**Rule:** `__tablename__` is plural lowercase snake_case. Columns and foreign keys are snake_case and foreign keys end in `_id`.
**Rationale:** Predictable names for queries and migrations; matches PostgreSQL convention.
**Example:** `users`, `boards`, `board_columns`, `cards`, `comments`, `notifications`; `column_id`, `assignee_id`.

## D2. Required columns on every model (CI)

**Rule:** Every model inherits `BaseModel` (`app/models/base.py`) which defines `id` (UUID primary key, `default=uuid.uuid4`), `created_at`, `updated_at` (`onupdate`), and nullable `deleted_at`. Timestamps are naive UTC from `utcnow()`.
**Rationale:** Uniform identity and audit data. UUIDs are not guessable like sequential integers.
**Example:** `class Card(BaseModel): __tablename__ = "cards"`.

## D3. Soft delete, filtered in services

**Rule:** Deleting sets `deleted_at`; rows are never removed by the API. Deleting a board or column also stamps its children. Every query and every ownership lookup filters `deleted_at IS NULL`. A read path never mutates ORM collections.
**Rationale:** Recoverable data, and one consistent rule for "is it gone".
**Example:** `DELETE /api/boards/<id>` stamps the board, its columns, and its cards; `GET /api/boards/<id>` then returns 404.

## D4. Types (CI for order and password)

**Rule:** Titles and names `db.String(255)` (or the shorter length in the schema); long text (`description`, `comments.content`) `db.Text`; dates `db.Date`; `order` is `db.Float`; passwords are stored only as `password_hash = db.String(255)`.
**Rationale:** FLOAT order allows insertion between two neighbours without renumbering. A plaintext `password` column is a security failure.
**Example:** `order = db.Column(db.Float, nullable=False)` on `cards` and `board_columns`; `User.set_password()` uses `werkzeug.security.generate_password_hash`.

## D5. Relationships declare both sides

**Rule:** Use `db.relationship()` with an explicit `backref=db.backref(name, lazy="select")` and an explicit `lazy`. Ordered children set `order_by`.
**Rationale:** Navigation works in both directions and loading is intentional.
**Example:** `BoardColumn.board` with backref `Board.columns` ordered by `BoardColumn.order`.

## D6. Indexes on foreign keys and lookup columns

**Rule:** Foreign keys that are filtered on (`owner_id`, `board_id`, `column_id`, `card_id`, `assignee_id`, `user_id`) and `users.email` carry `index=True`.
**Rationale:** Board detail, My Tasks, comments and notifications all filter by these columns.
**Example:** `column_id = db.Column(db.Uuid, db.ForeignKey("board_columns.id"), nullable=False, index=True)`.

## D7. Schema changes only through Flask-Migrate

**Rule:** Change models, run `flask db migrate -m "<message>"`, review the generated file, commit it, apply with `flask db upgrade`. Never `db.create_all()` outside tests. The connection string must be `postgresql://...` (normalised to `postgresql+psycopg2://` in `config.py`) and add `?sslmode=require` for managed databases.
**Rationale:** Production schema is reproducible and reviewable.
**Example:** `backend/migrations/versions/*_initial_schema.py`.
