# RevoTask Implementation Plan (Assignment Scope)

Order rule: models → migration → auth → feature routes → frontend infrastructure → pages → hooks → tests → deployment. A task depends on every task above it unless noted. `[x]` means implemented and covered by the listed file.

## Phase A: Specification and guidelines
- [x] A1. Write `requirements.md`, `design.md`, `tasks.md`, `CHANGELOG.md` (_Requirements: all_) → `specs/`
- [x] A2. Write `guidelines/backend.md`, `database.md`, `frontend.md` before generating code (_NFR5_) → `guidelines/`

## Phase B: Backend
- [x] B1. App factory, config, extensions, health route (_R11.1, NFR2_) → `backend/app/__init__.py`, `config.py`, `extensions.py`
- [x] B2. Exceptions and global error handlers (_NFR3_) → `app/exceptions.py`, `app/errors.py`
- [x] B3. Models User, Board, BoardColumn, Card (FLOAT order), Comment, Notification with UUID, timestamps, soft delete (_R1–R10_) → `app/models/`
- [x] B4. Initial migration, verified with `flask db upgrade` on PostgreSQL (_R11.2_) → `backend/migrations/`
- [x] B5. Auth blueprint and `@token_required` (_R1.1–R1.3, R2.1–R2.3_) → `blueprints/auth/`
- [x] B6. Users blueprint (_R10.1–R10.3_) → `blueprints/users/`
- [x] B7. Ownership helpers (_R3.6_) → `app/access.py`
- [x] B8. Boards blueprint (_R3.1–R3.6_) → `blueprints/boards/`
- [x] B9. Columns blueprint incl. reorder (_R4.1–R4.4_) → `blueprints/columns/`
- [x] B10. Notifications blueprint, depends on B3 (_R7.1–R7.3_) → `blueprints/notifications/`
- [x] B11. Cards blueprint incl. position, list/search (_R5.1–R5.8, R8.1–R8.2_), depends on B8–B10 → `blueprints/cards/`
- [x] B12. Comments blueprint (_R6.1–R6.5_), depends on B11 → `blueprints/comments/`
- [x] B13. Analytics blueprint with SQLAlchemy joins (_R9.1–R9.4_) → `blueprints/analytics/`

## Phase C: Backend tests
- [x] C1. Fixtures with isolated in-memory DB → `backend/tests/conftest.py`
- [x] C2. Auth, users, health tests (_R1, R2, R10_) → `tests/test_auth_users.py`
- [x] C3. Boards, columns, cards, position, search, due-date filters, empty rename (_R3–R5, R8_) → `tests/test_boards_columns_cards.py`
- [x] C4. Comments tests 201/400/401/403 (_R6_) → `tests/test_comments.py`
- [x] C5. Notifications (assignment and comment triggers) and analytics tests (_R7, R9_) → `tests/test_notifications_analytics.py`
- [x] C6. Guideline checks (_backend.md, database.md_) → `tests/test_guidelines.py`

## Phase D: Frontend
- [x] D1. `lib/errors.ts`, `lib/apiClient.ts`, `lib/toast.ts`, `lib/types.ts`, `lib/session.ts`, `lib/serverApi.ts` (_NFR3_)
- [x] D2. `context/AuthContext.tsx`, `proxy.ts` (_R2.4, R2.5_), depends on D1
- [x] D3. `components/shared/BaseButton`, `BaseBadge`, `BaseModal` (_NFR4_)
- [x] D4. `hooks/useErrorHandler.ts`, `components/ErrorBoundary.tsx`, `app/layout.tsx` with `<Toaster />` (_NFR3_)
- [x] D5. `/register`, `/login` (_R1.3, R2_), depends on D2–D4
- [x] D6. Dashboard `/` (_R3.2_)
- [x] D7. Board Detail `/boards/[id]`, `BoardView`, `ColumnHeader`, `CardItem`, `AddCardForm` (_R3.3, R4, R5.1–R5.4_)
- [x] D8. `hooks/useDragAndDrop.ts` (_R5.5–R5.7_), depends on B11 and D7
- [x] D9. `CardDetailModal`, `CommentList` (_R6, R5.9_), depends on D3, D7
- [x] D10. `hooks/useNotifications.ts`, `NotificationBell` (_R7.4_)
- [x] D11. `SearchBar` with 300 ms debounce (_R8.1–R8.2_)
- [x] D12. `/my-tasks` (_R8.3_), `/profile` (_R10.4_)

## Phase E: End-to-end tests
- [x] E0. Vitest + React Testing Library: components, FLOAT `computeOrder`, error mapping → `frontend/__tests__/components.test.tsx`; drag revert (R5.6), 30 s polling (R7.4), 300 ms debounce (R8.1), Column select (R5.9), "(edited)" (R6.5), profile toast and inline error (R10.4) → `frontend/__tests__/behaviour.test.tsx`
- [x] E1. Playwright config with `BASE_URL` override and a `mobile-390` project (_NFR4, NFR5_) → `frontend/playwright.config.ts`
- [x] E2. Four auth scenarios (_R2_) → `frontend/e2e/auth.spec.ts`
- [x] E3. Kanban journey incl. drag and reload persistence; My Tasks grouped by board (_R3–R8_) → `frontend/e2e/kanban-journey.spec.ts`
- [x] E4. Mobile 390 px: no horizontal overflow, modal inside the viewport, Column-select move persists (_NFR4, R5.9_) → `frontend/e2e/mobile.spec.ts`
- [ ] E5. Measure NFR1 (p95 under 300 ms) against the deployed API. Not measured yet; needs the live URL.

## Phase F: Delivery
- [x] F1. `.env.example` for backend and frontend, `.gitignore` (_NFR2_)
- [x] F2. VPS config: `backend/Procfile`, nginx and systemd files (_R11.3_) → `deploy/`
- [x] F2b. Vercel config: `backend/api/index.py`, `backend/vercel.json`, `.vercelignore` files; Neon PostgreSQL migrated with `flask db upgrade` (_R11.2, R11.3_)
- [x] F3. README, `docs/API.md`, `docs/DEPLOYMENT.md`, `docs/VIOLATION_REPORT.md`
- [ ] F4. Deploy to the VPS and run the Playwright suite against the public URL (_R11.3_). Needs the VPS and domain, done by the project owner.
- [ ] F5. Capture screenshots listed in the README (_deliverable_)

## Future (not in this release)
- T-future-1. Rebalance orders when `max - min` between neighbours drops below 1e-6.
- T-future-2. Multi-member boards and invitations (`specs/03-authorization-and-membership`).
- T-future-3. HttpOnly session cookie through a Next.js proxy route.
