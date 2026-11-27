# Guideline Violation Report

Violations found while reviewing AI-generated code for this release. Each entry names the guideline, the violation, how it was found, and the fix. All fixes are in the current code and the listed check passes.

| # | Guideline | File | Violation | How found | Fix |
|---|---|---|---|---|---|
| V1 | `frontend.md` F5 (errors reach the user through `useErrorHandler`, one wording per status) | `frontend/hooks/useErrorHandler.ts` | Every 401 was mapped to "Your session expired. Please log in again.", so a wrong password on `/login` showed a misleading message. | Playwright `auth.spec.ts` "invalid credentials" failed: expected "Invalid email or password". | A 401 carrying the login message passes the server text through. Unit test added in `frontend/__tests__/components.test.tsx`. |
| V2 | `database.md` D3 (a read path never mutates ORM collections) | `backend/app/blueprints/boards/service.py` `get_board_detail` | The generated code assigned `column.cards = [filtered list]` on live ORM objects, then called `db.session.rollback()` to hide the change. A later flush could have orphaned soft-deleted cards. | Code review against D3. | Build plain dicts of active columns and cards and dump them through `BoardDetailSchema`; no ORM mutation, no rollback. |
| V3 | `frontend.md` F9 (auth state lives in AuthContext) | `frontend/components/auth/AuthForm.tsx` | The form called `clearTokenCookie()` directly and had a dead `onClick={() => void logout}` on the link. The cookie was cleared but AuthContext still held the user, so the header showed a logged-in user on `/login`. | Code review plus the E2E failure snapshot (header visible on `/login`). | Added `clearSession()` to AuthContext and call it from the form; removed the dead handler. |
| V4 | `backend.md` B1 (`__init__.py` stays empty) | `backend/app/blueprints/auth/__init__.py`, `users/__init__.py` | The first draft re-exported `auth_bp` and `users_bp` from the package `__init__.py`. Importing `auth.decorators` from `users.routes` would execute `auth.routes`, which imports `users.schema`: a circular import. | Review against B1 before the first test run. | Emptied every blueprint `__init__.py`; registration happens only in `app/blueprints/__init__.py`. Enforced by `test_blueprint_has_three_files` plus import of every route module in the suite. |
| V5 | `backend.md` B3 (output goes through a schema `dump()`, no hand-built dicts) | `backend/app/blueprints/cards/service.py` `_list_item` | Card search results were built with `CardSchema().dump()` then extra keys added by hand, bypassing `CardListItemSchema`. | Code review against B3. | Dump through `CardListItemSchema`, then attach the joined board and column names. |
| V6 | `frontend.md` F7 (mobile first, no cut-off content) and NFR4 | `frontend/components/shared/BaseModal.tsx` | The modal was a bottom sheet anchored to the bottom edge. In the 390 px screenshot only the card title was visible above the fold. | Screenshot review (`docs/screenshots/mobile-card-modal.png`, first capture). | Center the dialog at every width, `max-h-[90vh]`, scroll inside. Measured: dialog spans y 33–631 px of a 664 px viewport, page `scrollWidth` 390. |
| V7 | `database.md` D7 (connection string normalised in `config.py`) | `backend/app/config.py` | `postgresql://` URLs made SQLAlchemy 2.1 load the psycopg 3 driver, which is not installed: `ModuleNotFoundError: No module named 'psycopg'` on `flask db migrate`. | Running `flask db migrate` against local PostgreSQL. | `normalize_database_url` rewrites `postgres://` and `postgresql://` to `postgresql+psycopg2://`. |

## Before / after measurement of guidelines

Measurement: the mechanical checks in `backend/tests/test_guidelines.py` (35 checks: three-file structure, `@token_required`, thin handlers, envelope, required columns, FLOAT order, hashed password) plus the frontend checks in the table below.

| Check | First draft (before review against guidelines) | After applying guidelines |
|---|---|---|
| Blueprint `__init__.py` empty (B1) | 6 of 8 | 8 of 8 |
| Read paths free of ORM mutation (D3) | board detail failed | pass |
| Output via schema `dump()` (B3) | card list failed | pass |
| `test_guidelines.py` | not yet written | 35 / 35 pass |
| Auth state only through AuthContext (F9) | 1 direct cookie write in a component | 0 |
| Error message per status (F5) | login 401 wrong | correct, unit-tested |
| Mobile modal fits 390 px (F7) | no | yes |
| Playwright suite | 1 / 6 passed | 6 / 6 passed |

For the module's Kiro stress test (same prompt with and without `#backend` loaded), see `docs/DEVELOPMENT.md` section "Reproduce the guideline comparison"; record your own run there.
