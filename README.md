# Opryn — Opportunities Right Now!

**Telegram Bot:** `@oprynbot`  
**Status:** Pre-Implementation (Documentation & Architecture Phase)

Discover fresh, relevant job and internship opportunities, curated and matched just for you—delivered directly on Telegram.

---

## What Is Opryn?

Opryn is a Telegram-first personalized opportunity discovery platform built for students, freshers, and early-career tech job seekers. Instead of manually checking dozens of job boards and noisy channels every day, users set up their preferences once and receive a clean, curated daily digest of fresh, relevant opportunities with direct application links.

### V1 Focus
* **Market:** India (on-site, hybrid, and remote roles open to India)
* **Domain:** Technology & Software (Internships & Entry-Level Full-Time)
* **Core Experience:** Guided 60-second onboarding, deterministic weighted matching with explainable match reasons, daily personalized digests, and on-demand discovery (`/today`, `/more`, `/saved`, `/applied`).

---

## Documentation (Source of Truth)

All implementation work follows the four core specification documents in `/docs`:

| Document | Purpose | Status |
| :--- | :--- | :--- |
| [`PRD.md`](./docs/PRD.md) | Product scope, V1 boundaries, user journeys, bot commands, and official Telegram copy | Draft |
| [`TRD.md`](./docs/TRD.md) | Tech stack, system architecture, repo structure, queues, and deployment | In Progress |
| [`SPECS.md`](./docs/SPECS.md) | Opportunity sources, database schema/ERD, deduplication, expiry, matching logic, and contracts | In Progress |
| [`V1-IMPLEMENTATION-PLAN.md`](./docs/V1-IMPLEMENTATION-PLAN.md) | Phased, chunk-by-chunk V1 build roadmap with verification checks | Draft |

---

## Project Principles

1. **Freshness Honesty:** Clearly distinguish between when an opportunity was posted vs. when Opryn discovered it.
2. **High Signal, Zero Spam:** Deduplicate across sources, filter out expired listings, and never send empty digests.
3. **Legitimate Sources Only:** Collect opportunities via official APIs, public career board endpoints, and permitted feeds.
4. **Privacy by Design:** Collect only minimal profile data needed for matching, with full account deletion via `/delete`.

---

## Development

Implementation has not started yet. Once all four specification documents are finalized and synced, development will proceed incrementally following [`V1-IMPLEMENTATION-PLAN.md`](./docs/V1-IMPLEMENTATION-PLAN.md) (Phase 0 through Phase 7).