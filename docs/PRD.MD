# OPRYN — Product Requirements Document (PRD)

**Product Name:** Opryn (*Opportunities Right Now!*)  
**Telegram Bot:** `@oprynbot`  
**Document Version:** 1.0 (V1 Scope)  
**Status:** Draft for Approval  
**Companion Docs:** `TRD.md` · `SPECS.md` · `V1-IMPLEMENTATION-PLAN.md`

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
1. **Freshness:** Surface opportunities while they are genuinely active and worth applying to, clearly distinguishing when a role was posted vs. when Opryn discovered it.
2. **Relevance:** Match listings against a user's roles, skills, experience level, opportunity type, and work mode.
3. **Convenience:** Deliver clean, scannable cards inside Telegram with direct links to the original application page.

---

## 2. Target Audience & V1 Scope

### 2.1 Geographic Scope (V1)
* **Primary Market:** India (on-site and hybrid roles in Indian cities, plus remote roles open to India).

### 2.2 Domain & Role Scope (V1)
* **Industry:** Technology & Software only.
* **Target Roles:**
  * Software Engineering (SWE)
  * Frontend Development
  * Backend Development
  * Full Stack Development
  * Data Science & Analytics
  * AI / Machine Learning
  * DevOps & Cloud
  * UI/UX & Product Design
* **Opportunity Types:** Internships and Entry-Level / Full-Time Jobs.

### 2.3 Target User Personas (V1)
1. **College / Engineering Student:** Seeking summer, winter, or off-cycle tech internships (remote or in major tech hubs).
2. **Fresher / Recent Graduate:** Seeking their first full-time tech role or internship-to-PPO opportunity (0 years experience).
3. **Early-Career Developer (0–2 Years):** Looking for relevant junior tech roles without wading through senior/staff-level noise.

---

## 3. Strict V1 vs. V2+ Boundary

To keep V1 lean, reliable, and shippable, anything not explicitly listed in **V1 In-Scope** is deferred.

| Capability | V1 (In-Scope) | V2+ (Deferred) |
| :--- | :---: | :---: |
| Guided conversational onboarding (inline buttons + text) | **Yes** | — |
| Personalized daily digest (5–10 top matches) | **Yes** | — |
| On-demand discovery (`/today`, `/more`) | **Yes** | — |
| Opportunity card actions (`Apply`, `Save`, `Applied`, `Dismiss`) | **Yes** | — |
| Saved & Applied lists (`/saved`, `/applied`) | **Yes** | — |
| Profile & preference editing (`/profile`, `/preferences`) | **Yes** | — |
| Notification pause/resume (`/pause`) & account deletion (`/delete`) | **Yes** | — |
| Deterministic weighted matching + short match reason on cards | **Yes** | — |
| Multi-source ingestion, normalization, deduplication, expiry checks | **Yes** | — |
| Resume upload, parsing, and file storage (`/resume`) | No | **V1.5 / V2** |
| Real-time / instant push alerts | No | **V2** |
| Company watchlists (`/companies`) | No | **V2** |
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
* **Direct and respectful of the user's time:** No fluff, no hype, no excessive emojis, no spammy exclamation marks.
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
> **Step 1 of 6:** What best describes your current status?

*(Inline buttons: `Student` · `Fresher (0 yrs)` · `Early Career (1–2 yrs)`)*

---

## 5. User Journeys & Functional Requirements

### 5.1 Conversational Onboarding Flow
Onboarding must be completable in **under 60 seconds**, primarily using Telegram inline keyboards with minimal typing.

| Step | Field | Input Method | Options / Format | Required |
| :---: | :--- | :--- | :--- | :---: |
| **1** | Current Status | Single-select inline buttons | `Student`, `Fresher (0 yrs)`, `Early Career (1–2 yrs)` | Yes |
| **2** | Opportunity Types | Multi-select inline buttons + `Next` | `Internship`, `Full-Time` | Yes |
| **3** | Preferred Roles | Multi-select inline buttons (up to 3) + `Next` | `SWE`, `Frontend`, `Backend`, `Full Stack`, `Data / Analytics`, `AI / ML`, `DevOps / Cloud`, `UI/UX Design` | Yes |
| **4** | Core Skills | Free-text comma-separated input (or quick-tap suggestions) | e.g., `React, TypeScript, Node.js, Python` (normalized and deduplicated; max 15 skills) | Yes |
| **5** | Work Mode & Location | Multi-select inline buttons + optional city text | Modes: `Remote`, `Hybrid`, `On-site` · Preferred cities (e.g., `Bengaluru, Pune, Hyderabad` or `Any India`) | Yes |
| **6** | Digest Delivery Time | Single-select inline buttons | `Morning (9:00 AM IST)`, `Afternoon (2:00 PM IST)`, `Evening (7:00 PM IST)` | Yes |

**Onboarding Completion Behavior:**
1. Save user profile and mark onboarding as `COMPLETED`.
2. Display a concise summary of the saved profile.
3. Immediately trigger an initial batch of up to **5 matching opportunities** (if available) so the user experiences value on Day 1 without waiting for the next scheduled digest.
4. If a returning user runs `/start` after completing onboarding, do **not** reset their profile—greet them and show quick actions (`/today`, `/preferences`, `/saved`).

---

### 5.2 Daily Personalized Digest
* **Cadence:** Once per day at the user's selected IST slot (default: `9:00 AM IST`).
* **Batch Size:** **5 to 10 opportunities** per digest (configurable cap; default max 5–7 to keep Telegram chats readable).
* **Header Message:**
  > **Opryn Daily Digest — {Date}**
  > Found **{N}** fresh matches for your profile today.
* **Deduplication & Unseen Rule:** A digest must never re-send an opportunity the user has already received, saved, applied to, or dismissed.
* **Empty-State Rule:** If **0** new qualifying opportunities exist for the user that day, **do not send an empty/spammy digest**. (Users can still run `/today` manually, which will politely inform them that no new matches were found since their last check and suggest broadening preferences if needed.)
* **Paused Users:** Users with notifications paused (`/pause`) do not receive scheduled digests, but can still use `/today` and `/more` on demand.

---

### 5.3 On-Demand Discovery (`/today` and `/more`)
* **`/today`:** Fetches today's top unseen matches for the user (up to 5 cards). If the user already viewed today's digest, shows the remaining unseen matches for today or tells them they are all caught up.
* **`/more`:** Fetches the next batch of up to 5 ranked, unseen active opportunities matching the user's profile (lower rank or slightly older active listings still within freshness thresholds).

---

### 5.4 Opportunity Card Layout & Inline Actions

Each opportunity is sent as a clean, scannable Telegram message using Markdown/HTML formatting.

#### Standard Opportunity Card Template
```text
🔹 {Role Title}
🏢 {Company Name}
📍 {Location} · {Work Mode} · {Opportunity Type}
💰 {Stipend / Salary}   <-- omitted cleanly if unavailable
🛠 Skills: {Skill 1}, {Skill 2}, {Skill 3}

✨ Why it matches: {Short 1-line deterministic match reason}
🕒 {Posted Xd ago / Discovered today} · Source: {Source Name}
```

#### Inline Keyboard Buttons (Attached to Every Card)
Row 1: `[ Apply ↗ (Direct URL) ]`  
Row 2: `[ 🔖 Save ]` `[ ✅ Applied ]` `[ ✖ Dismiss ]`

#### Button Interaction Rules
* **`Apply ↗`:** Opens the original application URL directly in the user's browser.
* **`Save`:** Marks opportunity as `SAVED` for this user. Updates button label to `🔖 Saved` (toggling again un-saves).
* **`Applied`:** Marks opportunity as `APPLIED` for this user (removes from future recommendations). Updates button label to `✅ Applied`.
* **`Dismiss`:** Marks opportunity as `DISMISSED` for this user. Updates the message to a compact collapsed state (or removes action buttons with `✖ Dismissed`) and ensures the listing is never shown to the user again.

---

### 5.5 Profile, Tracking & Account Management
* **`/saved`:** Displays a paginated list of opportunities the user has saved (newest first), with quick `Apply ↗`, `✅ Mark Applied`, and `Remove` actions.
* **`/applied`:** Displays a paginated list of opportunities the user has marked as applied, along with the date marked.
* **`/profile`:** Displays the user's current profile summary (status, opportunity types, roles, skills, work mode/locations, digest time, notification status).
* **`/preferences`:** Opens an inline menu allowing the user to edit any single onboarding field (e.g., *Edit Roles*, *Edit Skills*, *Edit Locations*, *Change Digest Time*) without redoing the entire onboarding flow.
* **`/pause`:** Toggles scheduled daily digests between **Paused** and **Active**, with clear confirmation text.
* **`/delete`:** Prompts for explicit confirmation (`Yes, delete my data` / `Cancel`). On confirmation, permanently deletes the user's profile, preferences, and interaction history from Opryn's database.

---

## 6. Finalized V1 Bot Command List

This is the exact command set to register with BotFather for V1:

| Command | BotFather Description | Behavior |
| :--- | :--- | :--- |
| `/start` | Start Opryn and set up your profile | Begins onboarding (new user) or shows quick menu (returning user) |
| `/today` | View today's top matched opportunities | Sends up to 5 unseen matches for today |
| `/more` | Discover more matching opportunities | Sends the next batch of up to 5 unseen active matches |
| `/saved` | View your saved opportunities | Lists saved opportunities with Apply / Mark Applied / Remove |
| `/applied` | View opportunities you applied to | Lists applied opportunities with dates |
| `/profile` | View your current profile | Shows current profile summary and notification status |
| `/preferences` | Update roles, skills, location, or digest time | Opens field-by-field inline editor |
| `/pause` | Pause or resume daily digest notifications | Toggles daily scheduled delivery |
| `/delete` | Permanently delete your Opryn account & data | Confirmation flow → hard delete of user data |

---

## 7. Product Rules & Quality Guardrails

1. **Freshness Honesty:** Opryn must distinguish between `posted_at` (from source, when available) and `discovered_at` (when Opryn ingested it). Cards must never label an old listing as "Posted today" if only `discovered_at` is today.
2. **Zero Duplicate Spam:** If the same role is collected from multiple sources, it must be deduplicated into a single canonical opportunity before matching and delivery.
3. **Expiry Hygiene:** Opportunities that are closed, removed, or past their deadline must be marked inactive and excluded from digests, `/today`, and `/more`.
4. **Legitimate Sources Only:** All opportunity sources must be accessed via official APIs, public career board endpoints, or permitted feeds in compliance with source terms.
5. **Privacy by Design:** Collect only the minimum profile data needed for matching. No resume files are stored in V1. `/delete` must cleanly remove all user-identifiable records.
6. **Explainable Matching:** Every recommended card must include a short, human-readable `Why it matches` line grounded in the actual matching signals (e.g., *"Matches your Frontend role + React, TypeScript skills · Remote"*).

---

## 8. V1 Success Metrics

| Metric | Target / Signal | Purpose |
| :--- | :--- | :--- |
| **Onboarding Completion Rate** | ≥ 75% of `/start` users complete Step 6 | Validates onboarding friction is low |
| **Digest Engagement Rate** | ≥ 30% of delivered digests trigger `Apply`, `Save`, or `Applied` | Validates relevance and card clarity |
| **Dismiss-to-Positive Ratio** | Decreasing dismiss rate over first 2 weeks | Measures matching quality |
| **7-Day Retention** | ≥ 40% of active users stay unpaused & interact within 7 days | Validates daily utility vs. noise |
| **Link / Expiry Error Rate** | < 5% expired or broken links delivered | Validates freshness & expiry pipeline |

---

## 9. Handoff Dependencies for `TRD.md` & `SPECS.md`

This PRD locks the following inputs for the engineering documentation:
* **User Profile Schema (`SPECS.md`):** Must store Telegram user ID, status, opportunity types, target roles (up to 3), normalized skills (up to 15), work modes, preferred cities, digest time slot (IST), `is_paused`, and onboarding state.
* **User–Opportunity Interactions (`SPECS.md`):** Must track `DELIVERED`, `SAVED`, `APPLIED`, and `DISMISSED` states per `(user_id, opportunity_id)` to enforce zero re-delivery and power `/saved` and `/applied`.
* **Canonical Opportunity Schema (`SPECS.md`):** Must support title, company, location, work mode, opportunity type, optional salary/stipend, extracted skills, `posted_at`, `discovered_at`, `expires_at` / active status, source name, and direct application URL.
* **Matching Engine (`SPECS.md`):** Deterministic weighted scoring based on role, skills, experience/status eligibility, opportunity type, work mode/location, and freshness, plus generation of a 1-line `match_reason`.
* **Scheduling & Delivery (`TRD.md`):** Must support scheduled daily digest dispatch across the 3 IST time slots (`09:00`, `14:00`, `19:00`), respecting Telegram rate limits and skipping users with 0 new matches or `is_paused = true`.
* **Account Deletion (`TRD.md` / `SPECS.md`):** Must support cascading hard-deletion of user profile and interaction records via `/delete`.