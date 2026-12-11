import type { Opportunity, Prisma } from '@prisma/client';
import { prisma } from '../../db/client.js';
import type { CanonicalOpportunity } from '../../ingestion/normalizer.js';
import { toCompanySlug } from '../../ingestion/normalizer.js';
import { sourcePriority } from '../../ingestion/connectors/types.js';

/** Opportunity catalog writes (docs/SPECS.MD §4.A).
 * Two-stage deduplication:
 *   1. exact `(source, sourceJobId)` match  -> refresh the same row
 *   2. `dedupeHash` cross-source match      -> keep the higher-priority source
 * `discoveredAt` is set once and never rewritten. `postedAt` only ever comes
 * from the source, so it is never filled from `discoveredAt`.
 */

export type UpsertOutcome = 'created' | 'updated' | 'merged' | 'promoted';

export interface UpsertResult {
  id: string;
  outcome: UpsertOutcome;
}

export interface UpsertSummary {
  created: number;
  updated: number;
  merged: number;
  promoted: number;
  ids: string[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Rows that have not been re-verified within 30 days go inactive. */
export const HARD_TTL_DAYS = 30;

function metadataFrom(
  opportunity: CanonicalOpportunity,
  existing?: Opportunity,
): Omit<Prisma.OpportunityUncheckedCreateInput, 'source' | 'sourceJobId' | 'dedupeHash'> {
  return {
    applyUrl: opportunity.applyUrl,
    title: opportunity.title,
    companyName: opportunity.companyName,
    companySlug: opportunity.companySlug,
    opportunityType: opportunity.opportunityType,
    roleCategory: opportunity.roleCategory,
    experienceLevel: opportunity.experienceLevel,
    workMode: opportunity.workMode,
    locations: [...opportunity.locations],
    isIndiaEligible: opportunity.isIndiaEligible,
    skills: [...opportunity.skills],
    minYearsExp: opportunity.minYearsExp,
    maxYearsExp: opportunity.maxYearsExp ?? existing?.maxYearsExp ?? null,
    // A missing value never erases a value the source gave earlier.
    compensationText: opportunity.compensationText ?? existing?.compensationText ?? null,
    postedAt: opportunity.postedAt ?? existing?.postedAt ?? null,
    expiresAt: opportunity.expiresAt ?? existing?.expiresAt ?? null,
    lastVerifiedAt: opportunity.lastVerifiedAt,
  };
}

export async function upsertOpportunity(
  opportunity: CanonicalOpportunity,
  options: { now?: Date } = {},
): Promise<UpsertResult> {
  const now = options.now ?? new Date();

  // Stage 1 — the same job from the same source.
  const exact = await prisma.opportunity.findUnique({
    where: {
      source_sourceJobId: {
        source: opportunity.source,
        sourceJobId: opportunity.sourceJobId,
      },
    },
  });

  if (exact !== null) {
    await prisma.opportunity.update({
      where: { id: exact.id },
      data: { ...metadataFrom(opportunity, exact), lastVerifiedAt: now, isActive: true },
    });
    return { id: exact.id, outcome: 'updated' };
  }

  // Stage 2 — the same role found through another source.
  const fingerprint = await prisma.opportunity.findUnique({
    where: { dedupeHash: opportunity.dedupeHash },
  });

  if (fingerprint !== null) {
    if (sourcePriority(opportunity.source) > sourcePriority(fingerprint.source)) {
      // ATS listing wins: the row keeps its identity and discovery date.
      await prisma.opportunity.update({
        where: { id: fingerprint.id },
        data: {
          ...metadataFrom(opportunity, fingerprint),
          source: opportunity.source,
          sourceJobId: opportunity.sourceJobId,
          lastVerifiedAt: now,
          isActive: true,
        },
      });
      return { id: fingerprint.id, outcome: 'promoted' };
    }

    await prisma.opportunity.update({
      where: { id: fingerprint.id },
      data: { lastVerifiedAt: now },
    });
    return { id: fingerprint.id, outcome: 'merged' };
  }

  const created = await prisma.opportunity.create({
    data: {
      ...metadataFrom(opportunity),
      source: opportunity.source,
      sourceJobId: opportunity.sourceJobId,
      dedupeHash: opportunity.dedupeHash,
      discoveredAt: opportunity.discoveredAt,
      lastVerifiedAt: now,
      isActive: true,
    },
  });

  return { id: created.id, outcome: 'created' };
}

/** Upserts a batch and returns per-outcome counts. */
export async function upsertOpportunities(
  opportunities: readonly CanonicalOpportunity[],
  options: { now?: Date } = {},
): Promise<UpsertSummary> {
  const summary: UpsertSummary = { created: 0, updated: 0, merged: 0, promoted: 0, ids: [] };

  for (const opportunity of opportunities) {
    const result = await upsertOpportunity(opportunity, options);
    summary[result.outcome] += 1;
    summary.ids.push(result.id);
  }

  return summary;
}

export interface ReconcileInput {
  source: string;
  companySlug: string;
  liveSourceJobIds: readonly string[];
}

export interface ReconcileResult {
  deactivated: number;
  skipped: boolean;
}

/** Marks jobs that disappeared from a successful ATS poll as inactive.
 * An empty live set is treated as a failed poll, never as "every job closed".
 */
export async function reconcileSourceJobs(input: ReconcileInput): Promise<ReconcileResult> {
  if (input.liveSourceJobIds.length === 0) {
    return { deactivated: 0, skipped: true };
  }

  const result = await prisma.opportunity.updateMany({
    where: {
      source: input.source,
      companySlug: input.companySlug,
      isActive: true,
      sourceJobId: { notIn: [...input.liveSourceJobIds] },
    },
    data: { isActive: false },
  });

  return { deactivated: result.count, skipped: false };
}

/** Hard TTL: active rows not re-verified in the last 30 days go inactive. */
export async function expireStaleOpportunities(
  now: Date = new Date(),
  ttlDays: number = HARD_TTL_DAYS,
): Promise<{ deactivated: number }> {
  const cutoff = new Date(now.getTime() - ttlDays * DAY_MS);

  const result = await prisma.opportunity.updateMany({
    where: { isActive: true, lastVerifiedAt: { lt: cutoff } },
    data: { isActive: false },
  });

  return { deactivated: result.count };
}

/** Company slug used to scope ATS reconciliation for a board. */
export function companySlugForBoard(companyName: string, boardIdentifier: string): string {
  return toCompanySlug(companyName.trim().length > 0 ? companyName : boardIdentifier);
}

/**
 * Match action persistence, scoped strictly to `(userId, opportunityId)`.
 * Ownership guard: a row can only be mutated through its own user id, so one
 * user can never change another user's match.
 */

/** Match row with its opportunity relation, as Prisma returns it. */
export type MatchWithOpportunity = Prisma.UserOpportunityMatchGetPayload<{
  include: { opportunity: true };
}>;

/** One page of a match list. */
export interface MatchPage {
  items: MatchWithOpportunity[];
  total: number;
  page: number;
  totalPages: number;
}

async function setMatchAction(
  userId: string,
  opportunityId: string,
  action: 'DELIVERED' | 'SAVED' | 'APPLIED' | 'DISMISSED',
): Promise<void> {
  await prisma.userOpportunityMatch.update({
    where: { userId_opportunityId: { userId, opportunityId } },
    data: { action, actionUpdatedAt: new Date() },
  });
}

/** Sets action = SAVED and records `actionUpdatedAt`. */
export function saveMatch(userId: string, opportunityId: string): Promise<void> {
  return setMatchAction(userId, opportunityId, 'SAVED');
}

/** Reverts a saved match back to DELIVERED. */
export function unsaveMatch(userId: string, opportunityId: string): Promise<void> {
  return setMatchAction(userId, opportunityId, 'DELIVERED');
}

/** Sets action = APPLIED and records `actionUpdatedAt`. */
export function markMatchApplied(userId: string, opportunityId: string): Promise<void> {
  return setMatchAction(userId, opportunityId, 'APPLIED');
}

/** Sets action = DISMISSED and records `actionUpdatedAt`. */
export function dismissMatch(userId: string, opportunityId: string): Promise<void> {
  return setMatchAction(userId, opportunityId, 'DISMISSED');
}

/** One match row for a user, with its opportunity, or null. */
export function findMatchByUserAndOpportunity(
  userId: string,
  opportunityId: string,
): Promise<MatchWithOpportunity | null> {
  return prisma.userOpportunityMatch.findUnique({
    where: { userId_opportunityId: { userId, opportunityId } },
    include: { opportunity: true },
  });
}

async function getMatchesByAction(
  userId: string,
  action: 'SAVED' | 'APPLIED',
  page: number,
  pageSize: number,
): Promise<MatchPage> {
  const safePage = Math.max(1, Math.trunc(page));
  const safeSize = Math.max(1, Math.trunc(pageSize));
  const where = { userId, action } as const;

  const [items, total] = await Promise.all([
    prisma.userOpportunityMatch.findMany({
      where,
      orderBy: [{ actionUpdatedAt: 'desc' }, { id: 'asc' }],
      include: { opportunity: true },
      skip: (safePage - 1) * safeSize,
      take: safeSize,
    }),
    prisma.userOpportunityMatch.count({ where }),
  ]);

  return {
    items,
    total,
    page: safePage,
    totalPages: Math.max(1, Math.ceil(total / safeSize)),
  };
}

/** Saved matches for `/saved`, newest action first, paginated. */
export function getSavedMatches(
  userId: string,
  page: number = 1,
  pageSize: number = 5,
): Promise<MatchPage> {
  return getMatchesByAction(userId, 'SAVED', page, pageSize);
}

/** Applied matches for `/applied`, newest action first, paginated. */
export function getAppliedMatches(
  userId: string,
  page: number = 1,
  pageSize: number = 5,
): Promise<MatchPage> {
  return getMatchesByAction(userId, 'APPLIED', page, pageSize);
}