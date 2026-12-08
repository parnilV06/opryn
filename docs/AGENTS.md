# AGENTS.md — Opryn (`@oprynbot`) Coding & Collaboration Rules

Before writing or modifying any code, read the four source-of-truth documents in `/docs`:
1. `/docs/PRD.md` — Product scope, V1 boundaries, commands, onboarding, and Telegram copy.
2. `/docs/TRD.MD` — Tech stack, architecture, folder structure, BullMQ queues, and deployment.
3. `/docs/SPECS.MD` — Opportunity sources, Prisma schema, deduplication, expiry, matching logic, and callback contracts.
4. `/docs/V1-IMPLEMENTATION-PLAN.md` — Phased, chunk-by-chunk build roadmap and verification checks.

---

## 1. Hard Stack & Architecture Guardrails
* **Runtime & Language:** Node.js 22 LTS + TypeScript 5.x (`strict: true`).
* **Core Stack:** `grammY` + `@grammyjs/conversations`, Fastify, PostgreSQL 16 + Prisma ORM, Redis 7 + BullMQ, Zod, `pino`, `pdf-parse` + `mammoth` (in-memory parse-and-discard only).
* **Deterministic First:** Never add LLM calls to the matching or bot hot path.
* **Strict V1 Boundary:** Do NOT implement V2+ features (`CompanyWatchlist`, `/companies`, `/stats`, instant push alerts, web dashboard, non-job categories).
* **Bot Modes:** Support `BOT_MODE=polling` (local dev) and `BOT_MODE=webhook` (prod Fastify with `X-Telegram-Bot-Api-Secret-Token`).

---

## 2. Two-Developer Folder Ownership (CRITICAL)
Two collaborators work simultaneously on separate machines. **Never modify files outside the assigned track for the current chunk.**

| Track | Owner | Allowed Directories |
| :--- | :--- | :--- |
| **Track A (Bot & UX)** | **Parnil** | `src/bot/**`, `src/domain/users/**`, `src/server.ts` |
| **Track B (Pipeline & Engine)** | **Raina** | `src/ingestion/**`, `src/domain/opportunities/**`, `src/domain/matching/**`, `src/workers/**` |
| **Shared Layer** *(schema/config PRs only)* | **Coordinated** | `prisma/**`, `src/config/**`, `src/db/**`, `src/utils/**`, `docker-compose.yml`, `Dockerfile` |

* If a chunk requires a change in `prisma/schema.prisma` or another track's directory, **stop and report it** instead of silently editing out-of-lane files.

---

## 3. Contract & Security Invariants
* **Callback Data:** Always use full 36-char UUIDs (`opp:save:<uuid>`, `opp:unsave:<uuid>`, `opp:apply:<uuid>`, `opp:dismiss:<uuid>`, `pref:toggle:*`, `pref:done:*`, `list:page:*`, `sys:del_ok:confirm`)—keep payloads strictly `< 64 bytes`.
* **Freshness Honesty:** Never fabricate `postedAt`. When `postedAt` is `null`, display `Spotted today` using `discoveredAt`.
* **Resume Privacy:** Parse uploaded PDF/DOCX resumes (`max 5 MB`) in memory only and discard immediately after extracting skills. Never write raw resumes to disk or logs.
* **Account Deletion:** `/delete` must require explicit confirmation (`sys:del_ok:confirm`) and cascade-delete all user data.
* **No Secrets in Code:** All tokens and credentials come strictly from Zod-validated `src/config/env.ts`.

---

## 4. Chunk Execution Workflow
1. Implement **only** the single requested Phase + Chunk from `/docs/V1-IMPLEMENTATION-PLAN.md`.
2. Run `npm run typecheck` and `npm run lint` after edits.
3. Verify the chunk's exact **Verify** condition before finishing.
4. Keep diffs minimal—do not refactor unrelated files.