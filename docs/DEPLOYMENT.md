# Deploying RevoTask to a VPS

Target: one Ubuntu 24.04 VPS running PostgreSQL, the Flask API under Gunicorn, the Next.js app under `next start`, and nginx with Let's Encrypt in front. Config files are in `deploy/`.

Replace `revotask.example.com` (frontend) and `api.revotask.example.com` (API) with your domains. Point both DNS A records at the VPS IP first.

## 1. Server packages

```bash
sudo apt update && sudo apt install -y python3-venv python3-pip postgresql nginx certbot python3-certbot-nginx git
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
sudo adduser --system --group --home /opt/revotask revotask
sudo git clone <your-repo-url> /opt/revotask && sudo chown -R revotask:revotask /opt/revotask
```

## 2. Database

```bash
sudo -u postgres psql -c "CREATE USER revotask WITH PASSWORD '<strong-password>';"
sudo -u postgres psql -c "CREATE DATABASE revotask OWNER revotask;"
```

For a managed PostgreSQL instead, append `?sslmode=require` to `DATABASE_URL`.

## 3. Flask API

```bash
cd /opt/revotask/backend
sudo -u revotask python3 -m venv .venv
sudo -u revotask .venv/bin/pip install -r requirements.txt
sudo -u revotask cp .env.example .env     # then edit .env:
#   FLASK_ENV=production
#   DATABASE_URL=postgresql://revotask:<strong-password>@localhost:5432/revotask
#   JWT_SECRET_KEY=$(python3 -c "import secrets; print(secrets.token_urlsafe(48))")
#   CORS_ORIGINS=https://revotask.example.com
sudo -u revotask bash -c 'set -a; . ./.env; .venv/bin/flask db upgrade'
sudo cp ../deploy/systemd/revotask-api.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now revotask-api
curl http://127.0.0.1:5000/api/health      # {"data":{"status":"ok"}}
```

## 4. Next.js app

`NEXT_PUBLIC_*` values are baked in at build time, so set them before `npm run build`.

```bash
cd /opt/revotask/frontend
sudo -u revotask bash -c 'cat > .env.production.local <<EOF
NEXT_PUBLIC_API_BASE_URL=https://api.revotask.example.com
API_BASE_URL=http://127.0.0.1:5000
EOF'
sudo -u revotask npm ci && sudo -u revotask npm run build
sudo cp ../deploy/systemd/revotask-web.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now revotask-web
```

`API_BASE_URL` points Server Components at the API over localhost; the browser uses the public HTTPS URL.

## 5. nginx and HTTPS

```bash
sudo cp /opt/revotask/deploy/nginx/revotask.conf /etc/nginx/sites-available/revotask.conf
sudo sed -i 's/revotask.example.com/<your-domain>/g' /etc/nginx/sites-available/revotask.conf
sudo ln -s /etc/nginx/sites-available/revotask.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d <your-domain> -d api.<your-domain>
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable
```

## 6. Verify

1. Postman: `GET https://api.<domain>/api/health` → 200. `POST /api/auth/register` → 201. `POST /api/auth/login` → 200 with `token`. Then one request per blueprint with `Authorization: Bearer <token>` (boards, columns, cards, comments, notifications, analytics, users). A Postman collection is in `docs/RevoTask.postman_collection.json`.
2. Playwright against production, from your laptop:
   ```bash
   cd frontend
   BASE_URL=https://<domain> npx playwright test     # PowerShell: $env:BASE_URL="https://<domain>"; npx playwright test
   npx playwright show-report
   ```
3. Browser DevTools device mode at 390 px: register, login, board, columns, card, drag, comment add/edit, search, bell.
4. Health and version: `GET https://api.<domain>/api/health/ready` → 200 (503 when the database is down). `GET https://api.<domain>/api/version` → `{"data":{"commit":"<sha>"}}`.
5. Before go-live, complete every check in [`docs/PRODUCTION-CHECKLIST.md`](PRODUCTION-CHECKLIST.md): SSH and firewall hardening, release and rollback, backups with a restore drill, and uptime alerts.

## Common failures

| Symptom | Cause | Fix |
|---|---|---|
| "blocked by CORS policy" | `CORS_ORIGINS` lacks the frontend origin | Add `https://<domain>`, `sudo systemctl restart revotask-api` |
| Browser requests go to `http://localhost:5000` | `NEXT_PUBLIC_API_BASE_URL` was not set at build time | Set it, `npm run build`, restart `revotask-web` |
| `/api/health` OK, data routes 500 | Schema missing or DB unreachable | Run `flask db upgrade`; check `DATABASE_URL` (`?sslmode=require` for managed DBs) |
| API refuses to start, `JWT_SECRET_KEY must be set` | Production with the default secret | Set a real `JWT_SECRET_KEY` |

## Updating

For production releases, deploy a Git tag and set `APP_COMMIT_SHA`, as described in section B of [`docs/PRODUCTION-CHECKLIST.md`](PRODUCTION-CHECKLIST.md). The commands below are the quick version.

```bash
cd /opt/revotask && sudo -u revotask git pull
cd backend && sudo -u revotask .venv/bin/pip install -r requirements.txt && sudo -u revotask bash -c 'set -a; . ./.env; .venv/bin/flask db upgrade' && sudo systemctl restart revotask-api
cd ../frontend && sudo -u revotask npm ci && sudo -u revotask npm run build && sudo systemctl restart revotask-web
```
