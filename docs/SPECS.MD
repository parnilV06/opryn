# Opryn (`@oprynbot`) — Detailed Engineering Specifications (V1)

**Version:** 1.0 (V1 Baseline)  
**Scope:** India Tech & Product Jobs/Internships (Students, Freshers, Early-Career)

---

## 1. V1 Opportunity Sources & Ingestion Strategy

V1 prioritizes **high-signal, structured, policy-compliant sources** with direct application URLs—avoiding brittle HTML scrapers.

### Tier 1: Direct ATS Public Job Board APIs (Highest Freshness & Signal)
Curated seed list of 150–300 tech companies hiring in India (startups, unicorns, and global remote-first engineering teams).

| Source | Endpoint Pattern | Polling Cadence | Notes |
| :--- | :--- | :--- | :--- |
| **Greenhouse** | `https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true` | Every 2 hours | Returns full HTML description, locations, departments, `updated_at`. |
| **Lever** | `https://api.lever.co/v0/postings/{company}?mode=json` | Every 2 hours | Clean JSON with `createdAt` epoch ms, categories (`commitment`, `location`, `team`). |
| **Ashby** | `https://api.ashbyhq.com/posting-api/job-board/{board_name}` | Every 2 hours | Fast growing among AI/devtool startups; includes `publishedDate` and `isRemote`. |

### Tier 2: Aggregator APIs (Broad Coverage)

| Source | Access Method | Polling Cadence | Filtering Applied at Ingestion |
| :--- | :--- | :--- | :--- |
| **Arbeitnow API** | Public JSON Feed (`https://www.arbeitnow.com/api/job-board-api`) | Every 4 hours | Filter `remote == true` or India-accessible tech roles. |
| **Adzuna API** | Official REST API (`country=in`, category `it-jobs`) | Every 4 hours | Free tier API key; used for broader Indian metro coverage. |

### Ingestion Filter Gate (Pre-Storage)
Before saving any listing, the normalizer checks:
1. **Location / Eligibility Gate:** Location matches `India`, an Indian city/state, `Remote` (without US/EU-only restrictions), or `Anywhere`.
2. **Domain Gate:** Role maps to at least one canonical tech/product track (`Frontend`, `Backend`, `Full Stack`, `Mobile`, `Data/AI/ML`, `DevOps/Cloud`, `QA/Security`, `UI/UX/Product`).
3. **Age Gate:** If `postedAt` is explicitly known and older than `30 days`, discard on initial ingestion.

---

## 2. Canonical Normalized Opportunity Schema

Every raw listing is transformed into this strict Zod-validated structure before entering the database.

```typescript
export type OpportunityType = 'INTERNSHIP' | 'FULL_TIME' | 'PART_TIME' | 'CONTRACT';
export type WorkMode = 'REMOTE' | 'HYBRID' | 'ONSITE' | 'UNKNOWN';
export type ExperienceLevel = 'INTERN' | 'FRESHER_0_1' | 'JUNIOR_1_3' | 'MID_3_PLUS';

export interface CanonicalOpportunity {
  // Identity & Provenance
  source: 'GREENHOUSE' | 'LEVER' | 'ASHBY' | 'ARBEITNOW' | 'ADZUNA';
  sourceJobId: string;               // Unique ID within that source
  dedupeHash: string;                // SHA-256(normalizedCompany + normalizedTitle + primaryLocation)
  applyUrl: string;                  // Canonical direct application URL (UTM params stripped)

  // Core Metadata
  title: string;                     // Cleaned job title
  companyName: string;               // Normalized company name
  companySlug: string;               // Lowercase alphanumeric slug (e.g., "razorpay")
  opportunityType: OpportunityType;
  roleCategory: string;              // e.g., "BACKEND", "FRONTEND", "FULLSTACK", "DATA_AI", "DESIGN"
  experienceLevel: ExperienceLevel;

  // Location & Work Mode
  workMode: WorkMode;
  locations: string[];               // Normalized cities/countries (e.g., ["Bengaluru", "Remote"])
  isIndiaEligible: boolean;

  // Requirements & Compensation
  skills: string[];                  // Canonical lowercase skill tags (e.g., ["react", "typescript"])
  minYearsExp: number | null;
  maxYearsExp: number | null;
  compensationText: string | null;   // e.g., "₹25,000 - ₹35,000/mo" or null if undisclosed

  // Freshness & Lifecycle
  postedAt: Date | null;             // Original source timestamp (null if source omits it)
  discoveredAt: Date;                // Timestamp when Opryn first ingested it
  lastVerifiedAt: Date;              // Last time URL/API confirmed listing is still open
  expiresAt: Date | null;            // Explicit deadline if stated
  isActive: boolean;
}
```

---

## 3. Database Schema & Entity Relationship Diagram (ERD)

### Entity Relationship Overview

```text
+------------------+       1:N       +------------------------+
|       User       |---------------->| UserOpportunityMatch   |
+------------------+                 +------------------------+
| id (UUID, PK)    |                             |
| telegramId (UQ)  |                             | N:1
| status           |                             v
| preferences JSON |                 +------------------------+
+------------------+                 |      Opportunity       |
         |                           +------------------------+
         | 1:N                       | id (UUID, PK)          |
         v                           | dedupeHash (UQ)        |
+------------------+                 | source + sourceJobId   |
| CompanyWatchlist |                 | title, companySlug     |
+------------------+                 | skills String[] (GIN)  |
                                     | isActive, discoveredAt |
                                     +------------------------+
```

### Prisma Schema (`prisma/schema.prisma`)

```prisma
enum UserStatus {
  ONBOARDING
  ACTIVE
  PAUSED_USER
  PAUSED_BLOCKED
}

enum OpportunityType {
  INTERNSHIP
  FULL_TIME
  PART_TIME
  CONTRACT
}

enum WorkMode {
  REMOTE
  HYBRID
  ONSITE
  UNKNOWN
}

enum ExperienceLevel {
  INTERN
  FRESHER_0_1
  JUNIOR_1_3
  MID_3_PLUS
}

enum MatchAction {
  UNSEEN
  DELIVERED
  SAVED
  APPLIED
  DISMISSED
}

model User {
  id                  String                 @id @default(uuid())
  telegramId          BigInt                 @unique
  chatId              BigInt                 @unique
  firstName           String?
  username            String?
  status              UserStatus             @default(ONBOARDING)
  onboardingStep      String?                @default("STATUS")

  // Structured Preferences
  careerStage         String?                // STUDENT | FRESHER | EXPERIENCED
  opportunityTypes    OpportunityType[]
  preferredRoles      String[]               // e.g. ["FRONTEND", "FULLSTACK"]
  skills              String[]               // Canonical lowercase skills
  workModes           WorkMode[]
  preferredCities     String[]               // e.g. ["Bengaluru", "Hyderabad", "Remote"]
  experienceLevel     ExperienceLevel?
  digestHourIst       Int                    @default(9) // 9 = 09:00 IST

  createdAt           DateTime               @default(now())
  updatedAt           DateTime               @updatedAt
  lastActiveAt        DateTime               @default(now())

  matches             UserOpportunityMatch[]
  watchlist           CompanyWatchlist[]

  @@index([status, digestHourIst])
}

model Opportunity {
  id                  String                 @id @default(uuid())
  source              String
  sourceJobId         String
  dedupeHash          String                 @unique
  applyUrl            String

  title               String
  companyName         String
  companySlug         String
  opportunityType     OpportunityType
  roleCategory        String
  experienceLevel     ExperienceLevel

  workMode            WorkMode
  locations           String[]
  isIndiaEligible     Boolean                @default(true)

  skills              String[]
  minYearsExp         Int?
  maxYearsExp         Int?
  compensationText    String?

  postedAt            DateTime?
  discoveredAt        DateTime               @default(now())
  lastVerifiedAt      DateTime               @default(now())
  expiresAt           DateTime?
  isActive            Boolean                @default(true)

  matches             UserOpportunityMatch[]

  @@unique([source, sourceJobId])
  @@index([isActive, opportunityType, roleCategory])
  @@index([discoveredAt])
  @@index([skills], type: Gin)
}

model UserOpportunityMatch {
  id                  String      @id @default(uuid())
  userId              String
  opportunityId       String
  score               Float       // 0.0 to 100.0
  matchReasons        String[]    // e.g. ["Matches React, TypeScript", "Remote internship"]
  action              MatchAction @default(UNSEEN)

  createdAt           DateTime    @default(now())
  deliveredAt         DateTime?
  actionUpdatedAt     DateTime?

  user                User        @relation(fields: [userId], references: [id], onDelete: Cascade)
  opportunity         Opportunity @relation(fields: [opportunityId], references: [id], onDelete: Cascade)

  @@unique([userId, opportunityId])
  @@index([userId, action, score(sort: Desc)])
}

model CompanyWatchlist {
  id                  String   @id @default(uuid())
  userId              String
  companySlug         String
  companyName         String
  createdAt           DateTime @default(now())

  user                User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, companySlug])
}

model SourceSyncState {
  id                  String    @id @default(uuid())
  source              String
  boardIdentifier     String    // e.g. "razorpay" for Greenhouse
  lastSyncedAt        DateTime?
  lastSuccessAt       DateTime?
  consecutiveFailures Int       @default(0)
  isEnabled           Boolean   @default(true)

  @@unique([source, boardIdentifier])
}
```

---

## 4. Deduplication, Freshness & Expiry Rules

### A. Two-Stage Deduplication
1. **Exact Source Key Match:** Upsert on `(source, sourceJobId)` updates `lastVerifiedAt` without creating a duplicate row.
2. **Cross-Source Fingerprint (`dedupeHash`):**
   * Normalize `companyName`: lowercase, strip suffixes (`inc`, `ltd`, `pvt`, `technologies`, `labs`).
   * Normalize `title`: lowercase, remove noise tokens (`(f/m/d)`, `urgent`, `hiring`, punctuation).
   * Normalize `locationBucket`: `"remote"` if `workMode == REMOTE`, else primary normalized city (e.g., `"bengaluru"`).
   * Compute `SHA-256(`${normCompany}|${normTitle}|${locationBucket}`)`.
   * If `dedupeHash` already exists, keep the higher-priority source (ATS API > Aggregator) and update `lastVerifiedAt`.

### B. Freshness Transparency Rules
Opryn never fabricates posting dates:
* If `postedAt` is present from the source, display relative age (e.g., `Posted 6h ago`).
* If `postedAt` is `null`, display `Spotted today` (using `discoveredAt`), clearly distinguishing discovery time from original post time.
* **Freshness Decay:** Opportunities older than `14 days` receive a steep ranking penalty; listings older than `21 days` are excluded from daily digests (though still queryable via `/more` if verified active).

### C. Expiry & Availability Detection
The `catalog.expiry` worker runs every 6 hours on active opportunities:
1. **ATS API Reconciliation:** During each 2-hour poll of a Greenhouse/Lever/Ashby board, any previously active `sourceJobId` missing from the live JSON response is immediately marked `isActive = false`.
2. **HTTP Link Check:** For aggregator listings (`lastVerifiedAt > 24h`), send an HTTP `HEAD` (fallback `GET`) request. Statuses `404`, `410`, or redirects to generic `/careers` root pages mark `isActive = false`.
3. **Hard TTL:** Any listing not re-verified within `30 days` of `discoveredAt` automatically transitions to `isActive = false`.

---

## 5. Deterministic Matching & Scoring Logic

Matching runs in two phases: **Hard Eligibility Filtering** followed by **Weighted Scoring (0–100)**.

### Phase 1: Hard Eligibility Gates (Pass/Fail)
An opportunity is excluded for a user if **any** of the following fail:
1. `opportunity.isActive === true` and `opportunity.isIndiaEligible === true`.
2. User has not previously seen, dismissed, saved, or applied to this `opportunityId`.
3. `opportunity.opportunityType` is in `user.opportunityTypes` (e.g., an internship-only student never receives senior full-time roles).
4. **Experience Ceiling:** If `user.experienceLevel` is `INTERN` or `FRESHER_0_1`, exclude roles where `minYearsExp >= 2` or title contains `Senior`, `Staff`, `Lead`, `Principal`, or `Manager`.
5. **Work Mode / Location Gate:**
   * If `user.workModes` is `['REMOTE']` only, exclude `ONSITE` and `HYBRID` roles.
   * If role is `ONSITE` or `HYBRID`, at least one city in `opportunity.locations` must match `user.preferredCities` (unless user selected `"Any India City"`).

### Phase 2: Weighted Scoring Formula (`Max = 100 pts`)

$$\text{TotalScore} = W_{\text{role}} + W_{\text{skills}} + W_{\text{freshness}} + W_{\text{location}} + W_{\text{watchlist}}$$

| Factor | Max Points | Deterministic Calculation |
| :--- | :--- | :--- |
| **1. Role Alignment ($W_{\text{role}}$)** | **30 pts** | `30 pts` if `opportunity.roleCategory` is in `user.preferredRoles`; `10 pts` if adjacent role (e.g., Full Stack user viewing Backend); `0 pts` otherwise. |
| **2. Skill Overlap ($W_{\text{skills}}$)** | **40 pts** | Let $M = |\text{UserSkills} \cap \text{OppSkills}|$ and $R = \max(|\text{OppSkills}|, 1)$.<br>$\text{Score} = \min\left(40, \left(\frac{M}{R} \times 30\right) + (\min(M, 5) \times 2)\right)$.<br>*(Rewards both high percentage match and raw number of overlapping skills.)* |
| **3. Freshness Boost ($W_{\text{freshness}}$)** | **15 pts** | Age $h$ in hours since `postedAt ?? discoveredAt`:<br>• $h \le 24\text{h}$: `15 pts`<br>• $24\text{h} < h \le 72\text{h}$: `11 pts`<br>• $72\text{h} < h \le 168\text{h}$ (7d): `6 pts`<br>• $h > 168\text{h}$: `0 pts` |
| **4. Work Mode & City Fit ($W_{\text{location}}$)** | **10 pts** | `10 pts` if exact preferred work mode + preferred city match; `6 pts` if acceptable fallback match. |
| **5. Company Watchlist ($W_{\text{watchlist}}$)** | **5 pts** | `5 pts` bonus if `opportunity.companySlug` is in user's `CompanyWatchlist`. |

### Digest Threshold & Selection
* **Minimum Quality Threshold:** Only opportunities scoring **`>= 45 / 100`** are eligible for a user's daily digest. (If a user has fewer than 3 matches above 45, send only those high-quality matches rather than padding with irrelevant jobs.)
* **Daily Digest Cap:** Top **5 to 8** opportunities sorted by `score DESC, discoveredAt DESC`.
* **Explainability Generation:** Top 2–3 contributing factors are serialized into `matchReasons[]` (e.g., `["Matches React, Node.js, TypeScript", "Posted 8h ago", "Remote"]`).

---

## 6. Telegram Bot Commands & Callback Payload Contracts

### A. Finalized V1 Command Set

| Command | Behavior |
| :--- | :--- |
| `/start` | Initializes user record; starts 4-step conversational onboarding (or resumes if incomplete). |
| `/today` | Immediately fetches today's top matching opportunities (up to 5 cards) on demand. |
| `/more` | Fetches the next batch of 3 unseen opportunities scoring `>= 40`. |
| `/preferences` | Opens inline menu to edit Opportunity Type, Roles, Skills, Work Mode/Cities, or Resume upload. |
| `/profile` | Displays current active preferences, skill tags, and watchlist summary. |
| `/saved` | Lists bookmarked opportunities with pagination (`Prev / Next`). |
| `/applied` | Lists opportunities marked as applied with dates. |
| `/pause` | Toggles daily digest notifications between `ACTIVE` and `PAUSED_USER`. |
| `/deletedata` | Prompts confirmation to wipe all user data permanently. |

### B. Compact Callback Data Contract
Telegram restricts `callback_data` to **64 bytes max**. All inline button payloads must use a compact colon-delimited schema with short 8-char base62 IDs or UUID prefixes mapped safely:

**Format:** `<namespace>:<action>:<targetId>[:<extra>]`

| Namespace | Action | Payload Example | Resulting State Change |
| :--- | :--- | :--- | :--- |
| `opp` | `save` | `opp:save:9f8a2b1c` | Sets `UserOpportunityMatch.action = SAVED`; updates button to `Saved ✓`. |
| `opp` | `unsave` | `opp:unsave:9f8a2b1c` | Reverts `SAVED` -> `DELIVERED`; updates button back to `Save`. |
| `opp` | `apply` | `opp:apply:9f8a2b1c` | Sets `UserOpportunityMatch.action = APPLIED`; logs timestamp; updates button to `Applied ✓`. |
| `opp` | `dismiss` | `opp:dismiss:9f8a2b1c` | Sets `UserOpportunityMatch.action = DISMISSED`; deletes or collapses card message. |
| `pref` | `toggle` | `pref:toggle:role:BACKEND` | Toggles preference value during onboarding or `/preferences` menu. |
| `pref` | `done` | `pref:done:roles` | Advances onboarding conversation to next step. |
| `list` | `page` | `list:page:saved:2` | Renders page 2 of `/saved` or `/applied` list via `editMessageText`. |
| `sys` | `del_ok` | `sys:del_ok:confirm` | Executes cascading user deletion and sends confirmation. |

### C. Canonical Opportunity Card Layout (Telegram MarkdownV2)

```text
Backend Engineering Intern — Razorpay
📍 Bengaluru (Hybrid)  |  💰 ₹40,000/mo  |  🕒 Posted 5h ago

Skills: Node.js, TypeScript, PostgreSQL, Redis
Why it fits: Matches Node.js, TypeScript • Internship in Bengaluru

[ Apply Now ↗ ]
[ Save ]   [ Mark Applied ]   [ Dismiss ]
```

* **Button Row 1:** URL Button (`Apply Now ↗` -> `opportunity.applyUrl`).
* **Button Row 2:** Callback Buttons (`opp:save:<shortId>`, `opp:apply:<shortId>`, `opp:dismiss:<shortId>`).