import { prisma } from '../db/client.js';
import { logger } from '../utils/logger.js';
import { INGESTION_SOURCES, SOURCE_TIERS, type IngestionSource } from './connectors/types.js';

/**
 * HTTP availability checks for aggregator listings (docs/SPECS.MD §4.C.2).
 *
 * A TSV or endpoint can rot quietly: the row still looks active, but the job
 * page is gone. We send `HEAD` (then `GET` when the host refuses HEAD) and only
 * deactivate on clear evidence. Anything uncertain stays active and is retried.
 */

export const LINK_CHECK_TIMEOUT_MS = 10_000;
export const LINK_RECHECK_AFTER_MS = 24 * 60 * 60 * 1000;

/** Aggregators have no board API, so their links need an HTTP check. */
export const AGGREGATOR_SOURCES: readonly IngestionSource[] = INGESTION_SOURCES.filter(
  (source) => SOURCE_TIERS[source] === 'AGGREGATOR',
);

const GENERIC_PATHS = new Set([
  '/careers',
  '/career',
  '/jobs',
  '/job',
  '/openings',
  '/home',
  '/en/careers',
  '/about/careers',
]);

/** True for a site root or a generic careers landing page. */
export function isGenericLandingUrl(rawUrl: string): boolean {
  if (!URL.canParse(rawUrl)) {
    return false;
  }
  const path = new URL(rawUrl).pathname.replace(/\/+$/, '').toLowerCase();
  return path === '' || GENERIC_PATHS.has(path);
}

export type LinkVerdict = 'ACTIVE' | 'INACTIVE' | 'UNKNOWN';

export interface LinkCheckResult {
  verdict: LinkVerdict;
  reason: string;
  httpStatus: number | null;
  finalUrl: string | null;
}

export interface LinkCheckOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

async function cancelBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // The body is already empty; nothing to release.
  }
}

function normaliseUrl(value: string): string {
  try {
    const url = new URL(value);
    url.hash = '';
    return url.toString();
  } catch {
    return value;
  }
}

export async function checkListingUrl(
  url: string,
  options: LinkCheckOptions = {},
): Promise<LinkCheckResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? LINK_CHECK_TIMEOUT_MS;

  try {
    let response = await fetchImpl(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });

    // Some hosts reject HEAD with 403/405/501 but serve GET fine.
    if (response.status === 405 || response.status === 403 || response.status === 501) {
      await cancelBody(response);
      response = await fetchImpl(url, {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      });
    }

    const status = response.status;
    const finalUrl = typeof response.url === 'string' && response.url.length > 0 ? response.url : null;
    await cancelBody(response);

    if (status === 404 || status === 410) {
      return { verdict: 'INACTIVE', reason: 'DEAD_LINK', httpStatus: status, finalUrl };
    }

    if (!response.ok) {
      // 429, 5xx and unfollowed redirects are not proof that the job is closed.
      return { verdict: 'UNKNOWN', reason: `HTTP_${status}`, httpStatus: status, finalUrl };
    }

    if (
      finalUrl !== null &&
      normaliseUrl(finalUrl) !== normaliseUrl(url) &&
      isGenericLandingUrl(finalUrl) &&
      !isGenericLandingUrl(url)
    ) {
      return { verdict: 'INACTIVE', reason: 'GENERIC_REDIRECT', httpStatus: status, finalUrl };
    }

    return { verdict: 'ACTIVE', reason: 'OK', httpStatus: status, finalUrl };
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : err, url },
      'Link check failed; keeping the listing active',
    );
    return { verdict: 'UNKNOWN', reason: 'REQUEST_FAILED', httpStatus: null, finalUrl: null };
  }
}

export interface LinkCheckBatchOptions {
  now?: Date;
  limit?: number;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface LinkCheckBatchResult {
  checked: number;
  deactivated: number;
  refreshed: number;
  unknown: number;
}

/**
 * Checks active aggregator listings that were last verified more than 24 hours
 * ago and deactivates the dead ones. One bad host never stops the batch.
 */
export async function runLinkCheckBatch(
  options: LinkCheckBatchOptions = {},
): Promise<LinkCheckBatchResult> {
  const now = options.now ?? new Date();
  const limit = options.limit ?? 50;
  const cutoff = new Date(now.getTime() - LINK_RECHECK_AFTER_MS);

  const listings = await prisma.opportunity.findMany({
    where: {
      isActive: true,
      source: { in: [...AGGREGATOR_SOURCES] },
      lastVerifiedAt: { lt: cutoff },
    },
    select: { id: true, applyUrl: true },
    orderBy: { lastVerifiedAt: 'asc' },
    take: limit,
  });

  const result: LinkCheckBatchResult = { checked: 0, deactivated: 0, refreshed: 0, unknown: 0 };

  for (const listing of listings) {
    const check = await checkListingUrl(listing.applyUrl, {
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs,
    });
    result.checked += 1;

    if (check.verdict === 'INACTIVE') {
      await prisma.opportunity.update({ where: { id: listing.id }, data: { isActive: false } });
      result.deactivated += 1;
    } else if (check.verdict === 'ACTIVE') {
      await prisma.opportunity.update({ where: { id: listing.id }, data: { lastVerifiedAt: now } });
      result.refreshed += 1;
    } else {
      result.unknown += 1;
    }
  }

  return result;
}
