import type { ExperienceLevel, OpportunityType, WorkMode } from '@prisma/client';
import { z } from 'zod';
import {
  ANY_INDIA_CITY,
  findIndianCities,
  isIndianCity,
  isRoleCategory,
  normalizeCities,
  normalizeCity,
  REMOTE_CITY,
  ROLE_CATEGORIES,
  type RoleCategory,
} from '../config/taxonomy.js';
import { buildDedupeHash } from '../utils/hash.js';
import { extractSkillsFromText } from '../domain/users/skills.js';
import {
  isIngestionSource,
  type IngestionSource,
  type RawListing,
} from './connectors/types.js';

/**
 * Raw listing -> CanonicalOpportunity (docs/SPECS.MD §2) plus the three
 * pre-storage filter gates (docs/SPECS.MD §1):
 *   1. India / Remote eligibility
 *   2. Tech or product domain
 *   3. Posting age under 30 days
 *
 * Nothing here touches the database or the network, so it is cheap to test.
 */

export const MAX_OPPORTUNITY_AGE_DAYS = 30;
export const MAX_OPPORTUNITY_SKILLS = 20;
const MAX_SHORT_TEXT = 120;

const sourceSchema = z.custom<IngestionSource>(
  (value) => typeof value === 'string' && isIngestionSource(value),
  'Unknown ingestion source',
);

const roleCategorySchema = z.custom<RoleCategory>(
  (value) => typeof value === 'string' && isRoleCategory(value),
  'Unknown role category',
);

const opportunityTypeSchema = z.enum(['INTERNSHIP', 'FULL_TIME', 'PART_TIME', 'CONTRACT']);
const workModeSchema = z.enum(['REMOTE', 'HYBRID', 'ONSITE', 'UNKNOWN']);
const experienceLevelSchema = z.enum(['INTERN', 'FRESHER_0_1', 'JUNIOR_1_3', 'MID_3_PLUS']);

/** Strict schema from docs/SPECS.MD §2. Unknown keys are rejected. */
export const CanonicalOpportunitySchema = z.strictObject({
  source: sourceSchema,
  sourceJobId: z.string().min(1).max(200),
  dedupeHash: z.string().regex(/^[a-f0-9]{64}$/),
  applyUrl: z.string().refine((value) => URL.canParse(value), 'Invalid apply URL'),

  title: z.string().min(1).max(300),
  companyName: z.string().min(1).max(200),
  companySlug: z.string().regex(/^[a-z0-9]+$/),
  opportunityType: opportunityTypeSchema,
  roleCategory: roleCategorySchema,
  experienceLevel: experienceLevelSchema,

  workMode: workModeSchema,
  locations: z.array(z.string().min(1)).min(1),
  isIndiaEligible: z.boolean(),

  skills: z.array(z.string().min(1)).max(MAX_OPPORTUNITY_SKILLS + 20),
  minYearsExp: z.number().int().min(0).max(50).nullable(),
  maxYearsExp: z.number().int().min(0).max(50).nullable(),
  compensationText: z.string().min(1).nullable(),

  postedAt: z.date().nullable(),
  discoveredAt: z.date(),
  lastVerifiedAt: z.date(),
  expiresAt: z.date().nullable(),
  isActive: z.boolean(),
});

export type CanonicalOpportunity = z.infer<typeof CanonicalOpportunitySchema>;

// ---------------------------------------------------------------------------
// URLs
// ---------------------------------------------------------------------------

/** Tracking parameters that never change which job an URL points at. */
const TRACKING_PARAMS = new Set([
  'gclid',
  'fbclid',
  'msclkid',
  'yclid',
  'dclid',
  'twclid',
  'igshid',
  'mc_cid',
  'mc_eid',
  '_hsenc',
  '_hsmi',
  'ref',
  'ref_src',
  'gh_src',
  's_cid',
  'spm',
  'trk',
]);

function isTrackingParam(key: string): boolean {
  const lower = key.toLowerCase();
  return lower.startsWith('utm_') || TRACKING_PARAMS.has(lower);
}

/**
 * Returns the canonical apply URL with tracking parameters removed.
 * Returns `null` for anything that is not a usable http(s) URL.
 */
export function stripTrackingParams(rawUrl: string): string | null {
  const trimmed = (rawUrl ?? '').trim();
  if (trimmed.length === 0 || !URL.canParse(trimmed)) {
    return null;
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return null;
  }
  if (url.hostname.length === 0) {
    return null;
  }

  for (const key of [...url.searchParams.keys()]) {
    if (isTrackingParam(key)) {
      url.searchParams.delete(key);
    }
  }
  url.searchParams.sort();
  url.hash = '';

  return url.toString();
}

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

/** Collapses whitespace and drops any HTML left in a short field. */
export function cleanText(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lowercase alphanumeric company slug, e.g. `"Sarvam AI"` -> `"sarvamai"`. */
export function toCompanySlug(companyName: string): string {
  const slug = companyName.toLowerCase().replace(/[^a-z0-9]+/g, '');
  return slug.length > 0 ? slug : 'company';
}

// ---------------------------------------------------------------------------
// Role category (Domain Gate)
// ---------------------------------------------------------------------------

const ROLE_KEYWORDS: Readonly<Record<RoleCategory, readonly string[]>> = {
  FRONTEND: [
    'frontend',
    'front end',
    'front-end',
    'frontend engineer',
    'frontend developer',
    'ui engineer',
    'ui developer',
    'web developer',
    'javascript developer',
    'react developer',
    'angular developer',
    'vue developer',
  ],
  BACKEND: [
    'backend',
    'back end',
    'back-end',
    'backend engineer',
    'backend developer',
    'api engineer',
    'api developer',
    'server side',
    'node.js developer',
    'java developer',
    'python developer',
    'golang developer',
    'microservices',
  ],
  FULLSTACK: ['full stack', 'fullstack', 'full-stack', 'mern', 'mean stack'],
  MOBILE: [
    'mobile engineer',
    'mobile developer',
    'android',
    'ios developer',
    'flutter',
    'react native',
    'kotlin developer',
    'swift developer',
    'app developer',
  ],
  DATA_AI: [
    'data scientist',
    'data science',
    'data analyst',
    'data engineer',
    'machine learning',
    'ml engineer',
    'ai engineer',
    'deep learning',
    'nlp engineer',
    'business intelligence',
    'llm engineer',
    'analytics engineer',
  ],
  DEVOPS_CLOUD: [
    'devops',
    'dev ops',
    'cloud engineer',
    'site reliability',
    'platform engineer',
    'infrastructure engineer',
    'kubernetes',
    'aws engineer',
    'sre',
  ],
  QA_SECURITY: [
    'qa engineer',
    'quality assurance',
    'test engineer',
    'sdet',
    'automation tester',
    'manual tester',
    'security engineer',
    'security analyst',
    'penetration tester',
    'appsec',
    'cybersecurity',
  ],
  DESIGN_PRODUCT: [
    'product designer',
    'ui/ux',
    'ui ux',
    'ux designer',
    'ui designer',
    'interaction designer',
    'product manager',
    'product management',
    'design systems',
  ],
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface KeywordMatch {
  category: RoleCategory;
  index: number;
  length: number;
}

const ROLE_PATTERNS: readonly { category: RoleCategory; pattern: RegExp }[] = (
  Object.entries(ROLE_KEYWORDS) as [RoleCategory, readonly string[]][]
).flatMap(([category, keywords]) =>
  keywords.map((keyword) => ({
    category,
    pattern: new RegExp(`(?<![a-z0-9])${escapeRegExp(keyword.toLowerCase())}(?![a-z0-9])`, 'i'),
  })),
);

/**
 * Maps free text to one canonical role category.
 * The longest (most specific) keyword wins, so `"full stack"` beats `"backend"`.
 */
export function inferRoleCategory(text: string | null | undefined): RoleCategory | null {
  const haystack = cleanText(text).toLowerCase();
  if (haystack.length === 0) {
    return null;
  }

  let best: KeywordMatch | null = null;
  for (const { category, pattern } of ROLE_PATTERNS) {
    const match = pattern.exec(haystack);
    if (match === null) {
      continue;
    }
    const candidate: KeywordMatch = { category, index: match.index, length: match[0].length };
    if (
      best === null ||
      candidate.length > best.length ||
      (candidate.length === best.length &&
        (candidate.index < best.index ||
          (candidate.index === best.index &&
            ROLE_CATEGORIES.indexOf(candidate.category) < ROLE_CATEGORIES.indexOf(best.category))))
    ) {
      best = candidate;
    }
  }

  return best === null ? null : best.category;
}

// ---------------------------------------------------------------------------
// Work mode, opportunity type, experience level
// ---------------------------------------------------------------------------

export interface WorkModeInput {
  hint?: WorkMode | null;
  locations?: readonly string[];
}

export function inferWorkMode(input: WorkModeInput = {}): WorkMode {
  if (input.hint !== null && input.hint !== undefined) {
    return input.hint;
  }

  const locations = input.locations ?? [];
  const locationText = locations.join(' | ').toLowerCase();

  if (locations.some((location) => normalizeCity(location) === REMOTE_CITY) || /\bremote\b|\banywhere\b/.test(locationText)) {
    return 'REMOTE';
  }
  if (/\bhybrid\b/.test(locationText)) {
    return 'HYBRID';
  }
  if (locations.length > 0) {
    return 'ONSITE';
  }
  return 'UNKNOWN';
}

const TITLE_TYPE_PATTERNS: readonly { type: OpportunityType; pattern: RegExp }[] = [
  { type: 'INTERNSHIP', pattern: /\bintern\b|\binternship\b/i },
  { type: 'PART_TIME', pattern: /\bpart[- ]time\b/i },
  { type: 'CONTRACT', pattern: /\bcontract\b|\bfreelance\b|\bconsultant\b/i },
];

/** Title keywords win over description keywords. */
export function inferOpportunityType(title: string, description = ''): OpportunityType {
  for (const { type, pattern } of TITLE_TYPE_PATTERNS) {
    if (pattern.test(title)) {
      return type;
    }
  }
  for (const { type, pattern } of TITLE_TYPE_PATTERNS) {
    if (pattern.test(description)) {
      return type;
    }
  }
  return 'FULL_TIME';
}

const SENIOR_TITLE = /\bsenior\b|\bstaff\b|\blead\b|\bprincipal\b|\bmanager\b|\barchitect\b/i;
const INTERN_TITLE = /\bintern\b|\binternship\b/i;
const FRESHER_TITLE = /\bfresher\b|\bgraduate\b|\bentry[- ]level\b|\b0[- ]1\b|\btrainee\b/i;

export interface ExperienceInput {
  title?: string;
  minYearsExp?: number | null;
}

export function inferExperienceLevel(input: ExperienceInput): ExperienceLevel {
  const title = input.title ?? '';
  const min = input.minYearsExp ?? null;

  if ((min !== null && min >= 3) || SENIOR_TITLE.test(title)) {
    return 'MID_3_PLUS';
  }
  if (INTERN_TITLE.test(title)) {
    return 'INTERN';
  }
  if (min === 0 || FRESHER_TITLE.test(title)) {
    return 'FRESHER_0_1';
  }
  return 'JUNIOR_1_3';
}

/** Reads the first "N years" / "N+ years" / "N to M years" mention. */
export function extractMinYears(text: string | null | undefined): number | null {
  const match = /(\d{1,2})\s*(?:\+|to\s*\d{1,2}\s*)?(?:years?|yrs?)/i.exec(cleanText(text));
  if (match === null) {
    return null;
  }
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value < 0 || value > 40) {
    return null;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Location / eligibility gate
// ---------------------------------------------------------------------------

/** Regions that make a remote role closed to India (docs/SPECS.MD §1). */
const RESTRICTED_REGIONS = [
  'us',
  'usa',
  'u.s.',
  'united states',
  'america',
  'canada',
  'uk',
  'u.k.',
  'united kingdom',
  'england',
  'europe',
  'eu',
  'emea',
  'australia',
  'singapore',
  'latam',
] as const;

const RESTRICTED_PATTERN = new RegExp(
  `(?<![a-z])(${RESTRICTED_REGIONS.map((region) => escapeRegExp(region)).join('|')})(?![a-z])`,
  'i',
);

export type LocationVerdict =
  | 'INDIA'
  | 'GLOBAL_REMOTE'
  | 'REMOTE_REGION_RESTRICTED'
  | 'OUTSIDE_INDIA';

export interface LocationAssessment {
  eligible: boolean;
  isIndiaEligible: boolean;
  locations: string[];
  workMode: WorkMode;
  verdict: LocationVerdict;
}

export interface LocationInput {
  locations?: readonly string[];
  workModeHint?: WorkMode | null;
}

/** India city or country-level India turns into a normal stored location. */
function toStoredLocation(city: string): string {
  return city === ANY_INDIA_CITY ? 'India' : city;
}

export function assessLocation(input: LocationInput = {}): LocationAssessment {
  const rawLocations = (input.locations ?? []).map((location) => cleanText(location)).filter((location) => location.length > 0);
  const normalized = normalizeCities(rawLocations);
  const locationText = rawLocations.join(' | ').toLowerCase();

  const workMode = inferWorkMode({ hint: input.workModeHint, locations: rawLocations });
  const mentionsRemote =
    workMode === 'REMOTE' || /\bremote\b|\banywhere\b|\bwfh\b|work from home/.test(locationText);
  const mentionsIndia = /\bindia\b|\bbharat\b/.test(locationText);
  const detectedCities = rawLocations.flatMap((location) => findIndianCities(location));
  const hasIndianCity = detectedCities.length > 0;
  const remoteRestricted = RESTRICTED_PATTERN.test(locationText);

  const indiaLocations = [
    ...new Set([
      ...detectedCities,
      ...normalized
        .filter((city) => isIndianCity(city) || city === ANY_INDIA_CITY)
        .map(toStoredLocation),
    ]),
  ];

  if (hasIndianCity || mentionsIndia) {
    const locations = mentionsRemote ? [...new Set([...indiaLocations, REMOTE_CITY])] : indiaLocations;
    return {
      eligible: true,
      isIndiaEligible: true,
      locations: locations.length > 0 ? locations : ['India'],
      workMode: mentionsRemote ? 'REMOTE' : workMode === 'UNKNOWN' ? 'ONSITE' : workMode,
      verdict: 'INDIA',
    };
  }

  if (mentionsRemote && !remoteRestricted) {
    return {
      eligible: true,
      isIndiaEligible: true,
      locations: [REMOTE_CITY],
      workMode: 'REMOTE',
      verdict: 'GLOBAL_REMOTE',
    };
  }

  if (mentionsRemote && remoteRestricted) {
    return {
      eligible: false,
      isIndiaEligible: false,
      locations: normalized,
      workMode: 'REMOTE',
      verdict: 'REMOTE_REGION_RESTRICTED',
    };
  }

  return {
    eligible: false,
    isIndiaEligible: false,
    locations: normalized,
    workMode,
    verdict: 'OUTSIDE_INDIA',
  };
}

/** True when a known posting date is older than the accepted window. */
export function isTooOld(
  postedAt: Date | null,
  now: Date = new Date(),
  maxAgeDays: number = MAX_OPPORTUNITY_AGE_DAYS,
): boolean {
  if (postedAt === null) {
    return false;
  }
  const ageMs = now.getTime() - postedAt.getTime();
  return ageMs > maxAgeDays * 24 * 60 * 60 * 1000;
}

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------

export type NormalizeRejection =
  | 'MISSING_FIELDS'
  | 'INVALID_URL'
  | 'LOCATION_NOT_ELIGIBLE'
  | 'DOMAIN_NOT_ELIGIBLE'
  | 'TOO_OLD'
  | 'SCHEMA_INVALID';

export type NormalizeResult =
  | { ok: true; opportunity: CanonicalOpportunity }
  | { ok: false; reason: NormalizeRejection; detail: string };

export interface NormalizeOptions {
  now?: Date;
  maxAgeDays?: number;
  maxSkills?: number;
}

export function normalizeListing(
  listing: RawListing,
  source: IngestionSource,
  options: NormalizeOptions = {},
): NormalizeResult {
  const now = options.now ?? new Date();

  const title = cleanText(listing.title);
  const companyName = cleanText(listing.companyName);
  const sourceJobId = (listing.sourceJobId ?? '').trim();

  if (title.length === 0 || companyName.length === 0 || sourceJobId.length === 0) {
    return { ok: false, reason: 'MISSING_FIELDS', detail: 'title, company or job id is empty' };
  }

  const applyUrl = stripTrackingParams(listing.applyUrl);
  if (applyUrl === null) {
    return { ok: false, reason: 'INVALID_URL', detail: listing.applyUrl };
  }

  const description = cleanText(listing.description);
  const location = assessLocation({
    locations: listing.locations,
    workModeHint: listing.workModeHint,
  });
  if (!location.eligible) {
    return { ok: false, reason: 'LOCATION_NOT_ELIGIBLE', detail: location.verdict };
  }

  const department = cleanText(listing.department);
  const roleCategory =
    inferRoleCategory(title) ?? inferRoleCategory(department) ?? inferRoleCategory(description);
  if (roleCategory === null) {
    return { ok: false, reason: 'DOMAIN_NOT_ELIGIBLE', detail: title };
  }

  const postedAt = listing.postedAt ?? null;
  if (isTooOld(postedAt, now, options.maxAgeDays)) {
    return { ok: false, reason: 'TOO_OLD', detail: postedAt?.toISOString() ?? 'unknown' };
  }

  const yearsText = `${title} ${description}`;
  const minYearsExp = extractMinYears(yearsText);
  const experienceLevel = inferExperienceLevel({ title, minYearsExp });
  const opportunityType = listing.opportunityTypeHint ?? inferOpportunityType(title, description);
  const skills = extractSkillsFromText(
    `${title}\n${description}`,
    options.maxSkills ?? MAX_OPPORTUNITY_SKILLS,
  );

  const compensation = cleanText(listing.compensationText).slice(0, MAX_SHORT_TEXT);
  const dedupeHash = buildDedupeHash({
    companyName,
    title,
    primaryLocation: location.locations[0] ?? null,
    workMode: location.workMode,
  });

  const candidate = {
    source,
    sourceJobId,
    dedupeHash,
    applyUrl,
    title: title.slice(0, 300),
    companyName: companyName.slice(0, 200),
    companySlug: toCompanySlug(companyName),
    opportunityType,
    roleCategory,
    experienceLevel,
    workMode: location.workMode,
    locations: location.locations.slice(0, 10),
    isIndiaEligible: location.isIndiaEligible,
    skills,
    minYearsExp,
    maxYearsExp: null,
    compensationText: compensation.length === 0 ? null : compensation,
    postedAt,
    discoveredAt: now,
    lastVerifiedAt: now,
    expiresAt: null,
    isActive: true,
  };

  const parsed = CanonicalOpportunitySchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      ok: false,
      reason: 'SCHEMA_INVALID',
      detail: parsed.error.issues.map((issue) => issue.path.join('.')).join(', '),
    };
  }

  return { ok: true, opportunity: parsed.data };
}

export interface NormalizeBatchSummary {
  normalized: CanonicalOpportunity[];
  rejected: Record<NormalizeRejection, number>;
}

/** Normalizes a whole batch and counts the rejections per gate. */
export function normalizeListings(
  listings: readonly RawListing[],
  source: IngestionSource,
  options: NormalizeOptions = {},
): NormalizeBatchSummary {
  const normalized: CanonicalOpportunity[] = [];
  const rejected: Record<NormalizeRejection, number> = {
    MISSING_FIELDS: 0,
    INVALID_URL: 0,
    LOCATION_NOT_ELIGIBLE: 0,
    DOMAIN_NOT_ELIGIBLE: 0,
    TOO_OLD: 0,
    SCHEMA_INVALID: 0,
  };

  for (const listing of listings) {
    const result = normalizeListing(listing, source, options);
    if (result.ok) {
      normalized.push(result.opportunity);
    } else {
      rejected[result.reason] += 1;
    }
  }

  return { normalized, rejected };
}
