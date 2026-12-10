import type { Opportunity, Prisma } from '@prisma/client';
import { ANY_INDIA_CITY, isIndianCity, normalizeCity, REMOTE_CITY } from '../../config/taxonomy.js';
import type { MatchPreferences } from './types.js';

/**
 * Phase 1 hard eligibility gates (docs/SPECS.MD §5).
 *
 * The cheap checks run in the Prisma query (`buildEligibilityWhere`). The
 * remaining rules run here as explicit guards, so the result never depends on
 * how the query planner treats `NULL`.
 */

export const ENTRY_LEVEL_MAX_YEARS = 2;

/** Titles that are off-limits to interns and freshers. */
export const SENIOR_TITLE_PATTERN = /\b(senior|staff|lead|principal|manager)\b/i;

export type EligibilityFailure =
  | 'INACTIVE'
  | 'NOT_INDIA_ELIGIBLE'
  | 'TYPE_NOT_PREFERRED'
  | 'EXPERIENCE_CEILING'
  | 'WORK_MODE'
  | 'CITY';

export function isEntryLevel(level: MatchPreferences['experienceLevel']): boolean {
  return level === 'INTERN' || level === 'FRESHER_0_1';
}

export function isSeniorTitle(title: string): boolean {
  return SENIOR_TITLE_PATTERN.test(title);
}

/** Gate 4: interns and freshers never see roles that need 2+ years or a senior title. */
export function passesExperienceCeiling(
  opportunity: Pick<Opportunity, 'title' | 'minYearsExp' | 'experienceLevel'>,
  level: MatchPreferences['experienceLevel'],
): boolean {
  if (!isEntryLevel(level)) {
    return true;
  }
  if (opportunity.minYearsExp !== null && opportunity.minYearsExp >= ENTRY_LEVEL_MAX_YEARS) {
    return false;
  }
  if (opportunity.experienceLevel === 'MID_3_PLUS') {
    return false;
  }
  return !isSeniorTitle(opportunity.title);
}

/** True when remote is the user's only accepted work mode. */
export function isRemoteOnly(preferences: MatchPreferences): boolean {
  return preferences.workModes.length === 1 && preferences.workModes[0] === 'REMOTE';
}

function opportunityCities(opportunity: Pick<Opportunity, 'locations'>): string[] {
  const cities: string[] = [];
  for (const location of opportunity.locations) {
    const city = normalizeCity(location);
    if (city !== null && city !== REMOTE_CITY) {
      cities.push(city);
    }
  }
  return cities;
}

/** Gate 5b: on-site and hybrid roles must name one of the user's cities. */
export function cityMatches(
  opportunity: Pick<Opportunity, 'locations'>,
  preferences: MatchPreferences,
): boolean {
  const cities = opportunityCities(opportunity);
  if (cities.length === 0) {
    return false;
  }

  if (preferences.preferredCities.includes(ANY_INDIA_CITY)) {
    return cities.some((city) => isIndianCity(city) || city === 'India');
  }

  const preferred = new Set(
    preferences.preferredCities
      .map((city) => normalizeCity(city))
      .filter((city): city is string => city !== null),
  );

  return cities.some((city) => preferred.has(city));
}

/** Gate 5: work mode and city fit. */
export function passesWorkModeAndCity(
  opportunity: Pick<Opportunity, 'workMode' | 'locations'>,
  preferences: MatchPreferences,
): boolean {
  if (isRemoteOnly(preferences) && (opportunity.workMode === 'ONSITE' || opportunity.workMode === 'HYBRID')) {
    return false;
  }

  if (opportunity.workMode === 'ONSITE' || opportunity.workMode === 'HYBRID') {
    return cityMatches(opportunity, preferences);
  }

  return true;
}

/** Full eligibility check in code. Returns `null` when the listing passes. */
export function checkEligibility(
  opportunity: Opportunity,
  preferences: MatchPreferences,
  deliveredOpportunityIds: ReadonlySet<string> = new Set(),
): EligibilityFailure | null {
  if (!opportunity.isActive) {
    return 'INACTIVE';
  }
  if (!opportunity.isIndiaEligible) {
    return 'NOT_INDIA_ELIGIBLE';
  }
  if (deliveredOpportunityIds.has(opportunity.id)) {
    return 'TYPE_NOT_PREFERRED';
  }
  if (!preferences.opportunityTypes.includes(opportunity.opportunityType)) {
    return 'TYPE_NOT_PREFERRED';
  }
  if (!passesExperienceCeiling(opportunity, preferences.experienceLevel)) {
    return 'EXPERIENCE_CEILING';
  }
  if (isRemoteOnly(preferences) && (opportunity.workMode === 'ONSITE' || opportunity.workMode === 'HYBRID')) {
    return 'WORK_MODE';
  }
  if (!passesWorkModeAndCity(opportunity, preferences)) {
    return 'CITY';
  }
  return null;
}

/**
 * Prisma filter for the gates that do not depend on city strings.
 * `/today` and digests rely on this together with `checkEligibility`.
 */
export function buildEligibilityWhere(
  preferences: MatchPreferences,
  userId: string,
): Prisma.OpportunityWhereInput {
  const where: Prisma.OpportunityWhereInput = {
    isActive: true,
    isIndiaEligible: true,
    opportunityType: { in: [...preferences.opportunityTypes] },
    // Gate 2: never re-show a listing that already has a match row.
    matches: { none: { userId } },
  };

  if (isEntryLevel(preferences.experienceLevel)) {
    where.experienceLevel = { not: 'MID_3_PLUS' };
    where.AND = [
      {
        OR: [{ minYearsExp: null }, { minYearsExp: { lt: ENTRY_LEVEL_MAX_YEARS } }],
      },
    ];
  }

  return where;
}
