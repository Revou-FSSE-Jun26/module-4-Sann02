# RevoTask

RevoTask is a Trello-like task management app built through a spec-driven, AI-assisted workflow. Users create boards, organise work into columns, move cards by drag and drop (FLOAT ordering), discuss cards in comments, track assigned tasks, search cards, and get notified.

**Problem statement:** Small teams need a shared view of work that makes task ownership and progress visible. RevoTask provides boards, workflow columns, and cards with assignment, discussion, search, and notifications in one place.

The assignment implementation is the Next.js frontend and Flask API with PostgreSQL. Vercel and Neon are the documented submission targets; deployment is not verified in this repository. The VPS deployment ([docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)) is planned.

**Live URLs:** frontend `https://<your-domain>` · API `https://api.<your-domain>` (fill in after deployment)

## Repository layout

| Path | Contents |
|---|---|
| `specs/` | `requirements.md`, `design.md`, `tasks.md`, `CHANGELOG.md` (delivery scope) plus domain folders `00-overview` to `13-account-erasure` (long-term product spec) |
| `guidelines/` | `backend.md`, `database.md`, `frontend.md` (rule, rationale, example) |
| `backend/` | Flask API: `app/blueprints/<feature>/{routes,service,schema}.py`, `app/models/`, `migrations/`, `tests/` |
| `frontend/` | Next.js app: `app/`, `components/shared/`, `hooks/`, `lib/`, `__tests__/`, `e2e/`, `playwright-report/` |
| `deploy/` | nginx and systemd files for the VPS |
| `docs/` | API reference, deployment, user guide, development guide, violation report, screenshots, Postman collection |
| `server/`, `web/`, `shared/` | Separate TypeScript Express/Vite workspaces with root npm scripts; not the Flask + Next.js assignment implementation |

## Project brief

- **Overview:** Trello-style boards → columns → cards with comments, drag and drop, notifications, search, analytics.
- **User roles:** visitor (register/login only), board member (manages own boards, cards, comments), board administrator (the board owner: also deletes board/columns and reads analytics). Full role table in [specs/requirements.md](specs/requirements.md#1-project-brief).
- **Core features:** listed below.
- **Tech stack:** listed below.
- **Non-functional requirements:** target p95 API latency under 300 ms; password and secret handling; persisted card positions; 390 px usability; automated testability (NFR1–NFR5 in `specs/requirements.md`). NFR1 has not been measured against a deployed instance.

## AI workflow summary

1. **Project brief.** Written with the five sections from the module (context, roles, features with scope boundary, stack, measurable NFRs), now section 1 of `specs/requirements.md`.
2. **Specs with Kiro.** Kiro generated requirements, design, and tasks from the brief. Each draft was reviewed on completeness, clarity, testability, and feasibility, then fixed with targeted prompts (file + section + problem + exact output). Every round is in [specs/CHANGELOG.md](specs/CHANGELOG.md) with before/after entries. The final pass checked traceability: every criterion maps to a route or page in `design.md` sections 3 and 4, and every route and page has a task in `tasks.md`.
3. **Steering guidelines.** `guidelines/*.md` were written before code generation and referenced from `.kiro/steering/tech.md`, so Kiro loads them on every request. Each rule is a pass/fail check; backend and database rules are enforced in CI by `backend/tests/test_guidelines.py`.
4. **Code generation and review.** Code was generated one stage at a time in dependency order: models → migration → auth → feature blueprints → `apiClient`/AuthContext → pages → hooks. After each stage the diff was reviewed rule by rule against the guidelines.
5. **Violations.** Each finding was recorded with guideline, file, and fix in [docs/VIOLATION_REPORT.md](docs/VIOLATION_REPORT.md) (7 violations, plus a before/after measurement table), then fixed with a one-finding refinement prompt.
6. **Tests and docs with Kiro CLI.** `kiro-cli chat` with `/context add` on the service files generated pytest suites that name every scenario (201/400/401/403 for comments). The suites were scored on coverage, assertion quality, and independence. The Playwright suite and the docs in `docs/` were generated, then corrected against the real routes.

## Features implemented

- JWT authentication (register with hashed password, login with expiring token), protected API routes and protected pages (`proxy.ts` redirect to `/login`)
- Board CRUD, column CRUD and FLOAT reorder, card CRUD
- Native HTML5 drag and drop with optimistic update and revert on API error; position persists after reload; touch fallback via the card modal's Column select
- Comments: add, edit (owner only, shows "(edited)"), delete
- Notifications polled every 30 s with an unread badge on the bell, paginated API, mark as read
- Card search with 300 ms debounce and filters (label, due-date range, assigned to me)
- My Tasks grouped by board, profile update (name and email only)
- Per-board analytics via SQLAlchemy joins: cards per column, completed this week, member activity
- Shared `BaseButton`, `BaseBadge`, `BaseModal`; toast errors via `useErrorHandler`; `ErrorBoundary`
- Playwright E2E suite: 4 auth scenarios plus the Kanban journey with drag and reload persistence

## Technologies

Next.js 16, React 19, TypeScript, Tailwind CSS 4, react-hot-toast, Vitest + React Testing Library, Playwright · Flask 3, SQLAlchemy 2, Flask-Migrate, Flask-JWT-Extended, Flask-CORS, Marshmallow, python-dotenv, Gunicorn · PostgreSQL (Neon) · Vercel for deployment, VPS (Ubuntu, nginx, systemd, Let's Encrypt) planned · Kiro and Kiro CLI as the AI tools.

Deployment target: Vercel frontend and API (`backend/api/index.py` + `backend/vercel.json`) with Neon PostgreSQL. No public deployment URL or live-service verification is recorded yet. The VPS setup (`deploy/`, `docs/DEPLOYMENT.md`) is also documented for later use.

## Run locally

Requires Python 3.12+, Node.js 20+, PostgreSQL 16+.

### Flask API
```bash
git clone <repo-url> && cd Revotask/backend
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # edit DATABASE_URL and JWT_SECRET_KEY
createdb revotask               # or: psql -U postgres -c "CREATE DATABASE revotask"
flask db upgrade
flask run                       # http://localhost:5000/api/health
```

### Next.js app
```bash
cd ../frontend
npm install
cp .env.example .env.local      # NEXT_PUBLIC_API_BASE_URL and API_BASE_URL = http://localhost:5000
npm run dev                     # http://localhost:3000
```

## Run the tests

| Layer | Command | Where | Verification in this audit |
|---|---|---|---|
| pytest unit + API e2e + guideline checks | `python -m pytest -q` | `backend/` | 88 passed |
| React Testing Library | `npm test` | `frontend/` | 19 passed (with normal filesystem access; sandboxed run hit Windows `EPERM` resolving Vite) |
| Vitest workspaces | `npm test` | repository root | Could not start: Windows `EPERM` resolving `node_modules/vitest/dist/spy.js` |
| Playwright E2E | `npx playwright test` | `frontend/` | Not run in this audit |

Playwright:
```bash
cd frontend
npx playwright install                         # download browsers once
npx playwright test                            # local: starts `npm run dev` if nothing runs on :3000
BASE_URL=https://<your-domain> npx playwright test   # against the live site
# PowerShell: $env:BASE_URL="https://<your-domain>"; npx playwright test
npx playwright show-report                     # open the HTML report
```
If `playwright install` cannot download browsers, set `PW_CHANNEL=msedge` (or `chrome`) to use an installed browser. The committed `frontend/playwright-report/` is from the local run; replace it with the run against the live URL after deployment. The suite contains no `waitForTimeout`.

## Screenshots

Captured from the local production build (`next build && next start`) against Flask + PostgreSQL. Replace with live-URL captures and add the Postman and live Playwright report screenshots after deployment.

| Page | Screenshot |
|---|---|
| Register | ![Register](docs/screenshots/register.png) |
| Login | ![Login](docs/screenshots/login.png) |
| Dashboard | ![Dashboard](docs/screenshots/dashboard.png) |
| Board Detail (card "Design hero" dragged to In Progress) | ![Board](docs/screenshots/board-detail.png) |
| Card Detail Modal with comments | ![Modal](docs/screenshots/card-modal.png) |
| Notification bell with unread count | ![Bell](docs/screenshots/notification-bell.png) |
| Search | ![Search](docs/screenshots/search.png) |
| My Tasks | ![My Tasks](docs/screenshots/my-tasks.png) |
| Profile | ![Profile](docs/screenshots/profile.png) |
| Mobile 390 px: dashboard, board, modal | ![m1](docs/screenshots/mobile-dashboard.png) ![m2](docs/screenshots/mobile-board.png) ![m3](docs/screenshots/mobile-card-modal.png) |
| Postman, 8 blueprints on the public URL | `docs/screenshots/postman.png` (add after deployment) |
| Playwright report against the live URL | `docs/screenshots/playwright-report.png` (add after deployment) |

## Documentation

[API](docs/API.md) · [Deployment](docs/DEPLOYMENT.md) · [User guide](docs/USER_GUIDE.md) · [Development](docs/DEVELOPMENT.md) · [Violation report](docs/VIOLATION_REPORT.md)
