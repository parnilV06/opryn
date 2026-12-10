# OPRYN — V1 Implementation Plan

**Product Name:** Opryn (*Opportunities Right Now!*)  
**Telegram Bot:** `@oprynbot`  
**Document Version:** 2.2 (Solo Build Plan — Synced with `PRD.MD`, `TRD.MD` & `SPECS.MD`)  
**Status:** Approved for Implementation  
**Developer:** Parnil (Solo Developer)  
**Companion Docs:** `PRD.MD` · `TRD.MD` · `SPECS.MD` · `AGENTS.md`

---

## 1. Solo Build Strategy & Module Scope

Opryn V1 is a **modular monolith** built sequentially by a single developer across all modules defined in `TRD.MD`:

* **Bot & User Layer:** `src/bot/**`, `src/domain/users/**`, `src/server.ts`
* **Pipeline & Matching Engine:** `src/ingestion/**`, `src/domain/opportunities/**`, `src/domain/matching/**`, `src/workers/**`
* **Shared Core & Infrastructure:** `prisma/**`, `src/config/**`, `src/db/**`, `src/utils/**`, `docker-compose.yml`, `Dockerfile`

### Streamlined Build Approach
* **No `MatchingService` Mock Stub Needed:** Because work proceeds sequentially in one codebase, Phase 4 builds the real deterministic `MatchingService` directly before Phase 5 wires opportunity cards and discovery commands (`/today`, `/more`, Day-1 onboarding batch).
* **Lightweight Dev Seed Script (`prisma/seed.ts`):** Retained in Phase 1 solely for fast local bot and matching testing with 15–20 realistic Indian tech listings.

---

## 2. Pre-Coding Setup & Solo Git Workflow

* **Single Dev Bot:** Use one personal dev bot token in local `.env` with `BOT_MODE=polling`. Keep `@oprynbot` untouched until Phase 7 launch.
* **Local Databases:** Run PostgreSQL 16 and Redis 7 locally via `docker-compose.yml`.
* **Simple Git Workflow:** Create a short-lived feature branch per phase or chunk (`feat/p{phase}-c{chunk}-{slug}` or `chore/p0-{slug}`), run `npm run typecheck`, `npm run lint`, and the chunk's `Verify:` check, then merge directly into `main`.
* **AI Coding Guardrail:** Follow `docs/AGENTS.md` so each session implements only the active chunk and adheres strictly to `PRD.MD`, `TRD.MD`, and `SPECS.MD`.

---

## 3. Sequential Phase Roadmap

| Phase | Focus | Key Deliverables | Milestone Check |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Project Foundation & Bot Skeleton | Repo scaffold, Docker, `env.ts`, `logger.ts`, DB/Redis `/health`, `grammY` bootstrap (`polling`/`webhook`) | Local Postgres/Redis up, `/health` returns `200`, dev bot replies to `/start` |
| **Phase 1** | Schema, Taxonomy & Seed Data | `prisma/schema.prisma` + migration, `taxonomy.ts`, `hash.ts`, `prisma/seed.ts` | Migrations apply cleanly; `prisma db seed` idempotently inserts 15–20 test listings |
| **Phase 2** | Onboarding, Preferences & Account Management | `userService.ts`, `/start` 6-step onboarding, `/profile`, `/preferences`, in-memory resume parser, `/pause`, `/delete` | Full onboarding, profile editing, resume skill extraction, and account deletion work on dev bot |
| **Phase 3** | Source Ingestion, Normalization & Expiry | Normalizer + filter gates, 2-stage dedupe, Greenhouse/Lever/Ashby/Arbeitnow/Adzuna connectors, link checker, BullMQ ingestion/expiry workers | Real deduplicated opportunities flow into Postgres and expired links deactivate |
| **Phase 4** | Deterministic Matching Engine | Hard eligibility gates, 100-pt weighted scoring, freshness decay & `matchReasons`, `MatchingService`, persona unit tests | Real scoring & persona tests pass against seeded and live opportunities |
| **Phase 5** | Opportunity Cards & On-Demand Commands | MarkdownV2 formatter, inline callbacks (`opp:*`), `/today`, `/more`, `/saved`, `/applied`, Day-1 onboarding batch | Live/seeded jobs score cleanly and render interactive cards in Telegram |
| **Phase 6** | Scheduled Daily Digest & Rate-Limited Delivery | `digest.prepare` cron (3 IST slots), digest composer + empty-skip rule, `telegram.outbound` rate-limiter (`25/sec` + `429`), `403` `PAUSED_BLOCKED` handler | End-to-end scheduled digests verified across `09:00`, `14:00`, `19:00` IST |
| **Phase 7** | QA, BotFather Setup & V1 Production Launch | BotFather setup on `@oprynbot`, VPS + Caddy + Docker Compose deploy, full QA pass, 72-hr soak test & closed beta | Production `@oprynbot` live and verified with beta cohort |

---

## 4. Detailed Phase & Chunk Breakdown

### Phase 0 — Project Foundation & Bot Skeleton
* **Chunk 0.1 — Repo, Docker & Tooling Setup:** Initialize Node 22 + TypeScript 5 (`strict: true`), ESLint/Prettier, `docker-compose.yml` (Postgres 16 + Redis 7), `.env.example` (including `BOT_MODE=polling|webhook`), and the exact `TRD.MD` folder skeleton.
  * *Verify:* `docker compose up -d`, `npm run typecheck`, and `npm run lint` pass with zero errors.
* **Chunk 0.2 — Config, Logger & DB/Redis Wiring:** Implement `src/config/env.ts` (Zod), `src/utils/logger.ts` (`pino`), `src/db/client.ts` (Prisma), `src/db/redis.ts` (`ioredis`), and `GET /health` in `src/server.ts`.
  * *Verify:* `curl http://localhost:3000/health` returns `200 OK` confirming live Postgres + Redis connectivity.
* **Chunk 0.3 — `grammY` Bootstrap (`polling` & `webhook`):** Initialize `src/bot/index.ts` with error boundary, Redis session middleware, placeholder `/start`, and `BOT_MODE` switch (`polling` for local dev, Fastify webhook with `X-Telegram-Bot-Api-Secret-Token` for prod) + graceful shutdown.
  * *Verify:* Sending `/start` to the local dev bot returns a reply within 2 seconds; `SIGINT` exits cleanly with code `0`.

---

### Phase 1 — Prisma Schema, Taxonomy & Seed Data
* **Chunk 1.1 — Prisma Schema & Initial Migration:** Define `User`, `Opportunity`, `UserOpportunityMatch`, `SourceSyncState`, and all enums/indexes in `prisma/schema.prisma` (excluding V2 `CompanyWatchlist`). Run initial migration.
  * *Verify:* `npx prisma migrate dev` applies cleanly on an empty database; cascading deletes on `User` work.
* **Chunk 1.2 — Canonical Taxonomy & Hash Helpers:** Implement `src/config/taxonomy.ts` (role categories, canonical skill aliases, Indian city aliases) and `src/utils/hash.ts` (SHA-256 `dedupeHash` helper).
  * *Verify:* Unit tests confirm skill and city normalization produce expected canonical values.
* **Chunk 1.3 — Dev Seed Script (`prisma/seed.ts`):** Create an idempotent seed script inserting 15–20 realistic Indian tech jobs/internships across all role categories and work modes for fast local bot and matching tests.
  * *Verify:* Running `npx prisma db seed` twice succeeds idempotently with 0 duplicate rows.

---

### Phase 2 — Onboarding, Preferences & Account Management
* **Chunk 2.1 — User Service & `/start` Entry:** Implement `src/domain/users/userService.ts` (upsert user by `telegramId`, update preferences, hard-delete) and `/start` routing (new/incomplete user → onboarding; `ACTIVE` user → returning menu).
  * *Verify:* New user starts Step 1; returning `ACTIVE` user does not reset their profile.
* **Chunk 2.2 — Onboarding Steps 1–3 (`STATUS`, `OPP_TYPES`, `ROLES`):** Build `@grammyjs/conversations` + inline keyboard builders for Experience Level (maps `careerStage` + `experienceLevel`), Opportunity Types (multi-select), and Roles (multi-select up to 3) using `pref:toggle:*` and `pref:done:*`.
  * *Verify:* Multi-select buttons toggle cleanly and persist to `User`.
* **Chunk 2.3 — Onboarding Step 4 (`SKILLS`):** Handle comma-separated skill text input using `taxonomy.ts` normalization (lowercase, deduplicate, max 15).
  * *Verify:* `"React, react, Node.js, "` saves as `["react", "nodejs"]` and advances to Step 5.
* **Chunk 2.4 — Onboarding Steps 5–6 (`LOCATION`, `DIGEST_TIME`):** Build Work Mode multi-select, city input / `Any India City`, and Digest Time (`9`, `14`, `19` IST). Mark `status = ACTIVE` and show saved summary.
  * *Verify:* Completing Step 6 sets `status = ACTIVE`, `onboardingStep = null`, and saves all 8 fields.
* **Chunk 2.5 — `/profile` & `/preferences` Inline Editor:** Implement `/profile` summary view and `/preferences` field-by-field inline editor (edit any single field without restarting onboarding).
  * *Verify:* Editing one field updates only that field in Postgres and reflects immediately in `/profile`.
* **Chunk 2.6 — Local Resume Skill Extraction (`/preferences` → Upload Resume):** Install `pdf-parse` + `mammoth`, implement in-memory parse-and-discard (`max 5 MB`) in `src/domain/users/resumeParser.ts`, extract canonical skills, and prompt user confirmation before saving.
  * *Verify:* Uploading a sample PDF/DOCX extracts expected skills, prompts confirmation, and leaves zero files on disk.
* **Chunk 2.7 — `/pause` & `/delete` Commands:** Implement `/pause` (`ACTIVE` ↔ `PAUSED_USER`) and `/delete` confirmation (`sys:del_ok:confirm`) executing cascading hard-delete.
  * *Verify:* Confirming `/delete` removes the `User` and all `UserOpportunityMatch` rows; running `/start` starts fresh onboarding.

---

### Phase 3 — Source Ingestion, Normalization & Expiry
* **Chunk 3.1 — Connector Interface & Normalizer (`src/ingestion/normalizer.ts`):** Define Zod-validated `CanonicalOpportunity` schema, pre-storage filter gates (India/Remote eligibility, tech domain, `< 30 days` age), and skill/role extraction.
  * *Verify:* Unit tests confirm messy raw payloads normalize cleanly and non-India/non-tech listings are filtered out.
* **Chunk 3.2 — Two-Stage Deduplication & Upsert (`src/domain/opportunities/`):** Implement `(source, sourceJobId)` upsert + `dedupeHash` cross-source merge (ATS > Aggregator priority) while strictly separating `postedAt` from `discoveredAt`.
  * *Verify:* Ingesting identical listings twice creates 0 duplicates and never fabricates `postedAt`.
* **Chunk 3.3 — Tier 1 ATS Connectors (Greenhouse, Lever, Ashby):** Implement `src/ingestion/connectors/greenhouse.ts`, `lever.ts`, and `ashby.ts` with `10s` timeout and `SourceSyncState` tracking.
  * *Verify:* Live polling of seed company boards populates normalized opportunities in Postgres.
* **Chunk 3.4 — Tier 2 Aggregator Connectors (Arbeitnow, Adzuna):** Implement `arbeitnow.ts` and `adzuna.ts` with ingestion filters per `SPECS.MD`.
  * *Verify:* Both connectors run independently; a failure in one does not impact others.
* **Chunk 3.5 — ATS Reconciliation & HTTP Link Checker (`src/ingestion/linkChecker.ts`):** Mark missing ATS jobs inactive during poll; implement HTTP `HEAD`/`GET` expiry checks (`404`/`410`/generic redirect) + 30-day hard TTL.
  * *Verify:* Dead/expired listings transition to `isActive = false`.
* **Chunk 3.6 — BullMQ Queues & Workers (`ingestion.poll`, `ingestion.normalize`, `catalog.expiry`):** Wire repeatable BullMQ schedules (`0 */2 * * *`, `0 */6 * * *`) with retry backoff (`5s`, `25s`, `125s`) in `src/workers/`.
  * *Verify:* Running `opryn-worker` executes scheduled ingestion and expiry jobs cleanly.

---

### Phase 4 — Deterministic Matching Engine
* **Chunk 4.1 — Hard Eligibility Gates:** Implement Phase 1 SQL/Prisma filter (active, India-eligible, unseen, `opportunityType` match, experience ceiling, work mode & city gate).
  * *Verify:* Senior/ineligible/already-seen listings are strictly excluded.
* **Chunk 4.2 — Weighted 100-Point Scoring Function:** Implement deterministic Role + Skills + Freshness + Location scoring formula (with V2 watchlist 5 pts reallocated per `SPECS.MD`) and `>= 45` (digest/`/today`) / `>= 40` (`/more`) thresholds.
  * *Verify:* Strong-fit fresh listings outrank partial-fit or stale listings.
* **Chunk 4.3 — Freshness Decay & `matchReasons[]` Builder:** Apply 14-day penalty / 21-day digest cutoff and generate top 2–3 human-readable `matchReasons`.
  * *Verify:* Every scored match includes accurate, concise `matchReasons`.
* **Chunk 4.4 — `MatchingService` Implementation:** Define `MatchingService` in `src/domain/matching/types.ts` and implement `getMatchesForUser`, `getTodayMatches`, and `getMoreMatches` persisting `UserOpportunityMatch` rows.
  * *Verify:* Matches persist cleanly with scores and reasons matching `SPECS.MD`.
* **Chunk 4.5 — Persona Unit Test Suite:** Test 4–5 realistic Indian tech personas (React student, Python fresher, DevOps junior, etc.) against real/seeded listings.
  * *Verify:* All persona tests pass with expected rankings and reasons.

---

### Phase 5 — Opportunity Cards & On-Demand Commands
* **Chunk 5.1 — MarkdownV2 Card Formatter (`src/bot/formatters/`):** Implement exact `PRD.MD` card layout with safe MarkdownV2 escaping, optional `compensationText` omission, and honest `postedAt` vs `Spotted today` display.
  * *Verify:* Cards with special characters (`C++`, `.NET`, `₹40,000/mo`) render cleanly in Telegram without parse errors.
* **Chunk 5.2 — Inline Keyboards & Callback Router (`src/bot/callbacks/`):** Attach Row 1 (`Apply Now ↗`) and Row 2 (`Save`, `Mark Applied`, `Dismiss`) using full 36-char UUIDs (`opp:save:<uuid>`, `opp:unsave:<uuid>`, `opp:apply:<uuid>`, `opp:dismiss:<uuid>`).
  * *Verify:* Every callback parses cleanly under Telegram's 64-byte limit.
* **Chunk 5.3 — `Save` / `Unsave` / `Mark Applied` / `Dismiss` Handlers:** Persist `UserOpportunityMatch.action` + `actionUpdatedAt` and update Telegram card buttons/state inline.
  * *Verify:* Toggling Save/Unsave, marking Applied, and Dismissing persist across bot restarts.
* **Chunk 5.4 — `/today` Command (with Repeat-Tap Handling):** Return today's already-delivered matches if a digest already ran today; otherwise fetch up to 5 unseen matches (`>= 45`) and mark `DELIVERED`.
  * *Verify:* Tapping `/today` twice in one day shows today's matches instead of an empty error.
* **Chunk 5.5 — `/more` Command:** Fetch and deliver up to 3 unseen matches (`>= 40`) and mark `DELIVERED`.
  * *Verify:* `/more` returns fresh unseen cards without duplicating `/today`.
* **Chunk 5.6 — `/saved` & `/applied` Paginated Commands:** Implement paginated lists (`list:page:saved:<page>`, `list:page:applied:<page>`) via `editMessageText`.
  * *Verify:* Pagination and inline actions (`Mark Applied`, `Remove`) work cleanly.
* **Chunk 5.7 — Day-1 Onboarding Instant Batch:** Trigger up to 5 initial matches via `MatchingService` immediately upon Step 6 completion.
  * *Verify:* New users receive up to 5 relevant cards right after completing onboarding.

---

### Phase 6 — Scheduled Daily Digest & Rate-Limited Delivery
* **Chunk 6.1 — Slot Query & `digest.prepare` Cron:** Schedule `digest.prepare` for all 3 IST slots (`08:30`, `13:30`, `18:30` IST for `digestHourIst` = `9`, `14`, `19`), querying only `status = ACTIVE` users and computing 5–10 unseen matches (`>= 45`).
  * *Verify:* Paused, blocked, or onboarding users are strictly excluded.
* **Chunk 6.2 — Digest Composer & Empty-Skip Rule:** Format the Daily Digest header + cards; skip silently when `matches.length === 0`; mark `DELIVERED` idempotently.
  * *Verify:* 0-match users receive zero messages; re-running a slot never double-sends.
* **Chunk 6.3 — `telegram.outbound` Rate-Limited Worker:** Implement BullMQ limiter (`max: 25, duration: 1000`, `1 msg/sec` per chat) and `429 retry_after` delay handling.
  * *Verify:* Simulated `429` responses delay and retry cleanly.
* **Chunk 6.4 — Blocked-Bot (`403`) Handler:** Catch Telegram `403 Forbidden` inside the outbound sender, flip `User.status = PAUSED_BLOCKED`, and continue batch processing.
  * *Verify:* One blocked user never stalls the digest queue for other users; end-to-end delivery succeeds across `09:00`, `14:00`, and `19:00` IST slots for active, paused, 0-match, and blocked test users.

---

### Phase 7 — QA, BotFather Setup & V1 Production Launch
* **Chunk 7.1 — BotFather Configuration:** Upload Opryn avatar (dark background for Telegram light/dark mode), set official **About**, **Description**, and register all 9 V1 commands on `@oprynbot`.
  * *Verify:* `@oprynbot` displays the official avatar, About/Description copy, and all 9 autocomplete commands in Telegram.
* **Chunk 7.2 — Production VPS, Caddy & Docker Compose Deploy:** Deploy `caddy`, `opryn-api` (`BOT_MODE=webhook`), `opryn-worker`, `postgres`, and `redis` on Mumbai VPS with daily `pg_dump` backups and `/health` uptime ping.
  * *Verify:* Production HTTPS `/health` returns `200 OK`, Telegram webhook is registered with secret token, and daily `pg_dump` backup job completes cleanly.
* **Chunk 7.3 — Full End-to-End QA Pass:** Verify all 9 commands, resume upload, card buttons, pagination, `/pause`, and `/delete` in production.
  * *Verify:* All 9 commands and inline callbacks pass end-to-end against production without errors in `opryn-api` or `opryn-worker` logs.
* **Chunk 7.4 — 72-Hour Soak Test & Closed Beta Launch:** Run 3 full days of scheduled ingestion, expiry, and digests on personal test account(s), then onboard 10–20 students/freshers to `@oprynbot`.
  * *Verify:* 72 hours pass with zero unhandled worker crashes, accurate expiry transitions, and clean scheduled digests before inviting beta users.
