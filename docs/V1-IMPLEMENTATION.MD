# OPRYN — V1 Implementation Plan

**Product Name:** Opryn (*Opportunities Right Now!*)  
**Telegram Bot:** `@oprynbot`  
**Document Version:** 2.1 (Synced with `PRD.md`, `TRD.MD` & `SPECS.MD`)  
**Status:** Approved for Implementation  
**Collaborators:** Parnil (Track A — Bot & UX) · Raina (Track B — Pipeline & Engine)  
**Companion Docs:** `PRD.md` · `TRD.MD` · `SPECS.MD` · `AGENTS.md`

---

## 1. Collaboration Model & Exact Folder Ownership

Ownership maps directly onto the directory structure defined in `TRD.MD`:

| Track | Owner | Exact Owned Paths (`TRD.MD`) | Responsibilities |
| :--- | :--- | :--- | :--- |
| **Track A: Bot & User Layer** | **Parnil** | `src/bot/**`, `src/domain/users/**`, `src/server.ts` | Fastify webhook/polling server, `grammY` bot setup, 6-step onboarding conversation, `/profile`, `/preferences` (incl. local resume skill extraction), `/pause`, `/delete`, MarkdownV2 card formatter, inline callbacks (`opp:*`, `pref:*`, `list:*`, `sys:*`), `/saved`, `/applied`, `/today`, `/more`, BotFather setup. |
| **Track B: Pipeline & Engine** | **Raina** | `src/ingestion/**`, `src/domain/opportunities/**`, `src/domain/matching/**`, `src/workers/**` | Repo scaffold, Prisma schema/migrations & seed script, ATS/aggregator connectors (Greenhouse, Lever, Ashby, Arbeitnow, Adzuna), normalizer, two-stage deduplication, expiry link checker, deterministic 100-pt matching engine, BullMQ queues & workers (`ingestion.poll`, `ingestion.normalize`, `catalog.expiry`, `digest.prepare`, `telegram.outbound`), Docker/VPS deploy. |
| **Shared Layer** | **Coordinated** *(Raina leads schema; Parnil reviews)* | `prisma/**`, `src/config/**`, `src/db/**`, `src/utils/**`, `docker-compose.yml`, `Dockerfile` | `prisma/schema.prisma`, migrations, `seed.ts`, `env.ts`, `taxonomy.ts`, Prisma/Redis clients, `logger.ts`, `hash.ts`. |

### Parallel Decoupling Contract
In **Phase 1**, Raina creates `prisma/seed.ts` (15–20 realistic Indian tech listings) and exports the `MatchingService` contract in `src/domain/matching/types.ts` with a stub implementation returning seeded active opportunities. This allows Parnil to build and test all of **Phase 2** and **Phase 5** locally while Raina builds **Phase 3** and **Phase 4** in parallel.

---

## 2. Pre-Coding Setup & Git Discipline

* **Separate Dev Bots (Mandatory):**
  * Parnil uses a personal dev bot (e.g., `@opryn_dev_parnil_bot`) with `BOT_MODE=polling` in local `.env`.
  * Raina uses a personal dev bot (e.g., `@opryn_dev_raina_bot`) with `BOT_MODE=polling` in local `.env`.
  * `@oprynbot` stays untouched until Phase 7 launch.
* **Local Databases:** Each machine runs PostgreSQL 16 and Redis 7 via `docker-compose.yml`.
* **Branch & PR Rules:** Protect `main` (PR required, squash-merge). Branch naming: `feat/p{phase}-c{chunk}-{slug}` or `chore/p0-{slug}`.
* **One Schema Owner at a Time:** Coordinate before editing `prisma/schema.prisma`; merge schema PRs by themselves and have the other collaborator immediately `git pull` + `npx prisma migrate dev`.
* **Antigravity Guardrail:** Follow `AGENTS.md` at the repo root so AI edits never cross track boundaries.

---

## 3. Parallel Execution Map

| Stage | Mode | Parnil (Track A) | Raina (Track B) | Sync Gate |
| :--- | :--- | :--- | :--- | :--- |
| **Stage 1** | Sequential Foundation | **Phase 0** (`BOT_MODE` bot bootstrap) + Review Phase 1 PRs | **Phase 0** (Repo scaffold, Docker, `env.ts`, `logger.ts`, DB/Redis `/health`) + **Phase 1** (Prisma migrations, `taxonomy.ts`, `seed.ts`, `MatchingService` stub) | **Gate 1:** Both machines run local Postgres/Redis + seeded DB + dev bot cleanly. |
| **Stage 2** | **Parallel Sprint 1** | **Phase 2:** Onboarding, `/profile`, `/preferences` (+ resume parser), `/pause`, `/delete` *(7 chunks)* | **Phase 3:** Source Connectors, Normalizer, Deduplication, Expiry & Queues *(7 chunks)* | **Gate 2:** Full onboarding works locally; real deduplicated listings flow into Postgres. |
| **Stage 3** | **Parallel Sprint 2** | **Phase 5:** MarkdownV2 Cards, Callbacks, `/today`, `/more`, `/saved`, `/applied`, Day-1 batch *(7 chunks)* | **Phase 4:** Deterministic 100-pt Matching Engine & Persona Tests *(6 chunks)* | **Gate 3:** Swap stub for real `MatchingService`; verify live jobs → real scores → Telegram cards. |
| **Stage 4** | Coordinated Integration | **Phase 6 (Track A):** Digest composer, empty-skip rule, idempotent `DELIVERED`, `403` `PAUSED_BLOCKED` handler | **Phase 6 (Track B):** Slot query (`digestHourIst`), `telegram.outbound` rate-limiter (`25/sec` + `429` retry), `digest.prepare` cron for 3 IST slots | **Gate 4:** End-to-end scheduled digest verified across `09:00`, `14:00`, `19:00` IST. |
| **Stage 5** | Coordinated Launch | **Phase 7 (Track A):** BotFather setup, full QA walkthrough, beta onboarding | **Phase 7 (Track B):** VPS + Caddy + Docker Compose deploy, `pg_dump` backups, `/health` alerting | **V1 Launch:** Switch to `@oprynbot` and onboard closed beta cohort. |

---

## 4. Detailed Phase & Chunk Breakdown

### Phase 0 — Project Foundation & Bot Skeleton *(Stage 1 — Sequential)*
* **Chunk 0.1 `[Raina]` — Repo, Docker & Tooling Setup:** Initialize Node 22 + TypeScript 5 (`strict: true`), ESLint/Prettier, `docker-compose.yml` (Postgres 16 + Redis 7), `.env.example` (including `BOT_MODE=polling|webhook`), and the exact `TRD.MD` folder skeleton.
  * *Verify:* `docker compose up -d`, `npm run typecheck`, and `npm run lint` pass with zero errors.
* **Chunk 0.2 `[Raina]` — Config, Logger & DB/Redis Wiring:** Implement `src/config/env.ts` (Zod), `src/utils/logger.ts` (`pino`), `src/db/client.ts` (Prisma), `src/db/redis.ts` (`ioredis`), and `GET /health` in `src/server.ts`.
  * *Verify:* `curl http://localhost:3000/health` returns `200 OK` confirming live Postgres + Redis connectivity.
* **Chunk 0.3 `[Parnil]` — `grammY` Bootstrap (`polling` & `webhook`):** Initialize `src/bot/index.ts` with error boundary, Redis session middleware, placeholder `/start`, and `BOT_MODE` switch (`polling` for local dev, Fastify webhook with `X-Telegram-Bot-Api-Secret-Token` for prod) + graceful shutdown.
  * *Verify:* Sending `/start` to Parnil's dev bot returns a reply within 2 seconds; `SIGINT` exits cleanly with code `0`.

---

### Phase 1 — Prisma Schema, Taxonomy & Parallel Stubs *(Stage 1 — Raina Leads, Parnil Reviews)*
* **Chunk 1.1 `[Raina]` — Prisma Schema & Initial Migration:** Define `User`, `Opportunity`, `UserOpportunityMatch`, `SourceSyncState`, and all enums/indexes in `prisma/schema.prisma` (excluding V2 `CompanyWatchlist`). Run initial migration.
  * *Verify:* `npx prisma migrate dev` applies cleanly on an empty database; cascading deletes on `User` work.
* **Chunk 1.2 `[Raina]` — Canonical Taxonomy & Hash Helpers:** Implement `src/config/taxonomy.ts` (role categories, canonical skill aliases, Indian city aliases) and `src/utils/hash.ts` (SHA-256 `dedupeHash` helper).
  * *Verify:* Unit tests confirm skill and city normalization produce expected canonical values.
* **Chunk 1.3 `[Raina]` — Dev Seed Script (`prisma/seed.ts`):** Create idempotent seed script inserting 15–20 realistic Indian tech jobs/internships across all role categories and work modes.
  * *Verify:* Running `npx prisma db seed` twice succeeds idempotently with 0 duplicate rows.
* **Chunk 1.4 `[Raina]` — `MatchingService` Contract & Stub:** Export `MatchingService` interface (`getMatchesForUser`, `getTodayMatches`, `getMoreMatches`) in `src/domain/matching/types.ts` with a stub returning seeded active opportunities and sample `matchReasons`.
  * *Verify:* Calling the stub returns typed matches matching `SPECS.MD`.

> **SYNC GATE 1:** Parnil pulls `main`, runs `npx prisma migrate dev && npx prisma db seed`, and confirms dev bot + DB work locally. **Parallel Sprint 1 begins.**

---

### Phase 2 — Onboarding, Preferences & Account Management *(Stage 2 — Parallel Track A: Parnil)*
**Allowed Scope:** `src/bot/**`, `src/domain/users/**`
* **Chunk 2.1 `[Parnil]` — User Service & `/start` Entry:** Implement `src/domain/users/userService.ts` (upsert user by `telegramId`, update preferences, hard-delete) and `/start` routing (new/incomplete user → onboarding; `ACTIVE` user → returning menu).
  * *Verify:* New user starts Step 1; returning `ACTIVE` user does not reset their profile.
* **Chunk 2.2 `[Parnil]` — Onboarding Steps 1–3 (`STATUS`, `OPP_TYPES`, `ROLES`):** Build `@grammyjs/conversations` + inline keyboard builders for Experience Level (maps `careerStage` + `experienceLevel`), Opportunity Types (multi-select), and Roles (multi-select up to 3) using `pref:toggle:*` and `pref:done:*`.
  * *Verify:* Multi-select buttons toggle cleanly and persist to `User`.
* **Chunk 2.3 `[Parnil]` — Onboarding Step 4 (`SKILLS`):** Handle comma-separated skill text input using `taxonomy.ts` normalization (lowercase, deduplicate, max 15).
  * *Verify:* `"React, react, Node.js, "` saves as `["react", "nodejs"]` and advances to Step 5.
* **Chunk 2.4 `[Parnil]` — Onboarding Steps 5–6 (`LOCATION`, `DIGEST_TIME`):** Build Work Mode multi-select, city input / `Any India City`, and Digest Time (`9`, `14`, `19` IST). Mark `status = ACTIVE` and show saved summary.
  * *Verify:* Completing Step 6 sets `status = ACTIVE`, `onboardingStep = null`, and saves all 8 fields.
* **Chunk 2.5 `[Parnil]` — `/profile` & `/preferences` Inline Editor:** Implement `/profile` summary view and `/preferences` field-by-field inline editor (edit any single field without restarting onboarding).
  * *Verify:* Editing one field updates only that field in Postgres and reflects immediately in `/profile`.
* **Chunk 2.6 `[Parnil]` — Local Resume Skill Extraction (`/preferences` → Upload Resume):** Install `pdf-parse` + `mammoth`, implement in-memory parse-and-discard (`max 5 MB`) in `src/domain/users/resumeParser.ts`, extract canonical skills, and prompt user confirmation before saving.
  * *Verify:* Uploading a sample PDF/DOCX extracts expected skills, prompts confirmation, and leaves zero files on disk.
* **Chunk 2.7 `[Parnil]` — `/pause` & `/delete` Commands:** Implement `/pause` (`ACTIVE` ↔ `PAUSED_USER`) and `/delete` confirmation (`sys:del_ok:confirm`) executing cascading hard-delete.
  * *Verify:* Confirming `/delete` removes the `User` and all `UserOpportunityMatch` rows; running `/start` starts fresh onboarding.

---

### Phase 3 — Source Ingestion, Normalization & Expiry *(Stage 2 — Parallel Track B: Raina)*
**Allowed Scope:** `src/ingestion/**`, `src/domain/opportunities/**`, `src/workers/**`
* **Chunk 3.1 `[Raina]` — Connector Interface & Normalizer (`src/ingestion/normalizer.ts`):** Define Zod-validated `CanonicalOpportunity` schema, pre-storage filter gates (India/Remote eligibility, tech domain, `< 30 days` age), and skill/role extraction.
  * *Verify:* Unit tests confirm messy raw payloads normalize cleanly and non-India/non-tech listings are filtered out.
* **Chunk 3.2 `[Raina]` — Two-Stage Deduplication & Upsert (`src/domain/opportunities/`):** Implement `(source, sourceJobId)` upsert + `dedupeHash` cross-source merge (ATS > Aggregator priority) while strictly separating `postedAt` from `discoveredAt`.
  * *Verify:* Ingesting identical listings twice creates 0 duplicates and never fabricates `postedAt`.
* **Chunk 3.3 `[Raina]` — Tier 1 ATS Connectors (Greenhouse, Lever, Ashby):** Implement `src/ingestion/connectors/greenhouse.ts`, `lever.ts`, and `ashby.ts` with `10s` timeout and `SourceSyncState` tracking.
  * *Verify:* Live polling of seed company boards populates normalized opportunities in Postgres.
* **Chunk 3.4 `[Raina]` — Tier 2 Aggregator Connectors (Arbeitnow, Adzuna):** Implement `arbeitnow.ts` and `adzuna.ts` with ingestion filters per `SPECS.MD`.
  * *Verify:* Both connectors run independently; a failure in one does not impact others.
* **Chunk 3.5 `[Raina]` — ATS Reconciliation & HTTP Link Checker (`src/ingestion/linkChecker.ts`):** Mark missing ATS jobs inactive during poll; implement HTTP `HEAD`/`GET` expiry checks (`404`/`410`/generic redirect) + 30-day hard TTL.
  * *Verify:* Dead/expired listings transition to `isActive = false`.
* **Chunk 3.6 `[Raina]` — BullMQ Queues & Workers (`ingestion.poll`, `ingestion.normalize`, `catalog.expiry`):** Wire repeatable BullMQ schedules (`0 */2 * * *`, `0 */6 * * *`) with retry backoff (`5s`, `25s`, `125s`) in `src/workers/`.
  * *Verify:* Running `opryn-worker` executes scheduled ingestion and expiry jobs cleanly.

> **SYNC GATE 2:** Both Phase 2 and Phase 3 merged to `main`. Pull on both machines and confirm onboarding + live ingestion run together cleanly. **Parallel Sprint 2 begins.**

---

### Phase 4 — Deterministic Matching Engine *(Stage 3 — Parallel Track B: Raina)*
**Allowed Scope:** `src/domain/matching/**`
* **Chunk 4.1 `[Raina]` — Hard Eligibility Gates:** Implement Phase 1 SQL/Prisma filter (active, India-eligible, unseen, `opportunityType` match, experience ceiling, work mode & city gate).
  * *Verify:* Senior/ineligible/already-seen listings are strictly excluded.
* **Chunk 4.2 `[Raina]` — Weighted 100-Point Scoring Function:** Implement deterministic Role + Skills + Freshness + Location scoring formula (with V2 watchlist 5 pts reallocated per synced `SPECS.MD`) and `>= 45` (digest/`/today`) / `>= 40` (`/more`) thresholds.
  * *Verify:* Strong-fit fresh listings outrank partial-fit or stale listings.
* **Chunk 4.3 `[Raina]` — Freshness Decay & `matchReasons[]` Builder:** Apply 14-day penalty / 21-day digest cutoff and generate top 2–3 human-readable `matchReasons`.
  * *Verify:* Every scored match includes accurate, concise `matchReasons`.
* **Chunk 4.4 `[Raina]` — Real `MatchingService` Implementation:** Replace Phase 1 stub with real `getMatchesForUser`, `getTodayMatches`, and `getMoreMatches` persisting `UserOpportunityMatch` rows.
  * *Verify:* Matches persist cleanly with scores and reasons.
* **Chunk 4.5 `[Raina]` — Persona Unit Test Suite:** Test 4–5 realistic Indian tech personas (React student, Python fresher, DevOps junior, etc.) against real/seeded listings.
  * *Verify:* All persona tests pass with expected rankings and reasons.

---

### Phase 5 — Opportunity Cards & On-Demand Commands *(Stage 3 — Parallel Track A: Parnil)*
**Allowed Scope:** `src/bot/**`, `src/domain/users/**`
* **Chunk 5.1 `[Parnil]` — MarkdownV2 Card Formatter (`src/bot/formatters/`):** Implement exact `PRD.md` card layout with safe MarkdownV2 escaping, optional `compensationText` omission, and honest `postedAt` vs `Spotted today` display.
  * *Verify:* Cards with special characters (`C++`, `.NET`, `₹40,000/mo`) render cleanly in Telegram without parse errors.
* **Chunk 5.2 `[Parnil]` — Inline Keyboards & Callback Router (`src/bot/callbacks/`):** Attach Row 1 (`Apply Now ↗`) and Row 2 (`Save`, `Mark Applied`, `Dismiss`) using full 36-char UUIDs (`opp:save:<uuid>`, `opp:unsave:<uuid>`, `opp:apply:<uuid>`, `opp:dismiss:<uuid>`).
  * *Verify:* Every callback parses cleanly under Telegram's 64-byte limit.
* **Chunk 5.3 `[Parnil]` — `Save` / `Unsave` / `Mark Applied` / `Dismiss` Handlers:** Persist `UserOpportunityMatch.action` + `actionUpdatedAt` and update Telegram card buttons/state inline.
  * *Verify:* Toggling Save/Unsave, marking Applied, and Dismissing persist across bot restarts.
* **Chunk 5.4 `[Parnil]` — `/today` Command (with Repeat-Tap Handling):** Return today's already-delivered matches if a digest already ran today; otherwise fetch up to 5 unseen matches (`>= 45`) and mark `DELIVERED`.
  * *Verify:* Tapping `/today` twice in one day shows today's matches instead of an empty error.
* **Chunk 5.5 `[Parnil]` — `/more` Command:** Fetch and deliver up to 3 unseen matches (`>= 40`) and mark `DELIVERED`.
  * *Verify:* `/more` returns fresh unseen cards without duplicating `/today`.
* **Chunk 5.6 `[Parnil]` — `/saved` & `/applied` Paginated Commands:** Implement paginated lists (`list:page:saved:<page>`, `list:page:applied:<page>`) via `editMessageText`.
  * *Verify:* Pagination and inline actions (`Mark Applied`, `Remove`) work cleanly.
* **Chunk 5.7 `[Parnil]` — Day-1 Onboarding Instant Batch:** Trigger up to 5 initial matches immediately upon Step 6 completion.
  * *Verify:* New users receive up to 5 relevant cards right after completing onboarding.

> **SYNC GATE 3:** Swap stub for real `MatchingService` on `main`. Run end-to-end local test: **live ingested jobs → real 100-pt scoring → `/today`, `/more`, & onboarding cards**.

---

### Phase 6 — Scheduled Daily Digest & Rate-Limited Delivery *(Stage 4 — Coordinated Integration)*
* **Chunk 6.1 `[Raina]` — Slot Query & `digest.prepare` Cron:** Schedule `digest.prepare` for all 3 IST slots (`08:30`, `13:30`, `18:30` IST for `digestHourIst` = `9`, `14`, `19`), querying only `status = ACTIVE` users and computing 5–10 unseen matches (`>= 45`).
  * *Verify:* Paused, blocked, or onboarding users are strictly excluded.
* **Chunk 6.2 `[Parnil]` — Digest Composer & Empty-Skip Rule:** Format the Daily Digest header + cards; skip silently when `matches.length === 0`; mark `DELIVERED` idempotently.
  * *Verify:* 0-match users receive zero messages; re-running a slot never double-sends.
* **Chunk 6.3 `[Raina]` — `telegram.outbound` Rate-Limited Worker:** Implement BullMQ limiter (`max: 25, duration: 1000`, `1 msg/sec` per chat) and `429 retry_after` delay handling.
  * *Verify:* Simulated `429` responses delay and retry cleanly.
* **Chunk 6.4 `[Parnil]` — Blocked-Bot (`403`) Handler:** Catch Telegram `403 Forbidden` inside the outbound sender, flip `User.status = PAUSED_BLOCKED`, and continue batch processing.
  * *Verify:* One blocked user never stalls the digest queue for other users.

> **SYNC GATE 4:** End-to-end digest delivery verified locally across all 3 IST slots (active, paused, 0-match, blocked test users).

---

### Phase 7 — QA, BotFather Setup & V1 Production Launch *(Stage 5 — Coordinated Launch)*
* **Chunk 7.1 `[Parnil]` — BotFather Configuration:** Upload Opryn avatar (dark background for Telegram light/dark mode), set official **About**, **Description**, and register all 9 V1 commands on `@oprynbot`.
* **Chunk 7.2 `[Raina]` — Production VPS, Caddy & Docker Compose Deploy:** Deploy `caddy`, `opryn-api` (`BOT_MODE=webhook`), `opryn-worker`, `postgres`, and `redis` on Mumbai VPS with daily `pg_dump` backups and `/health` uptime ping.
* **Chunk 7.3 `[Parnil]` — Full End-to-End QA Pass:** Verify all 9 commands, resume upload, card buttons, pagination, `/pause`, and `/delete` in production.
* **Chunk 7.4 `[Both]` — 72-Hour Soak Test & Closed Beta Launch:** Run 3 full days of scheduled ingestion, expiry, and digests on personal accounts, then onboard 10–20 students/freshers to `@oprynbot`.