import type { Job } from 'bullmq';
import { companySlugForBoard, reconcileSourceJobs, upsertOpportunities } from '../../domain/opportunities/opportunityService.js';
import { rehydrateListing, SOURCE_TIERS } from '../../ingestion/connectors/types.js';
import {
  normalizeListing,
  type CanonicalOpportunity,
  type NormalizeRejection,
} from '../../ingestion/normalizer.js';
import { logger } from '../../utils/logger.js';
import type { NormalizeBatchJobData } from '../queues.js';

/**
 * Chunk 3.1 / 3.2 / 3.5 — normalize a fetched batch, deduplicate it, upsert it,
 * and reconcile the board's removed jobs.
 */

export interface NormalizeBatchResult {
  source: string;
  boardIdentifier: string;
  fetched: number;
  normalized: number;
  rejected: Record<NormalizeRejection, number>;
  created: number;
  updated: number;
  merged: number;
  promoted: number;
  deactivated: number;
  reconciliationSkipped: boolean;
}

export async function processNormalizeBatch(
  job: Job<NormalizeBatchJobData>,
): Promise<NormalizeBatchResult> {
  const { source, boardIdentifier, companyName, listings, liveSourceJobIds } = job.data;
  const now = new Date();

  const normalized: CanonicalOpportunity[] = [];
  const rejected = {
    MISSING_FIELDS: 0,
    INVALID_URL: 0,
    LOCATION_NOT_ELIGIBLE: 0,
    DOMAIN_NOT_ELIGIBLE: 0,
    TOO_OLD: 0,
    SCHEMA_INVALID: 0,
  } satisfies Record<NormalizeRejection, number>;

  for (const serialized of listings) {
    const result = normalizeListing(rehydrateListing(serialized), source, { now });
    if (result.ok) {
      normalized.push(result.opportunity);
    } else {
      rejected[result.reason] += 1;
    }
  }

  const summary = await upsertOpportunities(normalized, { now });

  // Only a successful ATS poll can retire jobs, and only when it returned data.
  const isAts = SOURCE_TIERS[source] === 'ATS';
  const reconciliation =
    isAts && liveSourceJobIds.length > 0
      ? await reconcileSourceJobs({
          source,
          companySlug: companySlugForBoard(companyName ?? boardIdentifier, boardIdentifier),
          liveSourceJobIds,
        })
      : { deactivated: 0, skipped: true };

  const result: NormalizeBatchResult = {
    source,
    boardIdentifier,
    fetched: listings.length,
    normalized: normalized.length,
    rejected,
    created: summary.created,
    updated: summary.updated,
    merged: summary.merged,
    promoted: summary.promoted,
    deactivated: reconciliation.deactivated,
    reconciliationSkipped: reconciliation.skipped,
  };

  logger.info(result, 'Ingestion batch normalized');

  return result;
}
