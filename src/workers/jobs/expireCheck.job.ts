import type { Job } from 'bullmq';
import { expireStaleOpportunities } from '../../domain/opportunities/opportunityService.js';
import { runLinkCheckBatch } from '../../ingestion/linkChecker.js';
import { logger } from '../../utils/logger.js';
import type { ExpiryJobData } from '../queues.js';

/**
 * Chunk 3.5 — `catalog.expiry`.
 *
 * Runs the HTTP link check for aggregator listings and the 30-day hard TTL.
 */

export interface ExpireCheckResult {
  checked: number;
  deactivated: number;
  refreshed: number;
  unknown: number;
  ttlDeactivated: number;
}

export async function processExpireCheck(_job: Job<ExpiryJobData>): Promise<ExpireCheckResult> {
  const links = await runLinkCheckBatch();
  const ttl = await expireStaleOpportunities();

  const result: ExpireCheckResult = {
    checked: links.checked,
    deactivated: links.deactivated,
    refreshed: links.refreshed,
    unknown: links.unknown,
    ttlDeactivated: ttl.deactivated,
  };

  logger.info(result, 'Catalog expiry finished');

  return result;
}
