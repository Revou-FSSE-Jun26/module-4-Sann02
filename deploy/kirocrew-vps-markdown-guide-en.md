# Comprehensive Guide to KiroCrew Self-Hosting, VPS Deployment, and Markdown Documentation

Operating autonomous AI agents requires a stable, secure, and dependable 24/7 infrastructure. Relying on personal workstations to host continuous agent processes presents severe operational risks, as devices frequently enter sleep mode or suffer network disconnections. Consequently, Linux-based Virtual Private Servers (VPS) serve as the foundational environment for hosting always-on agent runtimes such as KiroCrew. Furthermore, the operational efficiency of AI automation systems heavily depends on standardized prompt instructions written in Markdown (`.md`) format, paired with automated Continuous Integration/Continuous Deployment (CI/CD) pipelines.

This technical guide unifies five core operational pillars: configuring and self-hosting KiroCrew on a VPS, standardizing Markdown prompt instruction structures, automating technical document translations without syntax corruption, implementing automated VPS deployment workflows using Docker and Infrastructure as Code (IaC), and executing a rigorous 24-point pre-go-live verification checklist.

---

## 1. KiroCrew Architecture & 24/7 VPS Self-Hosting

KiroCrew is an open-source AI agent workspace designed to execute autonomous agents, cron jobs, and continuous task runners. The core component of KiroCrew is its gateway process, which manages system state and serves an interactive web dashboard on port 5476.

### Runtime Harness Selection: KAS vs. Kiro CLI
According to official Kiro documentation, KiroCrew introduced an integrated Kiro Agent Service (KAS) engine starting with version 0.10.0, enabling standalone execution without requiring an external `kiro-cli` installation. Beginning in version 0.11.0, KAS was established as the default harness for new installations where no explicit harness preference has been selected. Nevertheless, deployments leveraging the `kiro-cli` backend remain fully supported for workflows that rely on Kiro CLI device authentication.

### Deployment Method: Docker Container vs. Native Service
While KiroCrew includes a native `systemd` service installer (`kirocrew service install`), containerized deployment via Docker is the recommended pattern for production environments. Containerization isolates Python and Node.js runtimes from the host operating system, simplifying upgrades and rollbacks to a single Docker image tag modification.

The following production-ready `docker-compose.yml` configuration pins KiroCrew to a specific release version:

```yaml
version: '3.8'

services:
  kirocrew:
    image: ghcr.io/kirodotdev/kirocrew:0.13.0
    container_name: kirocrew
    restart: unless-stopped
    ports:
      - "127.0.0.1:5476:5476"
    environment:
      - SLACK_BOT_TOKEN=${SLACK_BOT_TOKEN}
      - SLACK_APP_TOKEN=${SLACK_APP_TOKEN}
      - KIROCREW_OWNER_ID=${KIROCREW_OWNER_ID}
    volumes:
      - kirocrew-home:/home/kirocrew

volumes:
  kirocrew-home:
```

### Network Security Model and SSH Tunneling
Port mappings within Docker Compose must restrict the host binding IP address strictly to `127.0.0.1:5476:5476`. Inside the container's network namespace, the gateway listens on `0.0.0.0` to accept Docker port forwarding. However, binding to `127.0.0.1` on the host ensures the KiroCrew dashboard remains unexposed to the public internet.

A crucial security consideration on Linux environments is that Docker manipulates `iptables` rules directly using the `DNAT` chain. Consequently, container ports published globally (`0.0.0.0:5476`) will bypass standard UFW firewall rules (`ufw deny 5476`). To access the dashboard securely from a local machine without opening public ports, establish an SSH tunnel:

```bash
ssh -N -L 5476:127.0.0.1:5476 deploy@vps-ip-address
```

Once the tunnel is active, access the web interface locally at `http://localhost:5476`. Dashboard authentication requires a session token, which can be generated using:

```bash
docker exec kirocrew kirocrew token --ttl 2h
```

### State Persistence, Backup, and Rollback Procedures
Operational state for KiroCrew is persisted in `~/.kiro/crew` (or the `kirocrew-home` volume when using Docker). Key state assets include:
- `config.json` and `.env`: Gateway configurations and API credentials.
- `workspace/memory/`: Conversation logs, user preferences, and project notes.
- `memory.db` and `memory_index.db`: SQLite databases housing semantic vector embeddings and full-text search indexes.

Before modifying Docker image versions, terminate the gateway process to avoid database corruption. Because SQLite utilizes Write-Ahead Logging (WAL), snapshot backups must include the `-wal` and `-shm` sidecar files (`memory.db-wal` and `memory.db-shm`) alongside the primary database file.

```bash
sudo systemctl stop kirocrew
docker run --rm -v kirocrew_kirocrew-home:/data:ro -v "$PWD":/backup alpine tar czf /backup/kirocrew-backup-$(date +%F).tgz -C /data .
sudo systemctl start kirocrew
```

---

## 2. Standardization & Best Practices for Prompt Markdown (.md) Instructions

Organizing AI prompt instructions within structured `.md` files prevents institutional knowledge loss, eliminates duplicate prompt development, and stabilizes model output consistency.

### Prompt Repository Layout
A well-architected prompt repository segregates files by purpose and domain context:

```text
/prompts
  ├── README.md           # Repository navigation and usage guidelines
  ├── templates/          # Reusable prompt blueprints and scaffolding
  ├── use-cases/          # Domain-specific prompts (marketing, support, devops)
  ├── components/         # Modular instruction blocks (personas, formatting rules)
  ├── examples/           # Representative input and output pairs
  └── archived/           # Deprecated prompt versions
```

### Markdown Formatting Rules for AI Instructions
When constructing Markdown prompt instructions, adhere to strict formatting standards to maintain clarity for both human maintainers and AI parsers:

| Best Practice (Do's) | Pattern to Avoid (Don'ts) |
| :--- | :--- |
| Maintain exactly one Level 1 heading (`#`) per document reflecting the prompt name. | Placing multiple H1 headings within a single prompt instruction file. |
| Include YAML Front Matter for key parameters (title, author, target model, temperature). | Authoring prompt instructions without specifying target model configurations. |
| Use sequential H2 (`##`) and H3 (`###`) structural headings without skipping levels. | Skipping header hierarchy levels (e.g., jumping from H2 directly to H4). |
| Define output formats explicitly (e.g., Markdown table schemas or JSON blocks). | Leaving output structures open-ended or assuming model default behaviors. |
| Use fenced code blocks (```) to encapsulate input-output examples. | Blending code samples directly into body prose without explicit delimiters. |

### Standard Prompt Document Blueprint
The following standardized template provides a baseline structure for technical prompt documentation:

```markdown
---
title: Nginx Configuration Generator Prompt
author: DevOps Engineering Team
version: 1.2
date: 2026-11-28
model: gpt-4o
temperature: 0.2
description: Generates hardened Nginx reverse proxy configurations for VPS deployments.
---

# Nginx Configuration Generator Prompt

## Purpose
This prompt produces production-ready Nginx server block files with security headers and internal proxy pass directives.

## Parameters
| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `domain_name` | string | Yes | Primary domain name (e.g., example.com) |
| `backend_port` | integer | Yes | Local port where the target application runs (e.g., 4000) |
| `enable_ssl` | boolean | No | Controls inclusion of Certbot SSL snippets (default: true) |

## Revision History
| Version | Date | Summary of Changes | Author |
| :--- | :--- | :--- | :--- |
| 1.0 | 2026-11-01 | Initial template baseline | DevOps Team |
```

---

## 3. AI-Driven Markdown Automation & Translation Workflows

Technical documentation stored in Markdown must frequently be localized into multiple languages while safeguarding syntax integrity, including code blocks, URLs, front matter schemas, and tables.

### Markdown Syntax Preservation Challenges
General-purpose translation models often corrupt technical Markdown by translating variable names in code blocks, altering header markers (`#`), or breaking relative link paths. AI-driven translation workflows (such as MDisBetter or Immersive Translate engines) implement a 10-rule preservation prompt when sending documents to LLM backends (such as Gemini or GPT-4o).

Key preservation mandates require the translation engine to:
1. Preserve all text inside fenced code blocks (```) and inline code literals (``) unchanged.
2. Keep URL targets and anchor link paths intact without translation.
3. Retain YAML Front Matter keys while translating only string values in fields such as `title` or `description`.
4. Preserve heading counts and hierarchy levels (`#`, `##`, `###`).

### Post-Translation Structural Validation Passes
Following AI translation processing, automation scripts execute a structural comparison between source and target files:
- **Code Fence Count Verification**: Ensures the total number of ``` blocks in the translated file matches the source file exactly.
- **URL Set Matching**: Validates that all `http://` and `https://` references from the source exist in the target output.
- **Heading Hierarchy Audit**: Checks that the total count and depth distribution of H1–H6 headings remain identical.

### CI/CD Pipeline for Documentation Quality Assurance
Automated GitHub Actions pipelines ensure every documentation change is validated prior to deployment. The following workflow lint and validates Markdown assets:

```yaml
name: Markdown Documentation Validation

on:
  push:
    paths:
      - 'docs/**/*.md'
  pull_request:
    paths:
      - 'docs/**/*.md'

jobs:
  lint-and-validate:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout Codebase
        uses: actions/checkout@v4

      - name: Setup Node.js Runtime
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Install Linters and Spellcheckers
        run: npm install -g markdownlint-cli2 cspell

      - name: Execute Markdown Linting
        run: markdownlint-cli2 "docs/**/*.md"

      - name: Execute Automated Spellcheck
        run: cspell "docs/**/*.md"
```

---

## 4. VPS Deployment Workflows & Infrastructure as Code (IaC)

Deploying web applications or AI agents to a VPS ranges from lightweight webhook setups to enterprise Infrastructure as Code (IaC) pipelines combining Terraform and Ansible.

### Automated Webhook-Based Deployment
For single-server deployments, a lightweight webhook listener enables auto-deployment whenever code is pushed to the primary branch of a Git repository.

1. **Webhook Listener Setup**: Install the `webhook` package on Ubuntu VPS and configure `/etc/webhook/hooks.json`.
2. **Deployment Execution Script (`/opt/scripts/deploy.sh`)**:
   ```bash
   #!/bin/bash
   REPO_DIR="/var/www/my-app"
   LOG_FILE="/var/log/deploy.log"

   echo "=== Deployment started: $(date) ===" >> $LOG_FILE
   cd $REPO_DIR
   git fetch origin main
   git reset --hard origin/main
   npm install >> $LOG_FILE 2>&1
   pm2 restart my-app >> $LOG_FILE 2>&1
   echo "=== Deployment completed ===" >> $LOG_FILE
   ```
3. **Systemd Daemon Management**: Wrap the listener in a `systemd` unit file listening on port 9000 with HMAC SHA-256 signature verification enabled.

### Full-Stack Container Architecture with Nginx
In multi-container stacks (Frontend, API, Database), applications are logically isolated using Docker Compose, ensuring databases reside exclusively on internal container networks.

```text
https://example.com       --> Nginx Reverse Proxy --> Static Web Files (/srv/app/web)
https://example.com/api/  --> Nginx Reverse Proxy --> API Container (127.0.0.1:4000)
                                                     └── Postgres Container (Internal Network)
```

SSL/TLS certificates are provisioned and auto-renewed using Certbot and Let's Encrypt:
```bash
sudo certbot --nginx -d example.com --redirect
```

### Infrastructure as Code: Terraform + Ansible
Professional operations separate infrastructure provisioning from system configuration using IaC tools:
- **Terraform**: Manages cloud infrastructure provisioning (creating virtual machines, assigning static IPs, network subnets, and cloud security groups).
- **Ansible**: Configures server environments post-provisioning (installing Docker, configuring Nginx reverse proxies, deploying configuration files, and managing system security parameters).

```yaml
- hosts: webservers
  become: true
  tasks:
    - name: Ensure Nginx is installed
      apt:
        name: nginx
        state: present
        update_cache: yes

    - name: Enable and start Nginx service
      service:
        name: nginx
        state: started
        enabled: true
```

---

## 5. VPS Deployment Checklist: 24 Pre-Go-Live Verification Checks

Before transitioning any production environment to live status, execute these 24 verification checks across security, stability, and disaster recovery domains:

### Server Access & Network Security
1. **SSH Key Authentication**: SSH access requires public key authentication (`PubkeyAuthentication yes`), and password login is disabled (`PasswordAuthentication no`).
2. **Root User Restriction**: Direct SSH logins as root are disabled (`PermitRootLogin no`).
3. **Provider Network Firewall**: Cloud firewall rules permit ingress traffic strictly on port 80 (HTTP), port 443 (HTTPS), and a custom admin SSH port.
4. **External Port Auditing**: An external `nmap` scan confirms internal application ports (e.g., PostgreSQL 5432, Redis 6379, or dashboard ports 3000/5476) are unreachable publicly.
5. **Recovery Console Access**: Emergency login via the cloud provider's out-of-band recovery console has been verified.

### Traffic Routing & HTTPS Security
6. **HTTP to HTTPS Redirection**: All HTTP requests on port 80 automatically redirect via HTTP 301 to secure HTTPS endpoints.
7. **TLS Certificate Lifecycle**: SSL certificates are active, and automated renewal tasks (`certbot renew`) are verified via cron or systemd timers.
8. **Container Network Isolation**: No database containers expose published ports to `0.0.0.0`.
9. **End-to-End Data Verification**: Data posted via public HTTPS endpoints persists correctly after browser cache clears and application restarts.

### Secrets & Platform Security
10. **Credential Separation**: Secrets and API keys reside exclusively in uncommitted `.env` files with file permissions restricted to `600`.
11. **Multi-Factor Authentication**: Administrative management panels (such as Dokploy or Coolify) require 2FA and run up-to-date stable versions.

### Release & Rollback Management
12. **Immutable Image Tagging**: Production Docker images are tagged using unique Git commit SHAs rather than relying on `latest`.
13. **Version Identifier Endpoint**: The running application exposes its active commit SHA via a public `/version` or `/health` API endpoint.
14. **Rollback Drill Execution**: A manual rollback drill to a previous container image tag has been executed successfully.
15. **Database Schema Compatibility**: Database migrations support backward compatibility to prevent schema breaks during application rollbacks.

### Operational Health & Resource Constraints
16. **Readiness Probe Behavior**: The readiness endpoint (`/health/ready`) returns an HTTP 503 error when database connectivity fails.
17. **Container Restart Policies**: Containers enforce `restart: unless-stopped` policies, tested by forcibly terminating container processes.
18. **Log Rotation Safeguards**: Docker logging drivers enforce maximum file size limits (`max-size: "10m"`, `max-file: "3"`) to prevent disk exhaustion.

### Disaster Recovery & Backup Integrity
19. **Persistent Volume Inventory**: All durable data volumes and media uploads are explicitly mapped in operational documentation.
20. **Off-Site Automated Backups**: Database snapshots are encrypted and shipped automatically to an off-site cloud storage location.
21. **Backup Restoration Drill**: Off-site database backups have been successfully restored to a clean staging instance and validated for data integrity.

### Continuous Monitoring & System Maintenance
22. **Uptime Alerting**: External uptime monitoring services are configured and verified to trigger alerts during outages and recoveries.
23. **Automated Security Updates**: The `unattended-upgrades` package is enabled to install critical OS security patches automatically.
24. **Monthly Maintenance Schedule**: A recurring operational schedule is established to audit disk usage, review backup integrity, and inspect security logs.
