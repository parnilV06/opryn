import type { MatchAction, Opportunity } from '@prisma/client';
import { prisma } from '../../db/client.js';
import { checkEligibility, buildEligibilityWhere } from './eligibility.js';
import {
  DIGEST_MAX_AGE_DAYS,
  DIGEST_MIN_SCORE,
  MORE_MIN_SCORE,
  ageInDays,
  compareScored,
  scoreOpportunity,
} from './scoring.js';
import type {
  Match,
  MatchList,
  MatchOptions,
  MatchPreferences,
  MatchingServiceApi,
  ScoredOpportunity,
} from './types.js';

/**
 * Chunk 4.4 — the deterministic matching engine (docs/SPECS.MD §5).
 *
 * Order of work: hard gates, then scoring, then sorting, then persistence.
 * Matches are stored with `action = UNSEEN`; Phase 5 and Phase 6 call
 * `markMatchesDelivered` only after Telegram accepts a message.
 */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
export const IST_TIMEZONE = 'Asia/Kolkata';

/** Start of the current day in IST (UTC+5:30), as a UTC `Date`. */
export function startOfIstDay(now: Date = new Date()): Date {
  const shifted = now.getTime() + IST_OFFSET_MS;
  const startOfDay = Math.floor(shifted / DAY_MS) * DAY_MS;
  return new Date(startOfDay - IST_OFFSET_MS);
}

function toPreferences(user: {
  experienceLevel: MatchPreferences['experienceLevel'];
  opportunityTypes: MatchPreferences['opportunityTypes'];
  preferredRoles: string[];
  skills: string[];
  workModes: MatchPreferences['workModes'];
  preferredCities: string[];
}): MatchPreferences {
  return {
    experienceLevel: user.experienceLevel,
    opportunityTypes: [...user.opportunityTypes],
    preferredRoles: [...user.preferredRoles],
    skills: [...user.skills],
    workModes: [...user.workModes],
    preferredCities: [...user.preferredCities],
  };
}

async function loadPreferences(userId: string): Promise<MatchPreferences | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      experienceLevel: true,
      opportunityTypes: true,
      preferredRoles: true,
      skills: true,
      workModes: true,
      preferredCities: true,
    },
  });

  return user === null ? null : toPreferences(user);
}

function toMatch(scored: ScoredOpportunity, matchId: string | null): Match {
  return {
    matchId,
    opportunity: scored.opportunity,
    score: scored.score,
    matchReasons: scored.matchReasons,
    breakdown: scored.breakdown,
  };
}

/** Idempotent on `(userId, opportunityId)`: an existing action is never reset. */
async function persistMatch(userId: string, scored: ScoredOpportunity): Promise<string> {
  const row = await prisma.userOpportunityMatch.upsert({
    where: {
      userId_opportunityId: { userId, opportunityId: scored.opportunity.id },
    },
    create: {
      userId,
      opportunityId: scored.opportunity.id,
      score: scored.score,
      matchReasons: scored.matchReasons,
      action: 'UNSEEN',
    },
    update: {
      score: scored.score,
      matchReasons: scored.matchReasons,
    },
  });

  return row.id;
}

/** Candidate listings that pass the cheap SQL gates. */
async function loadCandidates(
  userId: string,
  preferences: MatchPreferences,
): Promise<Opportunity[]> {
  if (preferences.opportunityTypes.length === 0) {
    return [];
  }

  return prisma.opportunity.findMany({
    where: buildEligibilityWhere(preferences, userId),
    orderBy: [{ discoveredAt: 'desc' }, { id: 'asc' }],
    take: 500,
  });
}

export async function getMatchesForUser(
  userId: string,
  options: MatchOptions = {},
): Promise<MatchList> {
  const now = options.now ?? new Date();
  const minScore = options.minScore ?? DIGEST_MIN_SCORE;
  const maxAgeDays =
    options.maxAgeDays === undefined ? DIGEST_MAX_AGE_DAYS : options.maxAgeDays;
  const limit = Math.min(Math.max(options.limit ?? 5, 1), 10);

  const preferences = await loadPreferences(userId);
  if (preferences === null) {
    return { matches: [], alreadyDeliveredToday: false };
  }

  const candidates = await loadCandidates(userId, preferences);
  const scored: ScoredOpportunity[] = [];

  for (const opportunity of candidates) {
    if (checkEligibility(opportunity, preferences) !== null) {
      continue;
    }
    if (maxAgeDays !== null && ageInDays(opportunity, now) > maxAgeDays) {
      continue;
    }

    const result = scoreOpportunity(opportunity, preferences, now);
    if (result.score >= minScore) {
      scored.push(result);
    }
  }

  scored.sort(compareScored);
  const selected = scored.slice(0, limit);
  const matches: Match[] = [];

  for (const result of selected) {
    const matchId = await persistMatch(userId, result);
    matches.push(toMatch(result, matchId));
  }

  return { matches, alreadyDeliveredToday: false };
}

const VISIBLE_ACTIONS: MatchAction[] = ['UNSEEN', 'DELIVERED', 'SAVED', 'APPLIED'];

/** `/today`: return today's delivered matches instead of an empty list. */
export async function getTodayMatches(userId: string): Promise<MatchList> {
  const startOfDay = startOfIstDay();

  const deliveredToday = await prisma.userOpportunityMatch.findMany({
    where: {
      userId,
      deliveredAt: { gte: startOfDay },
      action: { in: VISIBLE_ACTIONS },
    },
    include: { opportunity: true },
    orderBy: [{ score: 'desc' }, { id: 'asc' }],
    take: 10,
  });

  if (deliveredToday.length > 0) {
    // Same order as compareScored, so a repeat tap on the same IST day shows
    // the first tap's cards in the first tap's order.
    const ordered = [...deliveredToday].sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      const discovered = b.opportunity.discoveredAt.getTime() - a.opportunity.discoveredAt.getTime();
      if (discovered !== 0) {
        return discovered;
      }
      return a.opportunity.id.localeCompare(b.opportunity.id);
    });

    return {
      matches: ordered.map((row) => ({
        matchId: row.id,
        opportunity: row.opportunity,
        score: row.score,
        matchReasons: [...row.matchReasons],
      })),
      alreadyDeliveredToday: true,
    };
  }

  return getMatchesForUser(userId, {
    minScore: DIGEST_MIN_SCORE,
    limit: 5,
    maxAgeDays: DIGEST_MAX_AGE_DAYS,
  });
}

/** `/more`: up to 3 unseen matches at 40+, including active listings past 21 days. */
export async function getMoreMatches(userId: string): Promise<MatchList> {
  return getMatchesForUser(userId, {
    minScore: MORE_MIN_SCORE,
    limit: 3,
    maxAgeDays: null,
  });
}

/** Marks unseen matches delivered. Repeat calls change nothing. */
export async function markMatchesDelivered(matchIds: readonly string[]): Promise<number> {
  if (matchIds.length === 0) {
    return 0;
  }

  const result = await prisma.userOpportunityMatch.updateMany({
    where: { id: { in: [...matchIds] }, action: 'UNSEEN' },
    data: { action: 'DELIVERED', deliveredAt: new Date() },
  });

  return result.count;
}

export async function markMatchDelivered(matchId: string): Promise<boolean> {
  const count = await markMatchesDelivered([matchId]);
  return count > 0;
}

export const MatchingService: MatchingServiceApi = {
  getMatchesForUser,
  getTodayMatches,
  getMoreMatches,
  markMatchesDelivered,
  markMatchDelivered,
};
