# OPRYN — V1 Implementation Plan

**Product Name:** Opryn (*Opportunities Right Now!*)  
**Telegram Bot:** `@oprynbot`  
**Document Version:** 1.1 (Chunked V1 Build Roadmap)  
**Status:** Draft for Approval  
**Companion Docs:** `PRD.md` · `TRD.md` · `SPECS.md`

---

## 1. How to Use This Plan with Antigravity

This roadmap breaks Opryn V1 into **8 Phases (Phase 0 – Phase 7)**, and each phase into **5–7 small, self-contained Chunks**.

### The Execution Loop
1. **Prompt one chunk at a time:** e.g., *"Implement Phase 1, Chunk 2 using `TRD.md` and `SPECS.md` as source of truth."*
2. **Run the chunk's Verify check:** Do not move to the next chunk until the current chunk passes its check.
3. **Commit after each verified chunk** (or phase) so you always have a clean rollback point.

### Working Rules
* **Contract-First:** Whenever a chunk references a table, API, queue, or scoring formula, `TRD.md` and `SPECS.md` are the exact source of truth.
* **Strict V1 Scope:** Do not implement V2+ features (resume upload, company watchlists, `/stats`, instant alerts, web UI) during Phases 0–7.

---

## 2. Pre-Coding Alignment Gate

Before starting **Phase 0, Chunk 1**, confirm that all 4 docs are synced:
- [ ] `PRD.md` approved by both teammates.
- [ ] `TRD.md` finalized (tech stack, repo structure, queue/scheduler choice, deployment target).
- [ ] `SPECS.md` finalized (exact V1 sources, canonical opportunity schema, database ERD, deduplication rules, matching weights, callback payload formats).
- [ ] Bot token for `@oprynbot` secured in local `.env` (never committed to Git).

---

## 3. Phase Overview

| Phase | Focus Area | Chunks | Primary Dependency |
| :--- | :--- | :---: | :--- |
| **Phase 0** | Project Foundation & Bot Skeleton | 6 | `TRD.md` |
| **Phase 1** | Database Schema & Core Models | 6 | `SPECS.md` |
| **Phase 2** | Onboarding & Account Management | 7 | Phase 1, `PRD.md` |
| **Phase 3** | Source Ingestion, Normalization & Expiry | 7 | Phase 1, `SPECS.md` |
| **Phase 4** | Deterministic Matching Engine | 6 | Phase 2, Phase 3, `SPECS.md` |
| **Phase 5** | Opportunity Cards & On-Demand Commands | 7 | Phase 4, `PRD.md` |
| **Phase 6** | Scheduled Daily Digest & Rate-Limited Delivery | 6 | Phase 5, `TRD.md` |
| **Phase 7** | QA, BotFather Setup & V1 Launch | 6 | Phase 6, `PRD.md` |

---

## 4. Detailed Phase & Chunk Breakdown

### Phase 0 — Project Foundation & Bot Skeleton
**Goal:** Establish a clean, runnable repository matching `TRD.md` with a live local bot connection.

* **Chunk 0.1 — Repo & Tooling Setup:** Initialize repository, package manager, folder structure, TypeScript/runtime config, linter, and formatter per `TRD.md`.
  * *Verify:* Lint and build commands run cleanly with zero errors.
* **Chunk 0.2 — Environment & Config Validation:** Create `.env.example` and a strict startup config loader that validates required env vars (bot token, DB URL, etc.).
  * *Verify:* App fails fast with a clear error if a required env var is missing.
* **Chunk 0.3 — Structured Logger & Error Utilities:** Set up centralized structured logging and base error classes per `TRD.md`.
  * *Verify:* Startup logs print cleanly in dev format with timestamps and log levels.
* **Chunk 0.4 — Database Client & Healthcheck:** Wire up the database client/ORM connection and add a startup DB connectivity check.
  * *Verify:* App connects to local DB and logs a successful healthcheck.
* **Chunk 0.5 — Telegram Bot Bootstrap:** Initialize the Telegram bot framework and register a placeholder `/start` handler.
  * *Verify:* Sending `/start` to the dev bot returns a placeholder reply within 2 seconds.
* **Chunk 0.6 — Graceful Shutdown:** Add `SIGINT`/`SIGTERM` handlers to cleanly stop the bot polling/webhook and close DB connections.
  * *Verify:* Stopping the process exits cleanly with code `0` and no hanging handles.

---

### Phase 1 — Database Schema & Core Models
**Goal:** Implement the complete V1 data layer defined in `SPECS.md`.

* **Chunk 1.1 — Users & Preferences Tables:** Create migration for `users` (Telegram ID, onboarding state, digest slot, `is_paused`, timestamps) and `user_preferences` (status, opportunity types, roles, normalized skills, work modes, cities).
  * *Verify:* Migration applies cleanly; foreign key cascades on user deletion.
* **Chunk 1.2 — Opportunities Table:** Create migration for canonical `opportunities` table (title, company, location, work mode, type, optional salary/stipend, skills, `posted_at`, `discovered_at`, `expires_at`, active flag, source metadata, dedup key).
  * *Verify:* Migration applies cleanly with all required nullable/non-nullable constraints.
* **Chunk 1.3 — Interactions & Ingestion Runs Tables:** Create migration for `user_opportunity_interactions` (`DELIVERED`, `SAVED`, `APPLIED`, `DISMISSED`) and `ingestion_runs` (source logs, counts, errors).
  * *Verify:* Unique constraint on `(user_id, opportunity_id)` is enforced at the DB level.
* **Chunk 1.4 — Indexes & Constraints Pass:** Add all query-critical indexes from `SPECS.md` (dedup key index, active + freshness index, user digest slot index).
  * *Verify:* Full migration runs cleanly from an empty database and rolls back/resets cleanly.
* **Chunk 1.5 — Data Access / Repository Layer:** Implement clean repository functions for users, preferences, opportunities, and interactions.
  * *Verify:* Basic CRUD operations pass against the local dev DB.
* **Chunk 1.6 — Dev Seed Script:** Create a seed script with 15–20 realistic Indian tech jobs & internships (covering multiple roles, remote/on-site, fresh/older timestamps).
  * *Verify:* Running the seed script populates the DB idempotently without constraint errors.

---

### Phase 2 — Onboarding & Account Management
**Goal:** Deliver the complete user profile lifecycle from `PRD.md`.

* **Chunk 2.1 — Onboarding State Machine & `/start` Entry:** Implement `/start` routing: new users enter Step 1 with the official welcome copy; completed users get a returning-user greeting + quick menu.
  * *Verify:* New user sees Step 1; completed user does not have their profile reset.
* **Chunk 2.2 — Steps 1–3 (Status, Opportunity Types, Roles):** Build inline keyboard handlers for Status (single-select), Opportunity Types (multi-select + `Next`), and Preferred Roles (multi-select up to 3 + `Next`).
  * *Verify:* Selections toggle visually on the inline keyboard and persist cleanly between steps.
* **Chunk 2.3 — Step 4 (Core Skills Input):** Handle free-text comma-separated skill input with normalization (trim, lowercase/canonical map, deduplicate, max 15) and validation for empty/invalid input.
  * *Verify:* Input like `"React, react, Node.js, "` normalizes cleanly and advances to Step 5.
* **Chunk 2.4 — Steps 5–6 (Work Mode, Cities, Digest Time):** Build Work Mode multi-select, optional city text/`Any India` selection, and Digest Time (`9:00 AM`, `2:00 PM`, `7:00 PM IST`) selection.
  * *Verify:* Completing Step 6 marks onboarding `COMPLETED` and prints the saved profile summary.
* **Chunk 2.5 — `/profile` Command:** Implement `/profile` to display the formatted user profile summary and active/paused notification status.
  * *Verify:* `/profile` accurately reflects all 6 onboarding fields.
* **Chunk 2.6 — `/preferences` Editor:** Build an inline menu allowing users to edit any single field (Roles, Skills, Work Mode/Cities, Opportunity Types, Digest Time) without redoing onboarding.
  * *Verify:* Editing one field updates only that field in the DB and reflects immediately in `/profile`.
* **Chunk 2.7 — `/pause` & `/delete` Commands:** Implement `/pause` toggle and `/delete` two-step confirmation (`Yes, delete my data` / `Cancel`) with cascading hard-delete.
  * *Verify:* Confirming `/delete` removes all user rows from the DB; running `/start` afterward restarts onboarding as a new user.

---

### Phase 3 — Source Ingestion, Normalization & Expiry
**Goal:** Build a reliable, policy-compliant pipeline that continuously populates fresh, deduplicated opportunities.

* **Chunk 3.1 — Source Adapter Interface & Registry:** Define the standard source adapter contract and runner skeleton per `SPECS.md`, including `ingestion_runs` logging.
  * *Verify:* A mock adapter can be registered, executed, and logged to `ingestion_runs`.
* **Chunk 3.2 — Normalization Pipeline:** Implement the mapper that converts raw source payloads into the canonical opportunity schema (role classification, skill extraction, work mode, location, optional stipend/salary, direct apply URL).
  * *Verify:* Unit tests confirm messy raw listings normalize into clean canonical records.
* **Chunk 3.3 — First V1 Source Adapter:** Implement the primary V1 opportunity source from `SPECS.md` with proper rate-limit headers and error handling.
  * *Verify:* Running the adapter fetches live listings, normalizes them, and inserts them into the DB.
* **Chunk 3.4 — Additional V1 Source Adapters:** Implement the remaining V1 sources from `SPECS.md` using the same adapter interface.
  * *Verify:* Each source runs independently; a failure in one source does not crash others.
* **Chunk 3.5 — Deduplication & Freshness Separation:** Implement dedup key/matching rules per `SPECS.md` so cross-source duplicates merge/update rather than duplicate, while strictly separating `posted_at` from `discovered_at`.
  * *Verify:* Running ingestion twice in a row creates **0 duplicate** active opportunities and never fabricates `posted_at`.
* **Chunk 3.6 — Expiry & Staleness Checker:** Implement the job that marks past-deadline, removed, or stale listings as inactive per `SPECS.md`.
  * *Verify:* Expired/closed listings flip to inactive and are excluded from active queries.
* **Chunk 3.7 — Ingestion & Expiry Scheduling:** Wire up periodic background scheduling for ingestion and expiry jobs per `TRD.md`.
  * *Verify:* Scheduled jobs trigger on interval in local dev and log completion cleanly.

---

### Phase 4 — Deterministic Matching Engine
**Goal:** Score and rank active opportunities against any user's profile with explainable reasons.

* **Chunk 4.1 — Candidate Filtering Query:** Implement the base query that fetches active, non-expired opportunities and excludes any opportunity already in `user_opportunity_interactions` for that user.
  * *Verify:* Delivered, saved, applied, and dismissed listings never appear in candidate results.
* **Chunk 4.2 — Weighted Scoring Function:** Implement the deterministic scoring formula from `SPECS.md` (role match, skill overlap, status/experience fit, opportunity type, work mode/location).
  * *Verify:* Strong-fit listings score significantly higher than partial-fit or mismatched listings.
* **Chunk 4.3 — Freshness Decay & Minimum Threshold:** Apply freshness weighting/decay and minimum score cutoff per `SPECS.md` so stale or weak matches are filtered out.
  * *Verify:* Listings below the score threshold are dropped; fresher equal-fit listings outrank older ones.
* **Chunk 4.4 — Explainable `match_reason` Generator:** Build the deterministic 1-line `match_reason` formatter (e.g., *"Matches your Frontend role + React, TypeScript · Remote"*).
  * *Verify:* Every matched opportunity produces a concise, accurate, non-empty reason string.
* **Chunk 4.5 — Ranking & Batch API:** Expose a clean internal matching service method (`getMatchesForUser(userId, limit, mode)`) usable by digests, `/today`, and `/more`.
  * *Verify:* Calling the service returns deterministically ordered top-N matches.
* **Chunk 4.6 — Persona Unit Test Suite:** Write unit tests covering 4–5 realistic Indian tech personas (e.g., React student seeking remote internship, Python fresher seeking Bengaluru full-time, DevOps early-career).
  * *Verify:* All persona tests pass with expected top-ranked results and accurate match reasons.

---

### Phase 5 — Opportunity Cards & On-Demand Commands
**Goal:** Connect the matching engine to Telegram so users can browse and act on opportunities.

* **Chunk 5.1 — Opportunity Card Formatter:** Implement the exact Telegram card template from `PRD.md` (cleanly omitting optional fields like stipend/salary, honest timestamp display, safe Markdown/HTML escaping).
  * *Verify:* Sample cards render cleanly in Telegram without broken formatting or raw escape characters.
* **Chunk 5.2 — Inline Action Buttons & Callback Contracts:** Attach Row 1 (`Apply ↗`) and Row 2 (`🔖 Save`, `✅ Applied`, `✖ Dismiss`) using the callback payload format in `SPECS.md`.
  * *Verify:* Tapping each button triggers the right callback handler with valid payload parsing.
* **Chunk 5.3 — `Save`, `Applied`, and `Dismiss` Handlers:** Persist interaction state to `user_opportunity_interactions` and update the Telegram card inline (toggle `Saved`, mark `Applied`, collapse/mark `Dismissed`).
  * *Verify:* Button states update immediately in Telegram and persist in the DB across restarts.
* **Chunk 5.4 — `/today` Command:** Fetch and send up to 5 top unseen matches for today, record `DELIVERED` interactions, and show a polite "all caught up" message when 0 remain.
  * *Verify:* Running `/today` twice never re-sends the same opportunities.
* **Chunk 5.5 — `/more` Command:** Fetch and send the next batch of up to 5 unseen active matches, recording `DELIVERED` interactions.
  * *Verify:* `/more` surfaces additional ranked unseen matches without duplicating `/today`.
* **Chunk 5.6 — `/saved` & `/applied` Commands:** Build paginated views for saved opportunities (`Apply ↗`, `Mark Applied`, `Remove`) and applied opportunities (with date applied).
  * *Verify:* Saving, marking applied, and removing items update `/saved` and `/applied` accurately.
* **Chunk 5.7 — Day-1 Onboarding Instant Batch:** Hook the matching service into onboarding Step 6 completion to immediately deliver up to 5 initial matches.
  * *Verify:* Completing onboarding immediately sends up to 5 relevant cards without waiting for the daily schedule.

---

### Phase 6 — Scheduled Daily Digest & Rate-Limited Delivery
**Goal:** Automate reliable daily digest delivery across all 3 IST time slots without spamming users or hitting Telegram rate limits.

* **Chunk 6.1 — Eligible User Slot Query:** Implement query for users matching a given IST digest slot (`09:00`, `14:00`, `19:00`) where `onboarding = COMPLETED` and `is_paused = false`.
  * *Verify:* Paused or incomplete users are strictly excluded.
* **Chunk 6.2 — Digest Composer & Empty-State Skip Rule:** For each eligible user, fetch 5–10 unseen matches; if `count == 0`, skip delivery silently; otherwise format the Daily Digest header + cards.
  * *Verify:* Users with 0 new matches receive zero messages.
* **Chunk 6.3 — Idempotent Delivery Tracking:** Record `DELIVERED` interactions atomically as cards are sent so re-running a slot job never double-sends the same opportunity.
  * *Verify:* Manually triggering the same slot twice sends each opportunity at most once.
* **Chunk 6.4 — Telegram Rate-Limiting & Retry Backoff:** Add queue throttling/pacing and exponential backoff for Telegram `429 Too Many Requests` and transient network errors per `TRD.md`.
  * *Verify:* Simulated `429` responses retry cleanly without dropping the user's digest.
* **Chunk 6.5 — Blocked-Bot (`403`) Error Handling:** Catch Telegram `403 Forbidden` (user blocked bot) errors, auto-pause or flag the user, and continue processing remaining users.
  * *Verify:* One blocked user does not crash or stall the digest batch for other users.
* **Chunk 6.6 — Cron / Queue Wiring for 3 IST Slots:** Schedule the digest dispatcher for `09:00`, `14:00`, and `19:00` IST per `TRD.md`.
  * *Verify:* Triggering each slot end-to-end delivers digests cleanly and logs summary metrics (sent, skipped, failed).

---

### Phase 7 — QA, BotFather Setup & V1 Launch
**Goal:** Prepare `@oprynbot` for real users and deploy to production.

* **Chunk 7.1 — BotFather Configuration:** Upload the finalized Opryn icon, set official **About**, **Description**, and register all 9 V1 commands from `PRD.md`.
  * *Verify:* `@oprynbot` profile, command menu, and avatar look crisp on both mobile and desktop Telegram (dark & light mode).
* **Chunk 7.2 — End-to-End QA Walkthrough:** Run a full manual QA pass across all 9 commands, onboarding edge cases, button toggles, pagination, and `/delete`.
  * *Verify:* Zero unhandled exceptions or broken UI states across the entire checklist.
* **Chunk 7.3 — Production Container & Deployment Config:** Finalize Dockerfile / compose / hosting config and production `.env` secrets per `TRD.md`.
  * *Verify:* Production build starts cleanly and passes DB + bot healthchecks.
* **Chunk 7.4 — Automated DB Backups & Error Alerting:** Configure scheduled DB backups and basic crash/error notifications per `TRD.md`.
  * *Verify:* Test backup completes and a test error triggers an alert.
* **Chunk 7.5 — 72-Hour Soak Test:** Run ingestion, expiry, and daily digest schedules in production for 3 consecutive days with internal test accounts.
  * *Verify:* All scheduled jobs run reliably with < 5% broken/expired links and zero memory leaks.
* **Chunk 7.6 — Closed Beta Launch:** Onboard 10–20 target users (students/freshers) and monitor onboarding completion, digest engagement, and dismiss rates.
  * *Verify:* Real users complete onboarding and receive relevant daily digests.

---

## 5. Post-Sync Checklist (When `TRD.md` & `SPECS.md` Arrive)

Once your teammate finishes `TRD.md` and `SPECS.md`, do a quick alignment pass:
1. Replace generic table/source/queue references in **Phases 1, 3, 4, and 6** with the exact names from `TRD.md` and `SPECS.md`.
2. Add a root `AGENTS.md` (or `.antigravity` rules file) pointing to all four docs so Antigravity follows them automatically on every chunk.