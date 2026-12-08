# OPRYN — Product Requirements Document (PRD)

**Product Name:** Opryn (*Opportunities Right Now!*)  
**Telegram Bot:** `@oprynbot`  
**Document Version:** 1.1 (V1 Locked Baseline — Synced with `TRD.MD` & `SPECS.MD`)  
**Status:** Approved for Implementation  
**Companion Docs:** `TRD.MD` · `SPECS.MD` · `V1-IMPLEMENTATION-PLAN.md`

---

## 1. Product Overview

### 1.1 Identity
* **Name:** Opryn
* **Expansion & Tagline:** Opportunities Right Now!
* **Interface:** Telegram Bot (`@oprynbot`)
* **Short Description:** Discover fresh, relevant job and internship opportunities, curated and matched just for you.

### 1.2 Problem Statement
Students, freshers, and early-career tech job seekers waste hours every week manually checking job boards, LinkedIn posts, company career pages, and noisy Telegram channels. This manual workflow is:
* **Repetitive and time-consuming.**
* **Cluttered with irrelevant listings** (wrong tech stack, wrong experience level, wrong location).
* **Prone to stale links and missed deadlines**, causing candidates to apply to closed or oversaturated roles.

### 1.3 Core Value Proposition
**Find relevant opportunities without having to search everywhere yourself.**

Opryn is a personal opportunity discovery assistant—not a generic job-broadcast channel. It collects listings from legitimate sources, normalizes and deduplicates them, evaluates freshness, and delivers a small, high-signal set of opportunities tailored to each user's profile directly inside Telegram.

Opryn optimizes for three pillars:
1. **Freshness:** Surface opportunities while they are genuinely active and worth applying to, clearly distinguishing when a role was posted (`postedAt`) vs. when Opryn discovered it (`discoveredAt`).
2. **Relevance:** Match listings against a user's roles, skills, experience level, opportunity type, and work mode.
3. **Convenience:** Deliver clean, scannable cards inside Telegram with direct links to the original application page.

---

## 2. Target Audience & V1 Scope

### 2.1 Geographic Scope (V1)
* **Primary Market:** India (on-site and hybrid roles in Indian cities, plus remote roles open to India).

### 2.2 Domain, Role & Enum Scope (V1)
Aligned with `SPECS.MD` canonical enums:
* **Industry:** Technology & Product.
* **Target Role Categories (`preferredRoles`):**
  * `FRONTEND` — Frontend Development
  * `BACKEND` — Backend Development
  * `FULLSTACK` — Full Stack Development
  * `MOBILE` — Mobile Development
  * `DATA_AI` — Data Science, Analytics & AI/ML
  * `DEVOPS_CLOUD` — DevOps & Cloud
  * `QA_SECURITY` — QA & Security
  * `DESIGN_PRODUCT` — UI/UX & Product Design
* **Opportunity Types (`opportunityTypes`):** `INTERNSHIP`, `FULL_TIME`, `PART_TIME`, `CONTRACT`.
* **Experience Levels (`experienceLevel`):** `INTERN`, `FRESHER_0_1`, `JUNIOR_1_3`, `MID_3_PLUS`.
* **Work Modes (`workModes`):** `REMOTE`, `HYBRID`, `ONSITE`.

### 2.3 Target User Personas (V1)
1. **College / Engineering Student:** Seeking summer, winter, or off-cycle tech internships (remote or in major tech hubs).
2. **Fresher / Recent Graduate (`0–1 yr`):** Seeking their first full-time tech role or internship-to-PPO opportunity.
3. **Early-Career & Experienced Tech Talent (`1–3+ yrs`):** Looking for relevant tech roles without wading through noisy job channels.

---

## 3. Strict V1 vs. V2+ Boundary

Anything not explicitly listed in **V1 In-Scope** is deferred.

| Capability | V1 (In-Scope) | V2+ (Deferred) |
| :--- | :---: | :---: |
| Guided conversational onboarding (inline buttons + text) | **Yes** | — |
| Optional Resume Upload (local parse-and-discard PDF/DOCX via `/preferences`) | **Yes** | — |
| Personalized daily digest (5–10 top matches, 3 selectable IST slots) | **Yes** | — |
| On-demand discovery (`/today`, `/more`) | **Yes** | — |
| Opportunity card actions (`Apply Now ↗`, `Save`/`Unsave`, `Mark Applied`, `Dismiss`) | **Yes** | — |
| Saved & Applied lists (`/saved`, `/applied`) | **Yes** | — |
| Profile & preference editing (`/profile`, `/preferences`) | **Yes** | — |
| Notification pause/resume (`/pause`) & account deletion (`/delete`) | **Yes** | — |
| Deterministic weighted matching + explainable match reasons | **Yes** | — |
| Multi-source ingestion (ATS APIs + aggregators), deduplication, expiry checks | **Yes** | — |
| Company watchlists (`/companies`, watchlist scoring bonus) | No | **V2** |
| Real-time / instant push alerts | No | **V2** |
| Personal activity analytics (`/stats`) | No | **V2** |
| Application pipeline stages (Interview / Offer / Rejected) | No | **V2** |
| Deadline reminder alerts & skill-gap detection | No | **V2** |
| Weekly market reports & feedback-trained ML ranking | No | **V2** |
| Non-job categories (scholarships, hackathons, fellowships, grants) | No | **V2+** |
| Web dashboard / landing page | No | **V2+** |

---

## 4. Brand Voice & Official Telegram Copy

### 4.1 Brand Voice
* **Modern, crisp, and utility-first.**
* **Direct and respectful of the user's time:** No fluff, no hype, no excessive emojis.
* **Transparent:** Never pretend an old listing is "brand new" or promise 100% coverage of the internet.

### 4.2 BotFather Profile Copy
* **Display Name:** `Opryn`
* **About** *(max 120 chars, shown on bot profile)*:
  > Opportunities Right Now! Fresh, personalized tech jobs & internships matched to your skills—delivered daily on Telegram.
* **Description** *(shown before user taps Start)*:
  > **Opryn — Opportunities Right Now!**
  >
  > Stop checking dozens of job boards and noisy channels every day.
  >
  > Tell Opryn your roles, skills, and preferences once. Every day, get a clean, curated digest of fresh, relevant tech jobs and internships with direct application links.
  >
  > Tap **Start** to set up your profile in under 60 seconds.

### 4.3 `/start` Welcome Message (New User)
> **Welcome to Opryn — Opportunities Right Now!**
>
> I'll help you discover fresh, relevant tech jobs and internships without the noise.
>
> Let's set up your profile in 6 quick steps so I know what to look for. You can update these anytime with `/preferences`.
>
> **Step 1 of 6:** What best describes your current experience level?

---

## 5. User Journeys & Functional Requirements

### 5.1 Conversational Onboarding Flow (Exact Field Mapping)
Onboarding must be completable in **under 60 seconds**, populating all required `User` fields in `prisma/schema.prisma`:

| Step | `onboardingStep` | Prisma Field(s) Populated | Input Method | Options / Format |
| :---: | :--- | :--- | :--- | :--- |
| **1** | `STATUS` | `careerStage`, `experienceLevel` | Single-select inline buttons | `Student / Intern` (`STUDENT` → `INTERN`) · `Fresher (0–1 yr)` (`FRESHER` → `FRESHER_0_1`) · `Junior (1–3 yrs)` (`EXPERIENCED` → `JUNIOR_1_3`) · `Mid / Senior (3+ yrs)` (`EXPERIENCED` → `MID_3_PLUS`) |
| **2** | `OPP_TYPES` | `opportunityTypes` | Multi-select inline buttons + `Next` | `Internship`, `Full-Time`, `Part-Time`, `Contract` |
| **3** | `ROLES` | `preferredRoles` | Multi-select inline buttons (up to 3) + `Next` | `Frontend`, `Backend`, `Full Stack`, `Mobile`, `Data / AI`, `DevOps / Cloud`, `QA / Security`, `UI/UX & Product` |
| **4** | `SKILLS` | `skills` | Free-text comma-separated input (or optional resume upload later via `/preferences`) | e.g., `React, TypeScript, Node.js, Python` (normalized to canonical lowercase, deduplicated, max 15) |
| **5** | `LOCATION` | `workModes`, `preferredCities` | Multi-select work modes + city text or `Any India City` | Modes: `Remote`, `Hybrid`, `On-site` · Cities: e.g., `Bengaluru, Pune, Hyderabad` or `Any India City` |
| **6** | `DIGEST_TIME` | `digestHourIst` | Single-select inline buttons | `Morning (9:00 AM IST)` (`9`) · `Afternoon (2:00 PM IST)` (`14`) · `Evening (7:00 PM IST)` (`19`) |

**Onboarding Completion Behavior:**
1. Persist all fields, set `User.status = ACTIVE`, and clear `onboardingStep = null`.
2. Display a concise summary of the saved profile.
3. Immediately deliver an initial batch of up to **5 matching opportunities** (`score >= 45`) if available so the user gets Day-1 value immediately.
4. Returning users who run `/start` after completion do **not** reset their profile—they receive a greeting and quick menu (`/today`, `/preferences`, `/saved`).

### 5.2 Resume Upload (V1 — Parse-and-Discard via `/preferences`)
* Users can upload a PDF or DOCX resume (max `5 MB`) from `/preferences` → `Upload Resume`.
* The file is downloaded into memory, parsed locally (`pdf-parse` / `mammoth`) to extract canonical tech skills, and **immediately discarded from memory** (no raw file persistence).
* Opryn displays the extracted skills and asks the user to confirm (`Save Skills` / `Cancel`) before merging them into `User.skills`.

### 5.3 Daily Personalized Digest
* **Cadence:** Once per day at the user's selected IST slot (`digestHourIst`: `9`, `14`, or `19`).
* **Batch Size:** **5 to 10 opportunities** per digest (`score >= 45`), sorted by `score DESC, discoveredAt DESC`.
* **Header Message:**
  > **Opryn Daily Digest — {Date}**
  > Found **{N}** fresh matches for your profile today.
* **Zero Re-Delivery:** Never re-send an opportunity already `DELIVERED`, `SAVED`, `APPLIED`, or `DISMISSED` for that user.
* **Empty-State Rule:** If **0** qualifying unseen matches exist for the user that day, **do not send an empty digest**.
* **Paused Users:** Users with `status = PAUSED_USER` or `PAUSED_BLOCKED` are excluded from scheduled digests.

### 5.4 On-Demand Discovery (`/today` and `/more`)
* **`/today`:**
  * If a daily digest was already delivered to the user today, re-display today's delivered matches (so tapping `/today` twice never returns an empty error).
  * Otherwise, fetch and deliver up to **5 unseen matches** (`score >= 45`) and mark them `DELIVERED`.
  * If 0 qualifying matches exist, politely inform the user they are caught up and suggest broadening `/preferences`.
* **`/more`:**
  * Fetches the next batch of up to **3 unseen active opportunities** scoring `>= 40` and marks them `DELIVERED`.

### 5.5 Opportunity Card Layout & Inline Actions (Telegram MarkdownV2)

#### Canonical Opportunity Card Template
```text
{Role Title} — {Company Name}
📍 {Location} ({Work Mode})  |  💰 {Compensation}  |  🕒 {Posted Xh ago / Spotted today}

Skills: {Skill 1}, {Skill 2}, {Skill 3}
Why it fits: {Match Reason 1} • {Match Reason 2}
```
*(If `compensationText` is `null`, omit the `💰` segment cleanly. Never fabricate `postedAt`—use `Spotted today` when `postedAt` is `null`.)*

#### Inline Keyboard Buttons (Attached to Every Card)
* **Row 1:** `[ Apply Now ↗ ]` *(Direct URL button → `opportunity.applyUrl`)*
* **Row 2:** `[ Save ]` `[ Mark Applied ]` `[ Dismiss ]`

#### Button Callback Behavior (Full 36-char UUID)
* **`Save` (`opp:save:<uuid>`):** Sets `UserOpportunityMatch.action = SAVED`; updates button to `Saved ✓` with callback `opp:unsave:<uuid>`.
* **`Unsave` (`opp:unsave:<uuid>`):** Reverts `SAVED` → `DELIVERED`; updates button back to `Save` (`opp:save:<uuid>`).
* **`Mark Applied` (`opp:apply:<uuid>`):** Sets `UserOpportunityMatch.action = APPLIED` and `actionUpdatedAt = now()`; updates button to `Applied ✓` (one-way).
* **`Dismiss` (`opp:dismiss:<uuid>`):** Sets `UserOpportunityMatch.action = DISMISSED`; collapses/updates card to a minimal dismissed notice and excludes it permanently.

### 5.6 Profile, Tracking & Account Management
* **`/saved`:** Paginated list of `SAVED` opportunities (`list:page:saved:<page>`), newest first, with `Apply Now ↗`, `Mark Applied`, and `Remove` actions.
* **`/applied`:** Paginated list of `APPLIED` opportunities (`list:page:applied:<page>`) with dates marked applied.
* **`/profile`:** Displays current profile summary (career stage/experience, opportunity types, roles, skills, work modes/cities, digest time, notification status).
* **`/preferences`:** Inline menu to edit any single field (Opportunity Types, Roles, Skills, Work Mode/Cities, Digest Time, or Upload Resume) without redoing onboarding.
* **`/pause`:** Toggles `User.status` between `ACTIVE` and `PAUSED_USER` with confirmation text.
* **`/delete`:** Two-step confirmation (`Yes, delete my data` via `sys:del_ok:confirm` / `Cancel`). On confirmation, executes cascading hard-delete of the `User` row and all `UserOpportunityMatch` records.

---

## 6. Finalized V1 Bot Command List (BotFather)

| Command | BotFather Description | Behavior |
| :--- | :--- | :--- |
| `/start` | Start Opryn and set up your profile | Begins 6-step onboarding (new user) or shows quick menu (returning user) |
| `/today` | View today's top matched opportunities | Shows today's digest or fetches up to 5 unseen matches (`>= 45`) |
| `/more` | Discover more matching opportunities | Fetches next batch of up to 3 unseen active matches (`>= 40`) |
| `/saved` | View your saved opportunities | Paginated list of saved opportunities |
| `/applied` | View opportunities you applied to | Paginated list of applied opportunities with dates |
| `/profile` | View your current profile | Shows current profile summary and notification status |
| `/preferences` | Update roles, skills, location, digest time, or resume | Opens field-by-field inline editor + resume upload |
| `/pause` | Pause or resume daily digest notifications | Toggles `ACTIVE` ↔ `PAUSED_USER` |
| `/delete` | Permanently delete your Opryn account & data | Confirmation flow → cascading hard-delete |

---

## 7. V1 Success Metrics

| Metric | Target / Signal | Purpose |
| :--- | :--- | :--- |
| **Onboarding Completion Rate** | ≥ 75% of `/start` users complete Step 6 | Validates onboarding friction is low |
| **Digest Engagement Rate** | ≥ 30% of delivered digests trigger `Apply`, `Save`, or `Applied` | Validates relevance and card clarity |
| **Dismiss-to-Positive Ratio** | Decreasing dismiss rate over first 2 weeks | Measures matching quality |
| **7-Day Retention** | ≥ 40% of active users stay unpaused & interact within 7 days | Validates daily utility vs. noise |
| **Link / Expiry Error Rate** | < 5% expired or broken links delivered | Validates freshness & expiry pipeline |