import type { Opportunity, OpportunityType } from '@prisma/client';
import { ROLE_CATEGORY_LABELS, SKILL_ALIASES } from '../../config/taxonomy.js';
import type { MatchPreferences, ScoreBreakdown, ScoredOpportunity } from './types.js';

/**
 * Weighted 100-point scoring (docs/SPECS.MD §5).
 *
 * V1 reallocates the 5 V2 watchlist points, so the caps are exactly:
 * role 32 + skills 43 + freshness 15 + location 10 = 100.
 */

export const ROLE_POINTS_EXACT = 32;
export const ROLE_POINTS_ADJACENT = 12;
export const MAX_SKILL_POINTS = 43;
export const MAX_FRESHNESS_POINTS = 15;
export const MAX_LOCATION_POINTS = 10;

/** Digest and `/today` threshold (SPECS §5). */
export const DIGEST_MIN_SCORE = 45;
/** `/more` threshold (SPECS §5). */
export const MORE_MIN_SCORE = 40;

/** Listings older than this lose ranking points (SPECS §4.B). */
export const FRESHNESS_DECAY_DAYS = 14;
/** Size of the steep penalty. SPECS names the rule but not the size. */
export const FRESHNESS_DECAY_PENALTY = 10;

/** Listings older than this are not digest material (SPECS §5). */
export const DIGEST_MAX_AGE_DAYS = 21;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Roles that are close enough to earn partial role points. Symmetric. */
export const ADJACENT_ROLES: Readonly<Record<string, readonly string[]>> = {
  FRONTEND: ['FULLSTACK', 'MOBILE', 'DESIGN_PRODUCT'],
  BACKEND: ['FULLSTACK', 'DEVOPS_CLOUD', 'DATA_AI'],
  FULLSTACK: ['FRONTEND', 'BACKEND', 'MOBILE'],
  MOBILE: ['FULLSTACK', 'FRONTEND'],
  DATA_AI: ['BACKEND', 'DEVOPS_CLOUD'],
  DEVOPS_CLOUD: ['BACKEND', 'DATA_AI', 'QA_SECURITY'],
  QA_SECURITY: ['BACKEND', 'DEVOPS_CLOUD'],
  DESIGN_PRODUCT: ['FRONTEND'],
};

export function rolePoints(roleCategory: string, preferredRoles: readonly string[]): number {
  if (preferredRoles.includes(roleCategory)) {
    return ROLE_POINTS_EXACT;
  }
  const adjacent = ADJACENT_ROLES[roleCategory] ?? [];
  return adjacent.some((role) => preferredRoles.includes(role)) ? ROLE_POINTS_ADJACENT : 0;
}

/**
 * M = |userSkills ∩ oppSkills|, R = max(|oppSkills|, 1).
 * points = min(43, (M / R) * 33 + min(M, 5) * 2)
 */
export function skillPoints(
  userSkills: readonly string[],
  opportunitySkills: readonly string[],
): number {
  const user = new Set(userSkills);
  const matched = opportunitySkills.filter((skill) => user.has(skill)).length;
  const total = Math.max(opportunitySkills.length, 1);
  const raw = (matched / total) * 33 + Math.min(matched, 5) * 2;
  return Math.round(Math.min(MAX_SKILL_POINTS, raw) * 100) / 100;
}

export function matchedSkillsOf(
  userSkills: readonly string[],
  opportunitySkills: readonly string[],
): string[] {
  const user = new Set(userSkills);
  return [...new Set(opportunitySkills.filter((skill) => user.has(skill)))];
}

/** 24h -> 15, 72h -> 11, 168h -> 6, older -> 0. */
export function freshnessPoints(ageHours: number): number {
  if (ageHours <= 24) {
    return 15;
  }
  if (ageHours <= 72) {
    return 11;
  }
  if (ageHours <= 168) {
    return 6;
  }
  return 0;
}

export function ageInHours(
  opportunity: Pick<Opportunity, 'postedAt' | 'discoveredAt'>,
  now: Date,
): number {
  const reference = opportunity.postedAt ?? opportunity.discoveredAt;
  return Math.max(0, (now.getTime() - reference.getTime()) / HOUR_MS);
}

export function ageInDays(
  opportunity: Pick<Opportunity, 'postedAt' | 'discoveredAt'>,
  now: Date,
): number {
  return ageInHours(opportunity, now) / 24;
}

/** 10 for mode + city, 6 for a fallback fit, else 0. */
export function locationPoints(
  opportunity: Pick<Opportunity, 'workMode' | 'locations'>,
  preferences: MatchPreferences,
): number {
  const modeMatch = preferences.workModes.includes(opportunity.workMode);
  const cityMatch =
    opportunity.workMode === 'REMOTE'
      ? preferences.workModes.includes('REMOTE') || preferences.preferredCities.includes('Remote')
      : cityMatchesForScoring(opportunity, preferences);

  if (modeMatch && cityMatch) {
    return MAX_LOCATION_POINTS;
  }
  if (modeMatch || cityMatch) {
    return 6;
  }
  return 0;
}

// Local copy to keep `scoring.ts` free of a circular import with eligibility.
function cityMatchesForScoring(
  opportunity: Pick<Opportunity, 'locations'>,
  preferences: MatchPreferences,
): boolean {
  if (preferences.preferredCities.includes('Any India City')) {
    return opportunity.locations.length > 0;
  }
  const cities = new Set(opportunity.locations.map((location) => location.toLowerCase()));
  return preferences.preferredCities.some((city) => cities.has(city.toLowerCase()));
}

/** Steep penalty once a listing is past the decay window. */
export function decayPoints(ageHours: number): number {
  return ageHours > FRESHNESS_DECAY_DAYS * 24 ? FRESHNESS_DECAY_PENALTY : 0;
}

export interface ScoreResult {
  score: number;
  breakdown: ScoreBreakdown;
  matchedSkills: string[];
  ageHours: number;
}

export function scoreParts(
  opportunity: Pick<Opportunity, 'roleCategory' | 'skills' | 'workMode' | 'locations' | 'postedAt' | 'discoveredAt'>,
  preferences: MatchPreferences,
  now: Date,
): ScoreResult {
  const ageHours = ageInHours(opportunity, now);
  const role = rolePoints(opportunity.roleCategory, preferences.preferredRoles);
  const skills = skillPoints(preferences.skills, opportunity.skills);
  const freshness = freshnessPoints(ageHours);
  const location = locationPoints(opportunity, preferences);
  const decay = decayPoints(ageHours);
  const total = Math.max(0, Math.round((role + skills + freshness + location - decay) * 100) / 100);

  return {
    score: total,
    breakdown: { role, skills, freshness, location, decay, total },
    matchedSkills: matchedSkillsOf(preferences.skills, opportunity.skills),
    ageHours,
  };
}

// ---------------------------------------------------------------------------
// Reasons
// ---------------------------------------------------------------------------

const SKILL_LABELS: Readonly<Record<string, string>> = {
  nodejs: 'Node.js',
  nextjs: 'Next.js',
  postgresql: 'PostgreSQL',
  mysql: 'MySQL',
  mongodb: 'MongoDB',
  aws: 'AWS',
  gcp: 'GCP',
  sql: 'SQL',
  html: 'HTML',
  css: 'CSS',
  grpc: 'gRPC',
  graphql: 'GraphQL',
  csharp: 'C#',
  cpp: 'C++',
  dotnet: '.NET',
  c: 'C',
  ios: 'iOS',
  uiux: 'UI/UX',
  githubactions: 'GitHub Actions',
  powerbi: 'Power BI',
  ml: 'ML',
  nlp: 'NLP',
  llm: 'LLMs',
  sklean: 'scikit-learn',
  sklearn: 'scikit-learn',
  reactnative: 'React Native',
  designsystems: 'Design Systems',
  productmanagement: 'Product Management',
  manualtesting: 'Manual Testing',
};

/** Human label for a canonical skill tag. */
export function skillLabel(tag: string): string {
  const special = SKILL_LABELS[tag];
  if (special !== undefined) {
    return special;
  }

  const alias = SKILL_ALIASES[tag]?.[0] ?? tag;
  return alias
    .split(/[\s-]+/)
    .filter((word) => word.length > 0)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(' ');
}

const TYPE_LABELS: Readonly<Record<OpportunityType, string>> = {
  INTERNSHIP: 'internship',
  FULL_TIME: 'full-time role',
  PART_TIME: 'part-time role',
  CONTRACT: 'contract role',
};

const WORK_MODE_LABELS: Readonly<Record<string, string>> = {
  REMOTE: 'Remote',
  HYBRID: 'Hybrid',
  ONSITE: 'On-site',
  UNKNOWN: 'Location unknown',
};

/**
 * Relative age wording: `today`, `21h ago` or `2d ago`.
 *
 * The card header and `matchReasons` both call this one helper, so they can
 * never disagree (for example `Spotted 21h ago` in both places).
 */
export function freshnessAgeLabel(ageHours: number): string {
  if (ageHours < 1) {
    return 'today';
  }
  if (ageHours < 24) {
    return `${Math.floor(ageHours)}h ago`;
  }
  return `${Math.floor(ageHours / 24)}d ago`;
}

/** `Posted 6h ago` when the source gave a date, `Spotted 21h ago` otherwise. */
export function freshnessReason(
  opportunity: Pick<Opportunity, 'postedAt'>,
  ageHours: number,
): string {
  const verb = opportunity.postedAt === null ? 'Spotted' : 'Posted';
  return `${verb} ${freshnessAgeLabel(ageHours)}`;
}

interface ReasonCandidate {
  text: string;
  points: number;
}

export function buildMatchReasons(input: {
  opportunity: Pick<Opportunity, 'roleCategory' | 'locations' | 'workMode' | 'opportunityType' | 'postedAt'>;
  matchedSkills: readonly string[];
  breakdown: ScoreBreakdown;
  ageHours: number;
  limit?: number;
}): string[] {
  const { opportunity, matchedSkills, breakdown, ageHours } = input;
  const candidates: ReasonCandidate[] = [];

  if (matchedSkills.length > 0) {
    candidates.push({
      text: `Matches ${matchedSkills.slice(0, 3).map(skillLabel).join(', ')}`,
      points: breakdown.skills + 10,
    });
  }

  const roleLabel = ROLE_CATEGORY_LABELS[opportunity.roleCategory as keyof typeof ROLE_CATEGORY_LABELS];
  if (breakdown.role === ROLE_POINTS_EXACT && roleLabel !== undefined) {
    candidates.push({ text: `Matches your ${roleLabel} preference`, points: breakdown.role });
  } else if (breakdown.role === ROLE_POINTS_ADJACENT && roleLabel !== undefined) {
    candidates.push({ text: `Close to your ${roleLabel} roles`, points: breakdown.role });
  }

  if (breakdown.location > 0) {
    const typeLabel = TYPE_LABELS[opportunity.opportunityType];
    if (opportunity.workMode === 'REMOTE') {
      candidates.push({ text: `Remote ${typeLabel}`, points: breakdown.location + 1 });
    } else {
      const modeLabel = WORK_MODE_LABELS[opportunity.workMode] ?? 'On-site';
      const city = opportunity.locations[0] ?? 'India';
      candidates.push({ text: `${modeLabel} in ${city}`, points: breakdown.location });
    }
  }

  if (breakdown.freshness > 0) {
    candidates.push({ text: freshnessReason(opportunity, ageHours), points: breakdown.freshness });
  }

  return candidates
    .sort((a, b) => b.points - a.points || a.text.localeCompare(b.text))
    .slice(0, input.limit ?? 3)
    .map((candidate) => candidate.text);
}

export function scoreOpportunity(
  opportunity: Opportunity,
  preferences: MatchPreferences,
  now: Date = new Date(),
): ScoredOpportunity {
  const parts = scoreParts(opportunity, preferences, now);
  const matchReasons = buildMatchReasons({
    opportunity,
    matchedSkills: parts.matchedSkills,
    breakdown: parts.breakdown,
    ageHours: parts.ageHours,
  });

  return {
    opportunity,
    score: parts.score,
    breakdown: parts.breakdown,
    matchReasons,
    ageHours: parts.ageHours,
    matchedSkills: parts.matchedSkills,
  };
}

/** score DESC, then discoveredAt DESC, then id ASC for a stable order. */
export function compareScored(a: ScoredOpportunity, b: ScoredOpportunity): number {
  if (b.score !== a.score) {
    return b.score - a.score;
  }
  const discovered = b.opportunity.discoveredAt.getTime() - a.opportunity.discoveredAt.getTime();
  if (discovered !== 0) {
    return discovered;
  }
  return a.opportunity.id.localeCompare(b.opportunity.id);
}

export { DAY_MS, HOUR_MS };
