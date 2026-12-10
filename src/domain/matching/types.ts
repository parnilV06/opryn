import type { Opportunity, OpportunityType, User, WorkMode } from '@prisma/client';

/**
 * Deterministic matching contracts (docs/SPECS.MD §5).
 *
 * Everything here is data only. The scorers are pure functions, so the same
 * opportunity and preferences always give the same score.
 */

/** Preference fields the matcher needs, copied off the `User` row. */
export interface MatchPreferences {
  experienceLevel: User['experienceLevel'];
  opportunityTypes: OpportunityType[];
  preferredRoles: string[];
  skills: string[];
  workModes: WorkMode[];
  preferredCities: string[];
}

export interface ScoreBreakdown {
  role: number;
  skills: number;
  freshness: number;
  location: number;
  /** Points removed for very old listings (docs/SPECS.MD §4.B). */
  decay: number;
  total: number;
}

export interface ScoredOpportunity {
  opportunity: Opportunity;
  score: number;
  breakdown: ScoreBreakdown;
  matchReasons: string[];
  ageHours: number;
  /** Canonical skills shared by the user and the listing. */
  matchedSkills: string[];
}

export interface MatchOptions {
  /** Injected clock; defaults to `new Date()`. */
  now?: Date;
  minScore?: number;
  limit?: number;
  /**
   * Digest age cutoff in days. `null` disables it, which `/more` uses
   * (SPECS §5: active listings older than 21 days stay eligible for `/more`).
   */
  maxAgeDays?: number | null;
}

/** One match as Phase 5 will render it. */
export interface Match {
  matchId: string | null;
  opportunity: Opportunity;
  score: number;
  matchReasons: string[];
  breakdown?: ScoreBreakdown;
}

export interface MatchList {
  matches: Match[];
  /** `/today`: the user already received matches today (IST). */
  alreadyDeliveredToday: boolean;
}

export interface MatchingServiceApi {
  getMatchesForUser(userId: string, options?: MatchOptions): Promise<MatchList>;
  getTodayMatches(userId: string): Promise<MatchList>;
  getMoreMatches(userId: string): Promise<MatchList>;
  markMatchesDelivered(matchIds: readonly string[]): Promise<number>;
  markMatchDelivered(matchId: string): Promise<boolean>;
}
