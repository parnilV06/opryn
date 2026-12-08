# OPRYN — V1 Implementation Plan

**Product Name:** Opryn (*Opportunities Right Now!*)  
**Telegram Bot:** `@oprynbot`  
**Document Version:** 2.0 (2-Person Parallel Chunked Roadmap)  
**Status:** Draft for Approval  
**Collaborators:** Parnil (Track A — Bot & UX) · Raina (Track B — Pipeline & Engine)  
**Companion Docs:** `PRD.md` · `TRD.md` · `SPECS.md`

---

## 1. Collaboration Model & Ownership Split

To let both collaborators build simultaneously on separate machines without merge conflicts, the codebase is split into two independent tracks connected by a thin shared layer.

| Track | Owner | Owned Directories *(align with `TRD.md`)* | Responsibilities |
| :--- | :--- | :--- | :--- |
| **Track A: Bot & User Layer** | **Parnil** | `src/bot/`, `src/users/` | Telegram bot setup, onboarding state machine, `/profile`, `/preferences`, `/pause`, `/delete`, opportunity card rendering, inline buttons (`Save`/`Applied`/`Dismiss`), `/saved`, `/applied`, `/today`, `/more`, digest formatting & Telegram delivery handlers, BotFather config. |
| **Track B: Pipeline & Engine** | **Raina** | `src/sources/`, `src/pipeline/`, `src/matching/`, `src/jobs/` | Repo/infra scaffold, DB migrations & seed script, source adapters, normalization, deduplication, freshness & expiry jobs, deterministic matching & scoring engine, queue/cron scheduling, production Docker/VPS deployment & backups. |
| **Shared Layer** | **Coordinated** *(Raina leads schema; Parnil reviews)* | `src/db/`, `src/shared/`, `docs/` | Database schema & migrations, shared TypeScript interfaces/DTOs (including the `MatchingService` contract), env/config loader, structured logger. |

### Key Decoupling Mechanism
In **Phase 1**, Raina creates a **dev seed script** (15–20 realistic Indian tech listings) and a **mock `MatchingService` stub** behind the exact interface defined in `SPECS.md`. This unlocks **100% parallel development** in Stages 2 and 3: Parnil can build and test the entire Telegram UX, cards, and commands locally without waiting for live scrapers or the final scoring engine.

---

## 2. Pre-Coding Setup & Collaboration Rules

Complete these rules before starting **Phase 0, Chunk 0.1**:

### 2.1 Alignment Gate (Stage 0)
* [ ] `PRD.md` & `V1-IMPLEMENTATION-PLAN.md` approved by both Parnil and Raina.
* [ ] `TRD.md` & `SPECS.md` finalized (exact tech stack, directory tree, DB ERD, V1 sources, deduplication rules, matching weights, callback payloads).
* [ ] Both collaborators agree on exact folder paths for Track A, Track B, and Shared Layer.

### 2.2 Machine & Environment Isolation
* **Separate Dev Bots (Mandatory):** Telegram rejects two machines polling the same token (`409 Conflict`).
  * **Parnil** creates a personal dev bot via `@BotFather` (e.g., `@opryn_dev_parnil_bot`) for local `.env`.
  * **Raina** creates a personal dev bot via `@BotFather` (e.g., `@opryn_dev_raina_bot`) for local `.env`.
  * **`@oprynbot`** stays untouched until Phase 7 launch.
* **Local Databases:** Each collaborator runs Postgres/Redis locally via the repo's `docker-compose.yml`. Never share a live dev database during active coding.
* **Secrets:** Commit `.env.example` (blank keys); keep `.env` in `.gitignore`.

### 2.3 Git & Schema Discipline
* **Protect `main`:** No direct pushes to `main`. All work lands via Pull Requests (**Squash and merge**).
* **Branch Naming:** `feat/p{phase}-c{chunk}-{short-slug}` (e.g., `feat/p2-c2-onboarding-steps` or `feat/p3-c3-first-source`).
* **Small, Frequent PRs:** Merge every 1–2 chunks so branches stay short-lived and conflict-free.
* **One Schema Owner at a Time:** Never edit `src/db/` or migrations silently. Ping your collaborator first, merge schema PRs by themselves, and have the other person immediately `git pull origin main` and run migrations.

### 2.4 Daily Antigravity-Safe Execution Loop
Run this loop for every chunk to prevent AI coding agents from refactoring files outside your track:
1. **Sync:** `git checkout main && git pull origin main`
2. **Branch:** `git checkout -b feat/pX-cY-short-name`
3. **Prompt Antigravity with hard boundaries:**
   > *"Read `/docs/PRD.md`, `/docs/TRD.md`, `/docs/SPECS.md`, and `/docs/V1-IMPLEMENTATION-PLAN.md`. Implement Phase X, Chunk Y only. **Strict boundary:** Only create or modify files inside `<your owned directories>`. Do not touch `<teammate's directories>` or database migrations."*
4. **Verify:** Run the chunk's **Verify** check + `git status` to confirm no out-of-lane edits occurred.
5. **PR & Merge:** Push branch, open PR for quick sanity review, squash-merge into `main`, delete branch.

---

## 3. Parallel Execution Map

Phases 0–1 establish the shared foundation sequentially. Phases 2–5 run fully in parallel across two sprints. Phases 6–7 integrate and launch.

| Stage | Execution Mode | Parnil (Track A — Bot & UX) | Raina (Track B — Pipeline & Engine) | Sync / Merge Gate |
| :--- | :--- | :--- | :--- | :--- |
| **Stage 0** | Joint | Finalize `PRD.md`, `V1-IMPLEMENTATION-PLAN.md`, `README.md`. | Finalize `TRD.md`, `SPECS.md`. | **Gate 0:** All 4 docs synced & frozen. |
| **Stage 1** | Sequential Foundation | **Phase 0** (Bot bootstrap & verify) + Review Phase 1 PRs. | **Phase 0** (Repo, config, logger, DB client) + **Phase 1** (Migrations, repos, seed, mock matcher stub). | **Gate 1:** Both machines run local DB + seeded data + dev bot cleanly. |
| **Stage 2** | **Full Parallel (Sprint 1)** | **Phase 2:** Onboarding & Account Management *(7 chunks)*. | **Phase 3:** Source Ingestion, Normalization & Expiry *(7 chunks)*. | **Gate 2:** Full onboarding works locally; real deduplicated listings flow into DB. |
| **Stage 3** | **Full Parallel (Sprint 2)** | **Phase 5:** Opportunity Cards & On-Demand Commands *(7 chunks — built against seed + matcher stub)*. | **Phase 4:** Deterministic Matching Engine *(6 chunks — real scoring replacing stub)*. | **Gate 3:** Swap stub for real matcher; `/today`, `/more`, & onboarding Day-1 batch return real scored matches. |
| **Stage 4** | Coordinated Integration | **Phase 6 (Track A chunks):** Digest composer, idempotent delivery, blocked-bot `403` handling. | **Phase 6 (Track B chunks):** Eligible slot query, rate-limiting/retry queue, 3 IST cron schedules. | **Gate 4:** End-to-end scheduled digest works across all 3 IST slots. |
| **Stage 5** | Coordinated Launch | **Phase 7 (Track A chunks):** BotFather setup, full UX QA walkthrough, closed beta onboarding. | **Phase 7 (Track B chunks):** Prod Docker/VPS deploy, automated DB backups & alerting, soak test monitoring. | **V1 Launch:** Switch to `@oprynbot` and onboard beta cohort. |

---

## 4. Detailed Phase & Chunk Breakdown

### Phase 0 — Project Foundation & Bot Skeleton *(Stage 1 — Sequential)*
**Goal:** Establish a clean, runnable repository matching `TRD.md` with working local DB and dev bot connections on both machines.

* **Chunk 0.1 `[Raina]` — Repo, Docker & Tooling Setup:** Initialize repository, folder structure (with Track A / Track B / Shared directories), `docker-compose.yml` (local DB/Redis), runtime/TypeScript config, linter, and formatter per `TRD.md`.
  * *Verify:* Lint, build, and `docker compose up` run cleanly with zero errors.
* **Chunk 0.2 `[Raina]` — Environment & Config Validation:** Create `.env.example` and a strict startup config loader validating required env vars (bot token, DB URL, etc.).
  * *Verify:* App fails fast with a clear error if a required env var is missing.
* **Chunk 0.3 `[Raina]` — Structured Logger & Error Utilities:** Set up centralized structured logging and base error classes in `src/shared/` per `TRD.md`.
  * *Verify:* Startup logs print cleanly in dev format with timestamps and log levels.
* **Chunk 0.4 `[Raina]` — Database Client & Healthcheck:** Wire up the database client/ORM connection in `src/db/` and add a startup DB connectivity check.
  * *Verify:* App connects to local DB and logs a successful healthcheck.
* **Chunk 0.5 `[Parnil]` — Telegram Bot Bootstrap:** Initialize the Telegram bot framework in `src/bot/` and register a placeholder `/start` handler.
  * *Verify:* Sending `/start` to Parnil's dev bot returns a placeholder reply within 2 seconds.
* **Chunk 0.6 `[Parnil]` — Graceful Shutdown & Two-Machine Check:** Add `SIGINT`/`SIGTERM` handlers to cleanly stop bot polling/webhook and close DB connections. Both Parnil and Raina pull `main` and boot locally.
  * *Verify:* Process exits cleanly with code `0`; both machines confirm local DB + personal dev bot work.

---

### Phase 1 — Database Schema, Core Models & Parallel Stubs *(Stage 1 — Raina Leads, Parnil Reviews)*
**Goal:** Lock the complete V1 data layer and shared contracts from `SPECS.md` so both tracks can branch out in parallel.

* **Chunk 1.1 `[Raina]` — Users & Preferences Tables:** Create migration for `users` (Telegram ID, onboarding state, digest slot, `is_paused`, timestamps) and `user_preferences` (status, opportunity types, roles, normalized skills, work modes, cities).
  * *Verify:* Migration applies cleanly; foreign key cascades on user deletion.
* **Chunk 1.2 `[Raina]` — Opportunities Table:** Create migration for canonical `opportunities` table (title, company, location, work mode, type, optional salary/stipend, skills, `posted_at`, `discovered_at`, `expires_at`, active flag, source metadata, dedup key).
  * *Verify:* Migration applies cleanly with all nullable/non-nullable constraints per `SPECS.md`.
* **Chunk 1.3 `[Raina]` — Interactions & Ingestion Runs Tables:** Create migration for `user_opportunity_interactions` (`DELIVERED`, `SAVED`, `APPLIED`, `DISMISSED`) and `ingestion_runs` (source logs, counts, errors).
  * *Verify:* Unique constraint on `(user_id, opportunity_id)` is enforced at the DB level.
* **Chunk 1.4 `[Raina]` — Indexes & Constraints Pass:** Add all query-critical indexes from `SPECS.md` (dedup key index, active + freshness index, user digest slot index).
  * *Verify:* Full migration runs cleanly from an empty database and resets cleanly.
* **Chunk 1.5 `[Raina]` — Data Access / Repository Layer:** Implement repository functions in `src/db/` for users, preferences, opportunities, and interactions.
  * *Verify:* Basic CRUD operations pass against the local dev DB.
* **Chunk 1.6 `[Raina]` — Dev Seed Script & `MatchingService` Contract Stub:** Create an idempotent seed script with 15–20 realistic Indian tech jobs/internships AND export the `MatchingService` interface (`getMatchesForUser(userId, limit, mode)`) in `src/shared/` with a simple stub returning seeded active opportunities.
  * *Verify:* Seed script populates DB idempotently; stub returns properly typed sample matches.

> **SYNC GATE 1:** Parnil pulls `main`, runs migrations + seed script locally, and confirms the repository layer and `MatchingService` stub work. **Parallel Sprint 1 begins.**

---

### Phase 2 — Onboarding & Account Management *(Stage 2 — Parallel Track A: Parnil)*
**Owner:** Parnil · **Runs in Parallel With:** Phase 3 (Raina) · **Allowed Scope:** `src/bot/`, `src/users/`  
**Goal:** Deliver the complete user profile lifecycle from `PRD.md`.

* **Chunk 2.1 `[Parnil]` — Onboarding State Machine & `/start` Entry:** Implement `/start` routing: new users enter Step 1 with the official welcome copy; completed users get a returning-user greeting + quick menu.
  * *Verify:* New user sees Step 1; completed user does not have their profile reset.
* **Chunk 2.2 `[Parnil]` — Steps 1–3 (Status, Opportunity Types, Roles):** Build inline keyboard handlers for Status (single-select), Opportunity Types (multi-select + `Next`), and Preferred Roles (multi-select up to 3 + `Next`).
  * *Verify:* Selections toggle visually on the inline keyboard and persist cleanly between steps.
* **Chunk 2.3 `[Parnil]` — Step 4 (Core Skills Input):** Handle free-text comma-separated skill input with normalization (trim, lowercase/canonical map, deduplicate, max 15) and validation for empty/invalid input.
  * *Verify:* Input like `"React, react, Node.js, "` normalizes cleanly and advances to Step 5.
* **Chunk 2.4 `[Parnil]` — Steps 5–6 (Work Mode, Cities, Digest Time):** Build Work Mode multi-select, optional city text/`Any India` selection, and Digest Time (`9:00 AM`, `2:00 PM`, `7:00 PM IST`) selection.
  * *Verify:* Completing Step 6 marks onboarding `COMPLETED` and prints the saved profile summary.
* **Chunk 2.5 `[Parnil]` — `/profile` Command:** Implement `/profile` to display the formatted user profile summary and active/paused notification status.
  * *Verify:* `/profile` accurately reflects all 6 onboarding fields.
* **Chunk 2.6 `[Parnil]` — `/preferences` Editor:** Build an inline menu allowing users to edit any single field (Roles, Skills, Work Mode/Cities, Opportunity Types, Digest Time) without redoing onboarding.
  * *Verify:* Editing one field updates only that field in the DB and reflects immediately in `/profile`.
* **Chunk 2.7 `[Parnil]` — `/pause` & `/delete` Commands:** Implement `/pause` toggle and `/delete` two-step confirmation (`Yes, delete my data` / `Cancel`) with cascading hard-delete.
  * *Verify:* Confirming `/delete` removes all user rows from the DB; running `/start` afterward restarts onboarding as a new user.

---

### Phase 3 — Source Ingestion, Normalization & Expiry *(Stage 2 — Parallel Track B: Raina)*
**Owner:** Raina · **Runs in Parallel With:** Phase 2 (Parnil) · **Allowed Scope:** `src/sources/`, `src/pipeline/`, `src/jobs/`  
**Goal:** Build a reliable, policy-compliant pipeline that continuously populates fresh, deduplicated opportunities.

* **Chunk 3.1 `[Raina]` — Source Adapter Interface & Registry:** Define the standard source adapter contract and runner skeleton per `SPECS.md`, including `ingestion_runs` logging.
  * *Verify:* A mock adapter can be registered, executed, and logged to `ingestion_runs`.
* **Chunk 3.2 `[Raina]` — Normalization Pipeline:** Implement the mapper that converts raw source payloads into the canonical opportunity schema (role classification, skill extraction, work mode, location, optional stipend/salary, direct apply URL).
  * *Verify:* Unit tests confirm messy raw listings normalize into clean canonical records.
* **Chunk 3.3 `[Raina]` — First V1 Source Adapter:** Implement the primary V1 opportunity source from `SPECS.md` with proper rate-limit headers and error handling.
  * *Verify:* Running the adapter fetches live listings, normalizes them, and inserts them into the DB.
* **Chunk 3.4 `[Raina]` — Additional V1 Source Adapters:** Implement the remaining V1 sources from `SPECS.md` using the same adapter interface.
  * *Verify:* Each source runs independently; a failure in one source does not crash others.
* **Chunk 3.5 `[Raina]` — Deduplication & Freshness Separation:** Implement dedup key/matching rules per `SPECS.md` so cross-source duplicates merge/update rather than duplicate, while strictly separating `posted_at` from `discovered_at`.
  * *Verify:* Running ingestion twice in a row creates **0 duplicate** active opportunities and never fabricates `posted_at`.
* **Chunk 3.6 `[Raina]` — Expiry & Staleness Checker:** Implement the job that marks past-deadline, removed, or stale listings as inactive per `SPECS.md`.
  * *Verify:* Expired/closed listings flip to inactive and are excluded from active queries.
* **Chunk 3.7 `[Raina]` — Ingestion & Expiry Scheduling:** Wire up periodic background scheduling for ingestion and expiry jobs per `TRD.md`.
  * *Verify:* Scheduled jobs trigger on interval in local dev and log completion cleanly.

> **SYNC GATE 2:** Both Phase 2 and Phase 3 are merged into `main`. Pull `main` on both machines to confirm onboarding + live ingestion coexist cleanly. **Parallel Sprint 2 begins.**

---

### Phase 4 — Deterministic Matching Engine *(Stage 3 — Parallel Track B: Raina)*
**Owner:** Raina · **Runs in Parallel With:** Phase 5 (Parnil) · **Allowed Scope:** `src/matching/`  
**Goal:** Replace the Phase 1 stub with the real deterministic scoring and ranking engine defined in `SPECS.md`.

* **Chunk 4.1 `[Raina]` — Candidate Filtering Query:** Implement the base query that fetches active, non-expired opportunities and excludes any opportunity already in `user_opportunity_interactions` for that user.
  * *Verify:* Delivered, saved, applied, and dismissed listings never appear in candidate results.
* **Chunk 4.2 `[Raina]` — Weighted Scoring Function:** Implement the deterministic scoring formula from `SPECS.md` (role match, skill overlap, status/experience fit, opportunity type, work mode/location).
  * *Verify:* Strong-fit listings score significantly higher than partial-fit or mismatched listings.
* **Chunk 4.3 `[Raina]` — Freshness Decay & Minimum Threshold:** Apply freshness weighting/decay and minimum score cutoff per `SPECS.md` so stale or weak matches are filtered out.
  * *Verify:* Listings below the score threshold are dropped; fresher equal-fit listings outrank older ones.
* **Chunk 4.4 `[Raina]` — Explainable `match_reason` Generator:** Build the deterministic 1-line `match_reason` formatter (e.g., *"Matches your Frontend role + React, TypeScript · Remote"*).
  * *Verify:* Every matched opportunity produces a concise, accurate, non-empty reason string.
* **Chunk 4.5 `[Raina]` — `MatchingService` Implementation Swap:** Implement the real `getMatchesForUser(userId, limit, mode)` fulfilling the exact contract exported in Chunk 1.6.
  * *Verify:* Calling the service returns deterministically ordered top-N matches conforming to the shared contract.
* **Chunk 4.6 `[Raina]` — Persona Unit Test Suite:** Write unit tests covering 4–5 realistic Indian tech personas (e.g., React student seeking remote internship, Python fresher seeking Bengaluru full-time, DevOps early-career).
  * *Verify:* All persona tests pass with expected top-ranked results and accurate match reasons.

---

### Phase 5 — Opportunity Cards & On-Demand Commands *(Stage 3 — Parallel Track A: Parnil)*
**Owner:** Parnil · **Runs in Parallel With:** Phase 4 (Raina) · **Allowed Scope:** `src/bot/`, `src/users/`  
**Goal:** Build the Telegram opportunity cards, inline actions, and on-demand commands against the `MatchingService` contract (using seeded data until Gate 3).

* **Chunk 5.1 `[Parnil]` — Opportunity Card Formatter:** Implement the exact Telegram card template from `PRD.md` (cleanly omitting optional fields like stipend/salary, honest timestamp display, safe Markdown/HTML escaping).
  * *Verify:* Sample cards render cleanly in Telegram without broken formatting or raw escape characters.
* **Chunk 5.2 `[Parnil]` — Inline Action Buttons & Callback Contracts:** Attach Row 1 (`Apply ↗`) and Row 2 (`🔖 Save`, `✅ Applied`, `✖ Dismiss`) using the callback payload format in `SPECS.md`.
  * *Verify:* Tapping each button triggers the right callback handler with valid payload parsing.
* **Chunk 5.3 `[Parnil]` — `Save`, `Applied`, and `Dismiss` Handlers:** Persist interaction state to `user_opportunity_interactions` and update the Telegram card inline (toggle `Saved`, mark `Applied`, collapse/mark `Dismissed`).
  * *Verify:* Button states update immediately in Telegram and persist in the DB across restarts.
* **Chunk 5.4 `[Parnil]` — `/today` Command:** Fetch up to 5 top unseen matches via `MatchingService`, send cards, record `DELIVERED` interactions, and show a polite "all caught up" message when 0 remain.
  * *Verify:* Running `/today` twice never re-sends the same opportunities.
* **Chunk 5.5 `[Parnil]` — `/more` Command:** Fetch and send the next batch of up to 5 unseen active matches via `MatchingService`, recording `DELIVERED` interactions.
  * *Verify:* `/more` surfaces additional ranked unseen matches without duplicating `/today`.
* **Chunk 5.6 `[Parnil]` — `/saved` & `/applied` Commands:** Build paginated views for saved opportunities (`Apply ↗`, `Mark Applied`, `Remove`) and applied opportunities (with date applied).
  * *Verify:* Saving, marking applied, and removing items update `/saved` and `/applied` accurately.
* **Chunk 5.7 `[Parnil]` — Day-1 Onboarding Instant Batch:** Hook `MatchingService` into onboarding Step 6 completion to immediately deliver up to 5 initial matches.
  * *Verify:* Completing onboarding immediately sends up to 5 relevant cards without waiting for the daily schedule.

> **SYNC GATE 3:** Both Phase 4 and Phase 5 are merged into `main`. Wire the real `MatchingService` in place of the stub and run an end-to-end local test: **live ingested jobs → real scoring → `/today`, `/more`, & onboarding cards**. Tune scoring weights if results feel off before moving to Phase 6.

---

### Phase 6 — Scheduled Daily Digest & Rate-Limited Delivery *(Stage 4 — Split Integration)*
**Goal:** Automate reliable daily digest delivery across all 3 IST time slots without spamming users or hitting Telegram rate limits.

* **Chunk 6.1 `[Raina]` — Eligible User Slot Query:** Implement query in `src/jobs/` for users matching a given IST digest slot (`09:00`, `14:00`, `19:00`) where `onboarding = COMPLETED` and `is_paused = false`.
  * *Verify:* Paused or incomplete users are strictly excluded.
* **Chunk 6.2 `[Parnil]` — Digest Composer & Empty-State Skip Rule:** In `src/bot/`, fetch 5–10 unseen matches per user via `MatchingService`; if `count == 0`, skip delivery silently; otherwise format the Daily Digest header + cards.
  * *Verify:* Users with 0 new matches receive zero messages.
* **Chunk 6.3 `[Parnil]` — Idempotent Delivery Tracking:** Record `DELIVERED` interactions atomically as cards are sent so re-running a slot job never double-sends the same opportunity.
  * *Verify:* Manually triggering the same slot twice sends each opportunity at most once.
* **Chunk 6.4 `[Parnil]` — Blocked-Bot (`403`) Error Handling:** Catch Telegram `403 Forbidden` (user blocked bot) errors inside the Telegram sender, auto-pause/flag the user, and return cleanly so batch processing continues.
  * *Verify:* One blocked user does not crash or stall the digest batch for other users.
* **Chunk 6.5 `[Raina]` — Telegram Rate-Limiting & Retry Backoff:** Add queue throttling/pacing and exponential backoff for Telegram `429 Too Many Requests` and transient network errors in `src/jobs/` per `TRD.md`.
  * *Verify:* Simulated `429` responses retry cleanly without dropping the user's digest.
* **Chunk 6.6 `[Raina]` — Cron / Queue Wiring for 3 IST Slots:** Schedule the digest dispatcher for `09:00`, `14:00`, and `19:00` IST per `TRD.md`, invoking Parnil's digest sender with summary logging (sent, skipped, failed).
  * *Verify:* Triggering each slot end-to-end delivers digests cleanly and logs accurate summary counts.

> **SYNC GATE 4:** All 3 scheduled IST slots tested end-to-end locally with multiple test profiles (active, paused, 0-match, blocked).

---

### Phase 7 — QA, BotFather Setup & V1 Launch *(Stage 5 — Coordinated Launch)*
**Goal:** Prepare `@oprynbot` for real users and deploy to production.

* **Chunk 7.1 `[Parnil]` — BotFather Configuration:** Upload the finalized Opryn icon, set official **About**, **Description**, and register all 9 V1 commands from `PRD.md` on `@oprynbot`.
  * *Verify:* `@oprynbot` profile, command menu, and avatar look crisp on mobile and desktop Telegram (dark & light mode).
* **Chunk 7.2 `[Raina]` — Production Container & Deployment Config:** Finalize Dockerfile, compose/hosting config, and production `.env` secrets on the VPS/server per `TRD.md`.
  * *Verify:* Production build starts cleanly and passes DB + bot healthchecks.
* **Chunk 7.3 `[Raina]` — Automated DB Backups & Error Alerting:** Configure scheduled DB backups and basic crash/error notifications per `TRD.md`.
  * *Verify:* Test backup completes and a test error triggers an alert.
* **Chunk 7.4 `[Parnil]` — End-to-End QA Walkthrough:** Run a full manual QA pass on staging/prod across all 9 commands, onboarding edge cases, button toggles, pagination, and `/delete`.
  * *Verify:* Zero unhandled exceptions or broken UI states across the entire checklist.
* **Chunk 7.5 `[Both]` — 72-Hour Soak Test:** Run ingestion, expiry, and daily digest schedules in production for 3 consecutive days with Parnil's and Raina's test accounts.
  * *Verify:* All scheduled jobs run reliably with < 5% broken/expired links, zero duplicates, and stable memory usage.
* **Chunk 7.6 `[Both]` — Closed Beta Launch:** Onboard 10–20 target users (students/freshers) to `@oprynbot` and monitor onboarding completion, digest engagement, and dismiss rates.
  * *Verify:* Real users complete onboarding and receive relevant daily digests.

---

## 5. Post-Sync Checklist (When Raina's `TRD.md` & `SPECS.md` Arrive)

Before starting **Phase 0, Chunk 0.1**, complete this quick alignment pass:
1. Update the directory paths in **Section 1** and table/source/queue names in **Phases 1, 3, 4, and 6** to match `TRD.md` and `SPECS.md` verbatim.
2. Add a concise root `AGENTS.md` file pointing to `/docs` and encoding the Track A (Parnil) / Track B (Raina) folder boundaries so Antigravity enforces them automatically on both machines.