---
inclusion: always
---

# Tech

- Frontend: `frontend/`, Next.js App Router, React, TypeScript, Tailwind CSS, react-hot-toast. Tests: Vitest + React Testing Library (`__tests__/`), Playwright (`e2e/`).
- Backend: `backend/`, Flask, SQLAlchemy, Flask-Migrate, Flask-JWT-Extended, Flask-CORS, Marshmallow, Gunicorn. Tests: pytest (`backend/tests`).
- Database: PostgreSQL.
- Deployment: VPS with nginx, systemd, Let's Encrypt (`deploy/`, `docs/DEPLOYMENT.md`).
- No WebSockets: notifications poll every 30 seconds.

Follow these guideline files for all generated code:
#[[file:guidelines/backend.md]]
#[[file:guidelines/database.md]]
#[[file:guidelines/frontend.md]]
