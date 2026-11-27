# Development Guide

## Steering summary
- `guidelines/backend.md`: blueprint layout, thin handlers, Marshmallow, envelope, `@token_required`, ownership in services, typed exceptions, FLOAT order, env config.
- `guidelines/database.md`: table naming, required columns, soft delete, types, relationships, indexes, migrations.
- `guidelines/frontend.md`: Server vs Client Components, props interfaces, logic in hooks, `apiClient`, `useErrorHandler`, optimistic revert, Tailwind and shared base components, naming, auth cookie, test ids.
- `.kiro/steering/product.md` and `tech.md` point Kiro at these files.

## Workflow used
1. Spec: `specs/requirements.md` → `design.md` → `tasks.md`, refinements logged in `specs/CHANGELOG.md`.
2. Generate one task at a time with the relevant guideline loaded (`#backend`, `#database`, `#frontend`).
3. Review the diff against the guideline, rule by rule. Record findings in `docs/VIOLATION_REPORT.md`.
4. Send one refinement prompt per finding: file and function, guideline section, exact fix.
5. Test: `pytest -v` (includes `tests/test_guidelines.py`), `npm test`, `npx playwright test`.

## Add a Flask blueprint
1. Create `backend/app/blueprints/<feature>/` with empty `__init__.py`, `routes.py`, `service.py`, `schema.py`.
2. `routes.py`: `<feature>_bp = Blueprint("<feature>", __name__)`; every handler decorated with `@token_required`, at most 5 lines, returns `{"data": ...}`.
3. `service.py`: ownership via `app/access.py`, raise exceptions from `app/exceptions.py`.
4. Register it in `app/blueprints/__init__.py` and add the feature to `FEATURES` in `tests/test_guidelines.py`.
5. Model changes: `flask db migrate -m "..."`, review, `flask db upgrade`.

## Add a Next.js page
1. `frontend/app/<route>/page.tsx`. Keep it a Server Component and load data with `serverApi()` from `lib/serverApi.ts`.
2. Put interactivity in a `"use client"` component under `components/<feature>/`; HTTP through `apiClient`, errors through `useErrorHandler`.
3. Use `BaseButton`, `BaseBadge`, `BaseModal`. Add `data-testid` where there is no accessible role.
4. Add the route to the Header nav if needed; `proxy.ts` already protects it.

## Reproduce the guideline comparison
Kiro chat, Supervised mode. Prompt: "Create a Flask endpoint for creating a comment on a card."
1. Run without any guideline referenced; save as Version A.
2. Run again starting with `#backend #database`; save as Version B.
3. Score both on: three-file blueprint, `@token_required`, handler ≤ 5 lines, Marshmallow load, `{ data }` envelope, typed exception, UUID/timestamps. Add the table to `docs/VIOLATION_REPORT.md`.
