# RevoTask production checklist (24 checks)

Run this after the steps in `docs/DEPLOYMENT.md` and before you tell anyone the site is live. It covers server access, HTTPS, secrets, releases, health, backups, and monitoring. Each part gives exact commands and the output you should see. If an output differs, stop and fix it before you continue.

Conventions: `<domain>` is your frontend domain, `api.<domain>` is the API, `<vps-ip>` is the server address, and `<admin>` is your own sudo user. Run commands on the VPS unless the text says "from your laptop".

Contents: [A. Access and network](#a-access-and-network-checks-1-5-8-10-23) | [B. Release and rollback](#b-release-and-rollback-checks-9-12-15) | [C. Health, restarts, logs](#c-health-restarts-and-logs-checks-16-18) | [D. Backups](#d-backups-checks-19-21) | [E. Monitoring and maintenance](#e-monitoring-and-maintenance-checks-7-22-24) | [F. The 24 checks](#f-the-24-checks)

---

## A. Access and network (checks 1-5, 8, 10, 23)

### A1. Create your own sudo user and SSH key (check 1)

On your laptop (PowerShell), create a key if you do not have one:

```powershell
ssh-keygen -t ed25519 -C "revotask-vps"
Get-Content $env:USERPROFILE\.ssh\id_ed25519.pub
```

Copy the one-line output. On the VPS, logged in as root for the last time:

```bash
adduser <admin>
usermod -aG sudo <admin>
mkdir -p /home/<admin>/.ssh
echo "<paste the public key line here>" >> /home/<admin>/.ssh/authorized_keys
chown -R <admin>:<admin> /home/<admin>/.ssh
chmod 700 /home/<admin>/.ssh && chmod 600 /home/<admin>/.ssh/authorized_keys
```

From your laptop, open a **new** terminal and test the key:

```powershell
ssh <admin>@<vps-ip>
```

Expected: you log in without being asked for the account password (a key passphrase prompt is fine). Then run `sudo whoami`. Expected output: `root`.

### A2. Disable password login and root login (checks 1, 2)

Keep your working SSH session open. On the VPS:

```bash
sudo tee /etc/ssh/sshd_config.d/99-hardening.conf <<'EOF'
PubkeyAuthentication yes
PasswordAuthentication no
PermitRootLogin no
EOF
sudo sshd -t && sudo systemctl reload ssh
sudo sshd -T | grep -E "^(passwordauthentication|permitrootlogin|pubkeyauthentication)"
```

Expected output:

```text
permitrootlogin no
pubkeyauthentication yes
passwordauthentication no
```

If a line in `/etc/ssh/sshd_config.d/50-cloud-init.conf` sets `PasswordAuthentication yes`, edit that file to `no`. Files are read in alphabetical order and the first value wins, so a `50-` file beats `99-`.

Before you close the first session, open a second terminal and run `ssh <admin>@<vps-ip>`. It must work. Also run `ssh root@<vps-ip>` from your laptop. Expected: `Permission denied (publickey)`.

### A3. Firewall (checks 3, 4)

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
sudo ufw status verbose
```

Expected: only `OpenSSH` (22), and `Nginx Full` (80, 443) are listed as ALLOW. If your hosting provider has its own cloud firewall, set the same rules there: inbound 22, 80, 443 only. Restricting port 22 to your own IP is optional but stronger.

### A4. Port audit from outside (check 4)

From your laptop. Install nmap first if needed (`winget install Insecure.Nmap`).

```powershell
nmap -Pn -p 22,80,443,3000,5000,5432 <vps-ip>
```

Expected: 22, 80, 443 are `open`. 3000, 5000, 5432 are `filtered` or `closed`. If 3000, 5000, or 5432 is open, stop and fix it: the web app and API must bind to `127.0.0.1` (the systemd units already do), and PostgreSQL must listen on localhost only (see A5).

### A5. PostgreSQL listens on localhost only (check 8)

```bash
sudo ss -tlnp | grep -E ":(5432|5000|3000)\b"
```

Expected: every line shows `127.0.0.1:` or `[::1]:`, never `0.0.0.0:` or `*:`. Ubuntu's default PostgreSQL install already listens on localhost. If you changed `listen_addresses` in `/etc/postgresql/*/main/postgresql.conf`, set it back to `'localhost'` and run `sudo systemctl restart postgresql`.

This stack uses no database container, so "no database port published to 0.0.0.0" means exactly this check.

### A6. Secrets file permissions (check 10)

```bash
sudo chown revotask:revotask /opt/revotask/backend/.env
sudo chmod 600 /opt/revotask/backend/.env
ls -l /opt/revotask/backend/.env
git -C /opt/revotask check-ignore backend/.env
```

Expected: `-rw------- 1 revotask revotask ... .env` and the last command prints `backend/.env` (the file is git-ignored). Never put `JWT_SECRET_KEY` or the database password in Git, chat, or logs. If `frontend/.env.production.local` exists, it holds only public URLs, so no secrets.

### A7. Automatic security updates (check 23)

```bash
sudo apt install -y unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades
systemctl is-enabled unattended-upgrades
sudo unattended-upgrade --dry-run --debug 2>&1 | tail -n 3
```

Expected: choose "Yes" in the dialog, `is-enabled` prints `enabled`, and the dry run ends without an error.

### A8. Recovery console (check 5)

Log in to your hosting provider's control panel and open the web or VNC console for this server. Log in with your `<admin>` user. This only works if you set a password for `<admin>` (`sudo passwd <admin>`). Console login uses that password, while SSH still uses keys only. Do this once now, so you are not testing it during an outage.

---

## B. Release and rollback (checks 9, 12-15)

RevoTask has no Docker images. The native equivalent of an immutable image tag is a **Git tag** that points to one commit. Always deploy a tag, never "whatever is on main".

### B1. Tag and deploy a release (check 12)

On your laptop:

```powershell
git tag v1.0.0
git push origin v1.0.0
```

On the VPS:

```bash
cd /opt/revotask
sudo -u revotask git fetch --tags
sudo -u revotask git checkout v1.0.0
SHA=$(sudo -u revotask git rev-parse --short HEAD); echo $SHA
```

Set the commit in the API environment (create the line if it does not exist), then rebuild and restart:

```bash
sudo sed -i '/^APP_COMMIT_SHA=/d' /opt/revotask/backend/.env
echo "APP_COMMIT_SHA=$SHA" | sudo tee -a /opt/revotask/backend/.env > /dev/null
cd /opt/revotask/backend
sudo -u revotask .venv/bin/pip install -r requirements.txt
sudo -u revotask bash -c 'set -a; . ./.env; .venv/bin/flask db upgrade'
sudo systemctl restart revotask-api
cd ../frontend
sudo -u revotask npm ci && sudo -u revotask npm run build
sudo systemctl restart revotask-web
```

### B2. Confirm the running version (check 13)

```bash
curl -s https://api.<domain>/api/version
```

Expected: `{"data":{"commit":"<the SHA from B1>"}}`. The endpoint is public by design and returns only the commit.

### B3. Migration rule for safe rollbacks (check 15)

An old release must work against the newer database after a rollback. So each release may only **add** things (tables, nullable columns, columns with defaults). Never rename or drop a column or table in the same release that stops using it. Drop it in a later release, after you are sure you will not roll back.

Do not run `flask db downgrade` as part of a rollback. Rolling back code is enough when migrations follow this rule.

### B4. Rollback drill (check 14)

Do this once with two tags (for example `v1.0.0` and `v1.0.1`), before go-live.

1. Deploy `v1.0.1` with B1. Check `/api/version` shows its SHA.
2. Roll back:

```bash
cd /opt/revotask
sudo -u revotask git checkout v1.0.0
SHA=$(sudo -u revotask git rev-parse --short HEAD); echo $SHA
sudo sed -i "s/^APP_COMMIT_SHA=.*/APP_COMMIT_SHA=$SHA/" /opt/revotask/backend/.env
cd backend && sudo -u revotask .venv/bin/pip install -r requirements.txt && sudo systemctl restart revotask-api
cd ../frontend && sudo -u revotask npm ci && sudo -u revotask npm run build && sudo systemctl restart revotask-web
curl -s https://api.<domain>/api/version
```

Expected: the version shows the `v1.0.0` SHA, and the site still loads and you can log in. Note how long it took.

### B5. End-to-end data check (check 9)

1. In a browser, open `https://<domain>`, register a new test user, create a board, a column, and a card.
2. Clear the browser cache (or open a private window), log in again, and confirm the card is still there.
3. On the VPS, restart everything and check the data again:

```bash
sudo systemctl restart revotask-api revotask-web
```

Expected: after the restart, the card is still visible. Then delete the test board.

---

## C. Health, restarts, and logs (checks 16-18)

### C1. Readiness endpoint (check 16)

`GET /api/health` only says the process is alive. `GET /api/health/ready` also runs `SELECT 1` against the database.

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://api.<domain>/api/health/ready
```

Expected: `200`. Now stop the database briefly:

```bash
sudo systemctl stop postgresql
curl -s -w "\n%{http_code}\n" https://api.<domain>/api/health/ready
sudo systemctl start postgresql
```

Expected while stopped: `{"error":"Database unavailable"}` and `503`. After the restart, run the first command again and expect `200`.

### C2. Restart policy (check 17)

Both units use `Restart=always` and `RestartSec=3`. After copying the updated units from `deploy/systemd/`:

```bash
sudo cp /opt/revotask/deploy/systemd/revotask-api.service /opt/revotask/deploy/systemd/revotask-web.service /etc/systemd/system/
sudo systemd-analyze verify /etc/systemd/system/revotask-api.service /etc/systemd/system/revotask-web.service
sudo systemctl daemon-reload && sudo systemctl restart revotask-api revotask-web
```

Expected: `systemd-analyze verify` prints nothing (warnings about `After=` units that do not exist are not expected). Now kill the API process and watch it return:

```bash
sudo pkill -9 -f "gunicorn" ; sleep 5; systemctl is-active revotask-api
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:5000/api/health
```

Expected: `active` and `200`. Repeat for the web app: `sudo pkill -9 -f "next"; sleep 5; systemctl is-active revotask-web`.

### C3. Log size limit (check 18)

Gunicorn and Next.js write to journald (`journalctl -u revotask-api`). Cap the journal so logs cannot fill the disk:

```bash
sudo mkdir -p /etc/systemd/journald.conf.d
sudo tee /etc/systemd/journald.conf.d/size.conf <<'EOF'
[Journal]
SystemMaxUse=500M
MaxRetentionSec=1month
EOF
sudo systemctl restart systemd-journald
journalctl --disk-usage
```

Expected: the disk usage is below 500M. nginx logs are rotated by the Ubuntu default `logrotate` rule. Check with `ls /etc/logrotate.d/nginx`.

---

## D. Backups (checks 19-21)

### D1. What must be backed up (check 19)

| Data | Where | Backed up by |
|---|---|---|
| PostgreSQL database `revotask` | `/var/lib/postgresql` | Nightly `pg_dump` (D2) |
| Secrets and settings | `/opt/revotask/backend/.env` | Copy once to a password manager. Not in the nightly dump. |
| Application code | `/opt/revotask` | Git. Nothing to back up. |
| Uploaded files | none | RevoTask stores no uploads. |
| TLS certificates | `/etc/letsencrypt` | Not needed. Certbot reissues them. |

### D2. Nightly encrypted dump, shipped off-site (checks 20)

Install the tools and create a passphrase file that only `revotask` can read. Store the passphrase in your password manager too. A backup you cannot decrypt is useless.

```bash
sudo apt install -y rclone gnupg
sudo install -d -o revotask -g revotask -m 700 /opt/revotask/backups
sudo -u revotask bash -c 'umask 077; python3 -c "import secrets; print(secrets.token_urlsafe(32))" > /opt/revotask/.backup-passphrase'
sudo cat /opt/revotask/.backup-passphrase
```

Configure an off-site destination (a free tier of Backblaze B2, Google Drive, or similar) as the `revotask` user. Follow the prompts, and name the remote `offsite`:

```bash
sudo -u revotask HOME=/opt/revotask rclone config
sudo -u revotask HOME=/opt/revotask rclone lsd offsite:
```

Expected: the last command lists your bucket or folders without error.

Test one backup by hand:

```bash
sudo -u revotask bash -c 'set -o pipefail; pg_dump revotask | gzip | gpg --batch --pinentry-mode loopback --passphrase-file /opt/revotask/.backup-passphrase --symmetric --cipher-algo AES256 -o /opt/revotask/backups/revotask-$(date +%F).sql.gz.gpg'
ls -lh /opt/revotask/backups/
```

Expected: a file named `revotask-YYYY-MM-DD.sql.gz.gpg` larger than a few KB. (`pg_dump revotask` works because the system user `revotask` matches the database role through peer authentication.)

Schedule it nightly at 02:30, keep 7 local days, and copy to off-site:

```bash
sudo tee /etc/cron.d/revotask-backup <<'EOF'
30 2 * * * revotask HOME=/opt/revotask bash -c 'set -o pipefail; pg_dump revotask | gzip | gpg --batch --pinentry-mode loopback --passphrase-file /opt/revotask/.backup-passphrase --symmetric --cipher-algo AES256 -o /opt/revotask/backups/revotask-$(date +\%F).sql.gz.gpg && rclone copy /opt/revotask/backups offsite:revotask-backups --max-age 2d && find /opt/revotask/backups -name "*.gpg" -mtime +7 -delete' >> /opt/revotask/backups/backup.log 2>&1
EOF
```

The next morning, check `tail /opt/revotask/backups/backup.log` (empty is fine, errors are not) and confirm the file exists in your off-site storage.

### D3. Restore drill (check 21)

Do this once before go-live and after any change to the backup method. It restores into a scratch database and never touches the live one.

```bash
LATEST=$(ls -t /opt/revotask/backups/*.gpg | head -n 1); echo $LATEST
sudo -u postgres createdb -O revotask revotask_restore
sudo -u revotask bash -c "gpg --batch --pinentry-mode loopback --passphrase-file /opt/revotask/.backup-passphrase -d $LATEST | gunzip | psql -q revotask_restore"
```

Compare row counts between live and restored databases:

```bash
for db in revotask revotask_restore; do echo "== $db"; sudo -u revotask psql -tA $db -c "SELECT 'users', count(*) FROM users UNION ALL SELECT 'boards', count(*) FROM boards UNION ALL SELECT 'cards', count(*) FROM cards;"; done
```

Expected: the counts match, apart from changes made after the dump ran. Then remove the scratch database:

```bash
sudo -u postgres dropdb revotask_restore
```

To prove the off-site copy works too, download one with `sudo -u revotask HOME=/opt/revotask rclone copy offsite:revotask-backups /tmp/offsite-test`, and run the same restore steps on that file. Delete `/tmp/offsite-test` afterward.

---

## E. Monitoring and maintenance (checks 7, 22, 24)

### E1. Certificate renewal (check 7)

```bash
sudo certbot renew --dry-run
systemctl list-timers | grep certbot
sudo certbot certificates
```

Expected: the dry run ends with `Congratulations, all simulated renewals succeeded`, a `certbot.timer` entry is listed, and each certificate shows more than 30 days of validity.

### E2. HTTP redirects to HTTPS (check 6)

From your laptop:

```powershell
curl.exe -I http://<domain>
curl.exe -I http://api.<domain>/api/health
```

Expected: `HTTP/1.1 301 Moved Permanently` and a `Location: https://...` header for both. The `Server` header should say `nginx` without a version number. If it shows `nginx/1.x`, add `server_tokens off;` inside the `http {}` block of `/etc/nginx/nginx.conf`, then run `sudo nginx -t && sudo systemctl reload nginx`.

### E3. Uptime alerts (check 22)

1. Create a free account at UptimeRobot (or a similar service).
2. Add an HTTP(s) monitor for `https://api.<domain>/api/health/ready` with a 5-minute interval. A 503 from this endpoint counts as down, so database failures alert you as well.
3. Add a second monitor for `https://<domain>`.
4. Add your email as the alert contact.
5. Test it: run `sudo systemctl stop revotask-api`, wait for the alert email (up to ~10 minutes), then run `sudo systemctl start revotask-api` and wait for the "up" email.

Expected: you receive both a down and an up email.

### E4. Monthly maintenance (check 24)

Put a recurring calendar reminder on the first day of each month and work through this list:

- [ ] `df -h /` shows more than 30% free space. `journalctl --disk-usage` is under 500M.
- [ ] The newest off-site backup is from the last 24 hours. Do a restore drill (D3) once every three months.
- [ ] `sudo certbot certificates` shows each certificate valid for more than 30 days.
- [ ] `sudo journalctl -u ssh --since "30 days ago" | grep -c "Failed"` and `sudo journalctl -p err --since "30 days ago"` reviewed for anything unusual.
- [ ] `sudo apt update && apt list --upgradable` shows nothing important pending. Reboot if `/var/run/reboot-required` exists.
- [ ] Run `nmap` (A4) from your laptop again. Only 22, 80, 443 are open.
- [ ] Check that the UptimeRobot monitors are still active.

---

## F. The 24 checks

Tick the status column as you complete each check on your VPS.

| # | Check | How to verify | Expected result | Status |
|---|---|---|---|---|
| 1 | SSH key login, no password login | A1, A2: `sudo sshd -T \| grep -E "^(passwordauthentication\|pubkeyauthentication)"` | `passwordauthentication no`, `pubkeyauthentication yes` | [ ] |
| 2 | Root SSH login disabled | A2: `ssh root@<vps-ip>` from your laptop | `Permission denied (publickey)` | [ ] |
| 3 | Provider firewall allows only 22, 80, 443 | A3: check the cloud panel and `sudo ufw status verbose` | Only those ports allowed in | [ ] |
| 4 | External port scan finds no internal ports | A4: `nmap -Pn -p 22,80,443,3000,5000,5432 <vps-ip>` | 3000, 5000, 5432 not open | [ ] |
| 5 | Recovery console login works | A8: log in via the provider console | You reach a shell as `<admin>` | [ ] |
| 6 | HTTP redirects to HTTPS (301) | E2: `curl.exe -I http://<domain>` | `301` and `Location: https://...` | [ ] |
| 7 | TLS valid, auto-renewal works | E1: `sudo certbot renew --dry-run` | All simulated renewals succeeded | [ ] |
| 8 | Database not exposed to the internet | A5: `sudo ss -tlnp \| grep 5432` | Only `127.0.0.1` or `[::1]` | [ ] |
| 9 | Data survives cache clear and restart | B5 | Test card still present | [ ] |
| 10 | Secrets only in uncommitted `.env`, mode 600 | A6: `ls -l /opt/revotask/backend/.env` | `-rw-------`, and `git check-ignore` prints the path | [ ] |
| 11 | Admin panel has 2FA | Not applicable: RevoTask uses no Dokploy, Coolify, or similar panel. Enable 2FA on your hosting account instead. | n/a | n/a |
| 12 | Releases use immutable identifiers | B1: deploy a Git tag, not `main` | `git describe --tags` prints the tag | [ ] |
| 13 | Running commit is visible | B2: `curl -s https://api.<domain>/api/version` | `{"data":{"commit":"<sha>"}}` | [ ] |
| 14 | Rollback drill done | B4 | `/api/version` shows the older SHA and login works | [ ] |
| 15 | Migrations are backward compatible | B3: review each new migration | Adds only. No drops or renames in the same release | [ ] |
| 16 | Readiness returns 503 when the database fails | C1 | `200` normally, `503` with PostgreSQL stopped | [ ] |
| 17 | Services restart after being killed | C2 | `active` within 5 seconds of `pkill -9` | [ ] |
| 18 | Logs cannot fill the disk | C3: `journalctl --disk-usage` | Under 500M, `size.conf` in place | [ ] |
| 19 | Persistent data is documented | D1 | Table lists the database and `.env` | [ ] |
| 20 | Encrypted off-site backups run nightly | D2 | New `.gpg` file off-site each morning | [ ] |
| 21 | Restore drill done | D3 | Row counts match in `revotask_restore` | [ ] |
| 22 | Uptime alerts tested | E3 | You received a down and an up email | [ ] |
| 23 | Automatic security updates on | A7: `systemctl is-enabled unattended-upgrades` | `enabled` | [ ] |
| 24 | Monthly maintenance scheduled | E4 | Recurring reminder exists | [ ] |
