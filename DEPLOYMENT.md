# Opryn — Production Deployment & Launch Runbook

Phase 7 of `docs/V1-IMPLEMENTATION.MD`: BotFather setup, Mumbai VPS deploy, QA pass and the
72-hour soak test. Follow the chunks in order. Stop at the end of each chunk and check its
**Verify** line before you move on.

Source of truth: `docs/PRD.MD`, `docs/TRD.MD` (§8), `docs/SPECS.MD`, `docs/V1-IMPLEMENTATION.MD`.

---

## 0. What runs in production

| Container | Image | Command | Public? |
| :--- | :--- | :--- | :--- |
| `caddy` | `caddy:2-alpine` | reverse proxy + HTTPS | **Yes** (80, 443) |
| `opryn-api` | `opryn:prod` | `node dist/server.js` | No, via Caddy |
| `opryn-worker` | `opryn:prod` | `node dist/workers/index.js` | No |
| `postgres` | `postgres:16-alpine` | database | No host port |
| `redis` | `redis:7-alpine` | queue + session store | No host port |

Files added for production:

- `Dockerfile` — multi-stage build (`deps` → `build` → `runner`), non-root `node` user, no dev dependencies.
- `docker-compose.prod.yml` — the 5 containers above.
- `Caddyfile` — HTTPS for `{$DOMAIN}` and routes `/webhook` and `/health` to `opryn-api:3000`.
- `scripts/backup-db.sh` — daily `pg_dump` with 14-day rotation.
- `scripts/cutover-live.ts` — removes mock seed rows and starts a live poll.

Local development is unchanged: keep using `docker-compose.yml`.

---

## 1. Chunk 7.1 — BotFather setup (`@oprynbot`)

Open Telegram, talk to **@BotFather**, and send `/mybots` → `@oprynbot`.

### 1.1 Avatar (`/setuserpic`)

- Export a **512 × 512 PNG**, square, under 1 MB.
- Dark background (Opryn uses a near-black `#0B0F19` base) so it looks right in both Telegram themes.
- One clear mark only. No small text: it is unreadable at avatar size.
- Check the result in Telegram light **and** dark mode before you finish.

### 1.2 About text (`/setabouttext`)

Limit is 120 characters. Paste exactly:

```text
Opportunities Right Now! Fresh, personalized tech jobs & internships matched to your skills—delivered daily on Telegram.
```

### 1.3 Description (`/setdescription`)

Paste exactly:

```text
Opryn — Opportunities Right Now!

Stop checking dozens of job boards and noisy channels every day.

Tell Opryn your roles, skills, and preferences once. Every day, get a clean, curated digest of fresh, relevant tech jobs and internships with direct application links.

Tap Start to set up your profile in under 60 seconds.
```

### 1.4 Commands (`/setcommands`)

The bot already registers this same list at startup (`setMyCommands` in `src/bot/commands/menu.ts`), so
`/setcommands` is a backup. Paste exactly:

```text
start - Set up or restart your profile
today - View today's top matched opportunities
more - Discover more matching opportunities
saved - View your saved opportunities
applied - View opportunities you applied to
profile - See your saved preferences
preferences - Edit preferences or upload a resume
pause - Pause or resume your daily digest
delete - Delete your account and all data
```

### 1.5 Verify

- [ ] Display name is `Opryn`, username is `@oprynbot`.
- [ ] About and Description show the text above.
- [ ] Avatar is sharp in light and dark mode.
- [ ] All 9 commands appear in the `/` autocomplete.
- [ ] The bot has **no** webhook yet (dev polling token is a different bot).

---

## 2. Chunk 7.2 — Mumbai VPS setup

### 2.1 Server and DNS

1. Create an Ubuntu **24.04 LTS** VPS in Mumbai (`ap-south-1` or equivalent): 2 vCPU, 4 GB RAM, 40 GB NVMe.
2. Point DNS: `A` record `bot.opryn.in` → VPS IPv4. Wait for it to resolve before Caddy starts.
3. Open only **22, 80, 443** in the firewall. Do not open 5432 or 6379.

### 2.2 Install Docker

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker "$USER"
```

Log out and back in so the group change applies.

### 2.3 Get the code and the production `.env`

```bash
git clone https://github.com/parnilV06/opryn.git /opt/opryn
cd /opt/opryn
cp .env.example .env
chmod 600 .env
nano .env
```

Fill in these values. The two service names (`postgres`, `redis`) are the internal Docker hosts:

```dotenv
NODE_ENV=production
PORT=3000
LOG_LEVEL=info

# Public domain used by Caddy and by the webhook URL
DOMAIN=bot.opryn.in
ACME_EMAIL=you@yourdomain.com

# Database (internal network only)
POSTGRES_USER=opryn
POSTGRES_PASSWORD=<long random password>
POSTGRES_DB=opryn
DATABASE_URL=postgresql://opryn:<same password>@postgres:5432/opryn?schema=public

# Redis (internal network only)
REDIS_URL=redis://redis:6379

# Telegram
TELEGRAM_BOT_TOKEN=<token from BotFather>
TELEGRAM_WEBHOOK_SECRET=<long random string, 1-256 chars: A-Z a-z 0-9 _ ->
BOT_MODE=webhook
WEBHOOK_URL=https://bot.opryn.in/webhook

# Optional aggregator
ADZUNA_APP_ID=
ADZUNA_APP_KEY=
```

Generate secrets with `openssl rand -hex 32`. Never commit `.env`.

### 2.4 Build and start

```bash
cd /opt/opryn
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps
```

`postgres` and `redis` must be `healthy` before `opryn-api` starts. Caddy needs DNS to be live to
get a certificate — check `docker compose -f docker-compose.prod.yml logs caddy` for
`certificate obtained successfully`.

### 2.5 Apply migrations

The runner image has no Prisma CLI, so run `migrate deploy` through a one-off container:

```bash
docker compose -f docker-compose.prod.yml run --rm opryn-api \
  npx --yes prisma@6.19.3 migrate deploy
```

### 2.6 Create the source board list

Production needs the `SourceSyncState` rows (7 boards) but must not keep the 18 mock listings.
Build a tooling image once, seed, then cut over in chunk 7.3:

```bash
# Tooling image: keeps dev dependencies and src/ for seed + cutover scripts.
docker build --target build -t opryn:build .

docker run --rm --network opryn_default --env-file .env opryn:build \
  npx tsx prisma/seed.ts
```

### 2.7 Verify

```bash
curl -fsS https://bot.opryn.in/health
# {"status":"ok","checks":{"postgres":"up","redis":"up"},...}

docker compose -f docker-compose.prod.yml logs --tail=50 opryn-api
# expect: "Telegram webhook registered" and "Opryn server listening"
```

- [ ] `https://bot.opryn.in/health` returns `200` with `postgres: up` and `redis: up`.
- [ ] `https://bot.opryn.in/anything-else` returns `404`.
- [ ] A `POST /webhook` **without** the secret header is rejected by grammY.
- [ ] Send `/start` to `@oprynbot` from your own account and finish onboarding.

### 2.8 Daily backups

```bash
sudo mkdir -p /var/backups/opryn
sudo chown "$USER":"$USER" /var/backups/opryn
chmod +x /opt/opryn/scripts/backup-db.sh
cd /opt/opryn && ./scripts/backup-db.sh     # test it now
```

Add the cron entry (`crontab -e`):

```cron
15 2 * * * cd /opt/opryn && ./scripts/backup-db.sh >> /var/log/opryn-backup.log 2>&1
```

Check a dump once with a restore drill against a scratch database:

```bash
gunzip -c /var/backups/opryn/opryn-<stamp>.sql.gz | head -20   # sanity read
```

### 2.9 Uptime monitor

- Create a Healthchecks.io check (or Uptime Kuma) named `opryn-health`, period 5 minutes.
- Point it at `https://bot.opryn.in/health`, expecting HTTP `200`.
- Add an email/Telegram alert on failure. This catches a dead API, not just a dead container.

---

## 3. Chunk 7.3 — Live cutover and QA pass

### 3.1 Live cutover

The command refuses to change anything without `--confirm`, and it refuses to delete seeds when no
board is enabled.

```bash
# 1) Preview: lists boards, seed rows and match rows. Changes nothing.
docker run --rm --network opryn_default --env-file .env opryn:build \
  npx tsx scripts/cutover-live.ts

# 2) Apply: delete seed rows, queue one poll per enabled board.
docker run --rm --network opryn_default --env-file .env opryn:build \
  npx tsx scripts/cutover-live.ts --confirm

# 3) Watch the first live ingest
docker compose -f docker-compose.prod.yml logs -f opryn-worker
```

On a development machine the same script runs as `npm run catalog:live-cutover -- --confirm`.

Expected worker log lines: `Poll tier finished enqueueing board jobs`, `Board poll succeeded`,
`Ingestion batch normalized`.

Check the catalog:

```bash
docker compose -f docker-compose.prod.yml exec -T postgres \
  psql -U opryn -d opryn -c \
  'select source, count(*) from "Opportunity" where "isActive" group by source order by source;'
```

Seed rows are gone (`seed-*` source job ids) and real source rows are present.

### 3.2 QA checklist

Run every row twice: once on a fresh account (`/delete`, then `/start`) and once on a returning account.

| # | Check | Expected |
| :--- | :--- | :--- |
| 1 | `/start` (new user) | 6 steps in under 60 seconds; profile saved; up to 5 Day-1 cards |
| 2 | `/start` (active user) | Greeting and quick menu; profile is **not** reset |
| 3 | `/today` | Up to 5 cards, `>= 45` score; second tap shows the same cards |
| 4 | `/more` | Up to 3 unseen cards, `>= 40`; no repeat of `/today` |
| 5 | Card buttons | `Apply Now` opens the real posting; `Save` → `Saved ✓`; `Mark Applied` → `Applied ✓`; `Dismiss` collapses the card |
| 6 | `/saved` | Paginated list; `Prev`/`Next` edit the same message; `Remove` works |
| 7 | `/applied` | Paginated list with applied dates |
| 8 | `/profile` | Shows stage, types, roles, skills, modes, cities, digest slot, status |
| 9 | `/preferences` | Edit one field only; resume upload extracts skills and asks to confirm |
| 10 | Resume upload | PDF and DOCX both parse; a `.txt` and a file over 5 MB are rejected; nothing is written to disk |
| 11 | `/pause` | `ACTIVE` ↔ `PAUSED_USER`; paused user gets no digest |
| 12 | `/delete` | Warning text, `sys:del_ok:confirm` deletes user and matches, `/start` begins fresh |

Also check:

- [ ] Card escapes look right: `C++`, `.NET`, `₹40,000/mo`, `(Remote)`.
- [ ] Remote cards show `Remote`, never `Remote (REMOTE)`.
- [ ] Header freshness and `Why it fits:` freshness agree (`Spotted 21h ago` in both).
- [ ] Restart the container mid-session; saved/applied state survives (`docker compose -f docker-compose.prod.yml restart opryn-api`).
- [ ] No `ERROR` lines in `opryn-api` or `opryn-worker` logs during the pass.

---

## 4. Chunk 7.4 — 72-hour soak test

Let the stack run untouched for 3 full days with your own account only.

### 4.1 What must happen by itself

| Time (IST) | Job | Check |
| :--- | :--- | :--- |
| 08:30 / 13:30 / 18:30 | `digest.prepare` | one `Digest slot prepared` log per slot |
| 09:00 / 14:00 / 19:00 | digest delivery | your card batch arrives within 2 minutes of your slot |
| every 2 hours | `ingestion.poll` (ATS) | `Board poll succeeded` for each ATS board |
| every 4 hours | `ingestion.poll` (aggregator) | Arbeitnow/Adzuna jobs run or skip cleanly |
| every 6 hours | `catalog.expiry` | `Catalog expiry finished`; dead links deactivate |
| 02:15 daily | `scripts/backup-db.sh` | a new `opryn-*.sql.gz` file exists |

### 4.2 Daily checks

```bash
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs --since 24h opryn-worker | grep -c '"level":50'
docker compose -f docker-compose.prod.yml exec -T postgres psql -U opryn -d opryn -c \
  'select action, count(*) from "UserOpportunityMatch" group by action;'
ls -lh /var/backups/opryn | tail -5
df -h /
```

### 4.3 Pass criteria before inviting beta users

- [ ] 72 hours with **zero** unhandled crashes: `opryn-worker` uptime is unchanged and no restart loop.
- [ ] Every digest slot fired and delivered; no empty digest was sent.
- [ ] No duplicate cards across digest, `/today` and `/more`.
- [ ] Ingestion created new real listings and removed dead ones (`isActive` transitions look sane).
- [ ] At least 3 daily backups exist and one restore drill succeeded on a scratch database.
- [ ] `/health` stayed `200` with no downtime alert in 24 hours.
- [ ] Disk usage stayed below 60%.

Then invite 10–20 students/freshers and watch `/health`, worker logs and the failure count daily.

---

## 5. Day-2 operations

```bash
# Logs
docker compose -f docker-compose.prod.yml logs -f opryn-api
docker compose -f docker-compose.prod.yml logs -f opryn-worker

# Deploy a new version
cd /opt/opryn && git pull
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml run --rm opryn-api npx --yes prisma@6.19.3 migrate deploy

# Restart one service
docker compose -f docker-compose.prod.yml restart opryn-api

# Restore a backup (stops writes first)
docker compose -f docker-compose.prod.yml stop opryn-api opryn-worker
gunzip -c /var/backups/opryn/opryn-<stamp>.sql.gz | \
  docker compose -f docker-compose.prod.yml exec -T postgres psql -U opryn -d opryn
docker compose -f docker-compose.prod.yml start opryn-api opryn-worker
```

Rollback: `git checkout <previous-tag>`, then `up -d --build` again. Database rollback uses the
backup above; Prisma migrations are forward-only.

Remove the tooling image when the launch settles: `docker image rm opryn:build`.

---

## 6. Known limits in V1

- One VPS, no high availability. A restart is a short outage; Caddy and Compose bring it back.
- Redis runs with `--appendonly yes`, so queued digests survive a restart, but there is no Redis replica.
- The digest worker sends at most 25 messages per second and 1 per second per chat. A large batch is slow, not lost.
- `403 Forbidden` from Telegram pauses that user automatically (`PAUSED_BLOCKED`); `/start` does not re-enable them, `/pause` does.
