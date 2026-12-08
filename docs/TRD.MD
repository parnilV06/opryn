# Opryn (`@oprynbot`) — Technical Requirements Document (TRD)

**Version:** 1.1 (V1 Locked Baseline — Synced with `PRD.md`, `SPECS.md` & `V1-IMPLEMENTATION-PLAN.md`)  
**Status:** Approved for Implementation  
**Product:** Opryn — Opportunities Right Now! (`@oprynbot`)

---

## 1. Architectural Philosophy & V1 Constraints

Opryn V1 is a **modular monolith** built for speed, reliability, and low operational overhead. It avoids premature microservices, heavy LLM dependencies in the hot path, and brittle web scraping.

* **Core Principles:**
  * **Deterministic First:** Matching, ranking, and deduplication rely on deterministic rules, structured metadata, and weighted scoring. Optional lightweight LLM extraction runs asynchronously *only* during ingestion normalization when structured fields are missing.
  * **Telegram-Native UX:** All user state transitions, onboarding, and opportunity actions happen via inline keyboards and clean callback payloads inside Telegram.
  * **Zero-Cost/Low-Cost V1 Infra:** Designed to run reliably on a single modest VPS (`2 vCPU / 4 GB RAM`) using Docker Compose.
  * **Privacy by Design:** Resumes are parsed in memory and immediately discarded, stripped of raw PII before long-term caching, and all user data is deletable on user command (`/delete`).

---

## 2. Finalized V1 Tech Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Language** | TypeScript 5.x (Strict mode) | End-to-end type safety across bot handlers, workers, and DB models. |
| **Runtime** | Node.js 22 LTS | Native `fetch`, stable worker threads, strong ecosystem support. |
| **Bot Framework** | `grammY` + `@grammyjs/conversations` | Clean middleware pipeline, built-in session support, strong TypeScript types. |
| **HTTP Server** | Fastify | Lightweight webhook receiver (Telegram updates) + internal `/health` & metrics endpoints. |
| **Database** | PostgreSQL 16 (`pgvector` ready) | ACID compliance, `JSONB` for flexible source payloads, GIN indexes for skill arrays. |
| **ORM & Migrations** | Prisma ORM | Declarative schema, type-safe queries, predictable migration history. |
| **Queue & Cache** | Redis 7 + BullMQ | Reliable cron-scheduled ingestion, retry backoff, rate limiting, and session storage. |
| **Resume Parsing** | `pdf-parse` + `mammoth` | Fast, local text extraction from PDF/DOCX without external API latency or PII leakage. |
| **Object Storage** | Cloudflare R2 (Optional / Deferred) | V1 defaults strictly to in-memory parse-and-discard; no raw resume retention. |
| **Validation** | Zod | Strict runtime validation for external job feeds, user inputs, and callback payloads. |
| **Deployment** | Docker + Docker Compose + Caddy | Single-command deployment, automatic HTTPS for Telegram webhooks. |

---

## 3. System Architecture & Service Boundaries

Even as a single deployable repository, the codebase enforces strict internal module boundaries so background workers and the bot interface never tightly couple.

```text
+-------------------------------------------------------------------+
|                        Telegram Cloud API                         |
+---------------------------------+---------------------------------+
                                  | HTTPS Webhook (Prod) / Polling (Local Dev)
                                  v
+-------------------------------------------------------------------+
|                     1. Bot Interface Layer                        |
|  - Command Routers (/start, /today, /preferences, /saved, etc.)   |
|  - Onboarding Conversation State Machine (Redis-backed)           |
|  - Inline Keyboard Callback Dispatcher                            |
|  - Message Formatter & Rate-Limited Sender                        |
+---------------------------------+---------------------------------+
                                  | Internal Domain Calls
                                  v
+-------------------------------------------------------------------+
|                     2. Core Domain Services                       |
|  - User & Profile Service (Preferences, Resume Skill Extraction)  |
|  - Opportunity Catalog Service (Query, Bookmark, Applied State)   |
|  - Deterministic Matching Engine (Scoring & Reason Generator)     |
+---------------------------------+---------------------------------+
                                  |
                 +----------------+----------------+
                 v                                 v
+---------------------------------+ +-------------------------------+
|       PostgreSQL 16 DB          | |      Redis 7 & BullMQ       |
|  - Users & Profiles             | |  - Bot Sessions               |
|  - Canonical Opportunities      | |  - Ingestion Queues           |
|  - UserOpportunityMatches       | |  - Digest Dispatch Queue      |
|  - SourceSyncState              | |  - Telegram Rate Limiter      |
+---------------------------------+ +---------------+---------------+
                                                    |
                                                    v
+-------------------------------------------------------------------+
|                   3. Background Worker Process                    |
|  - Source Connectors (Greenhouse, Lever, Ashby, Arbeitnow, etc.)  |
|  - Normalization & Deduplication Pipeline                         |
|  - Freshness & Link Availability Checker                          |
|  - Daily Digest Batch Generator                                   |
+-------------------------------------------------------------------+
```

### Process Topology & Bot Modes
Two Node.js processes run from the same codebase in production:
1. **`opryn-api` (Web/Bot Process):** Runs Fastify + `grammY` and serves `/health`.
   * **`BOT_MODE=polling` (Local Dev):** Uses Telegram long polling so developers can test locally without HTTPS tunnels or ngrok.
   * **`BOT_MODE=webhook` (Production):** Receives Telegram updates via Fastify HTTPS webhook (`https://bot.opryn.in/webhook`).
2. **`opryn-worker` (Background Worker Process):** Runs BullMQ workers for source polling, normalization, expiry verification, and scheduled digest delivery.

---

## 4. Repository & Folder Structure

```text
opryn/
├── prisma/
│   ├── schema.prisma              # Database schema & indexes
│   ├── migrations/                # Versioned SQL migrations
│   └── seed.ts                    # Initial company boards & dev seed opportunities
├── src/
│   ├── config/
│   │   ├── env.ts                 # Zod-validated environment variables
│   │   └── taxonomy.ts            # Canonical roles, skills, & Indian city aliases
│   ├── db/
│   │   ├── client.ts              # Prisma singleton
│   │   └── redis.ts               # ioredis connection factory
│   ├── bot/
│   │   ├── index.ts               # grammY bot setup, error boundary, middleware
│   │   ├── commands/              # /start, /today, /more, /profile, /saved, /applied, /pause, /delete
│   │   ├── conversations/         # Multi-step onboarding & preference editors
│   │   ├── callbacks/             # Inline button handlers (save, unsave, apply, dismiss, page, delete)
│   │   ├── formatters/            # MarkdownV2 escaping & Opportunity Card templates
│   │   └── keyboards/             # Reusable InlineKeyboard builders
│   ├── domain/
│   │   ├── users/                 # Profile CRUD, resume parser, skill normalizer
│   │   ├── opportunities/         # Deduplication hash, freshness rules, state transitions
│   │   └── matching/              # Deterministic scoring engine & match explanation builder
│   ├── ingestion/
│   │   ├── connectors/            # Source adapters (greenhouse.ts, lever.ts, ashby.ts, arbeitnow.ts, adzuna.ts)
│   │   ├── normalizer.ts          # Maps raw source payloads -> CanonicalOpportunity
│   │   └── linkChecker.ts         # HTTP HEAD/GET availability & expiry verification
│   ├── workers/
│   │   ├── index.ts               # BullMQ worker bootstrap
│   │   ├── queues.ts              # Queue definitions & repeatable cron schedules
│   │   └── jobs/                  # ingestSource.job.ts, expireCheck.job.ts, sendDigest.job.ts
│   ├── server.ts                  # Fastify entrypoint (webhooks + healthcheck)
│   └── utils/
│       ├── logger.ts              # Structured JSON logger (pino)
│       └── hash.ts                # SHA-256 fingerprinting helpers
├── docker-compose.yml
├── Dockerfile
├── AGENTS.md
├── package.json
└── tsconfig.json
```

---

## 5. Scheduling & Queue Topology (BullMQ)

All background jobs are idempotent and tracked via BullMQ.

| Queue Name | Trigger / Schedule | Concurrency | Purpose |
| :--- | :--- | :--- | :--- |
| `ingestion.poll` | Every 2 hours (`0 */2 * * *`) | 3 | Fetches listings from configured APIs and ATS company boards. |
| `ingestion.normalize` | Event-driven (per batch) | 5 | Normalizes fields, extracts skills, deduplicates, and upserts to Postgres. |
| `catalog.expiry` | Every 6 hours (`0 */6 * * *`) | 5 | Checks active listings older than 7 days via HTTP status / ATS endpoint check. |
| `digest.prepare` | 3 daily IST slots (`30 8,13,18 * * *` IST) | 2 | Queries `ACTIVE` users matching `digestHourIst` (`9`, `14`, or `19`), runs matching engine, and enqueues top 5–10 unseen matches (`>= 45`). |
| `telegram.outbound` | Continuous (Rate-limited) | 1 | Sends messages respecting Telegram limits (`<= 25 msg/sec` global, `1 msg/sec` per chat). |

---

## 6. Reliability, Rate Limiting & Error Handling

* **Telegram Rate-Limit Compliance:** All outbound notifications pass through `telegram.outbound` with a BullMQ limiter (`max: 25, duration: 1000`). If Telegram returns `429 Too Many Requests`, the job reads `parameters.retry_after` and delays execution cleanly.
* **Blocked User Handling:** If Telegram returns `403 Forbidden: bot was blocked by the user`, the user's `status` is immediately flipped to `PAUSED_BLOCKED` so future digests do not waste queue cycles.
* **Source Isolation:** Each ATS board or API runs as an independent job payload. If one company's Greenhouse endpoint fails or times out (`10s` timeout), other connectors proceed unaffected.
* **Dead-Letter Retention:** Failed BullMQ jobs retry 3 times with exponential backoff (`5s`, `25s`, `125s`) and retain the last 500 failed jobs in Redis for inspection.
* **Graceful Shutdown:** Both `opryn-api` and `opryn-worker` trap `SIGTERM`/`SIGINT`, drain active HTTP requests/BullMQ jobs, and close Postgres/Redis pools cleanly.

---

## 7. Privacy & Security Posture

1. **Webhook Verification:** Fastify validates the `X-Telegram-Bot-Api-Secret-Token` header on every incoming webhook request before passing updates to `grammY`.
2. **Minimal Data Footprint:** Opryn stores only the user's Telegram `chatId`, first name, and structured career preferences. Phone numbers and emails are never requested.
3. **Resume Handling (Parse-and-Discard Default):**
   * When a user uploads a PDF/DOCX resume, the file is downloaded over HTTPS into memory (`max 5 MB`), parsed for canonical skills, and immediately discarded from memory.
   * Extracted skills are shown to the user for confirmation before saving to their profile.
4. **Right to Erasure (`/delete`):** Users can permanently delete their profile, preferences, saved items, and match history in one confirmed action (`sys:del_ok:confirm`).
5. **Secrets Management:** Bot tokens, database credentials, and API keys are injected strictly via environment variables—never logged or committed.

---

## 8. Deployment Setup (V1 Production)

* **Infrastructure:** Single Ubuntu 24.04 LTS VPS (`2 vCPU, 4 GB RAM, 40 GB NVMe`) in Mumbai (`ap-south-1` / equivalent) for low latency to Indian users and ATS endpoints.
* **Container Topology (`docker-compose.yml`):**
  * `caddy`: Reverse proxy handling TLS certificates and routing `https://bot.opryn.in/webhook` -> `opryn-api:3000`.
  * `opryn-api`: Fastify + `grammY` container (`BOT_MODE=webhook`).
  * `opryn-worker`: BullMQ background worker container.
  * `postgres`: PostgreSQL 16 with persistent volume + daily `pg_dump` cron backup.
  * `redis`: Redis 7 with `appendonly yes` persistence.
* **Observability:** Structured JSON logs via `pino` + lightweight Uptime Kuma / Healthchecks.io ping on `/health` (verifies Postgres + Redis connectivity).