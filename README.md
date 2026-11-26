# RevoTask

TypeScript Express API and React/Vite client for the RevoTask kanban board.

## Run locally

1. Install Node.js 20+ and PostgreSQL 16+; create a `revotask` database.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`.
3. Run `npm install`, then `npm run db:migrate`.
4. Run `npm run dev`; the API listens on port 3001 and the UI on port 5173.
5. In development, the verification URL is printed to local developer output. This development mailer is disabled in production.

The current slice covers registration, email verification, login, board/column/card creation, and card reordering. The Phase 1 database migration is in `server/migrations/001_phase1.sql`.
