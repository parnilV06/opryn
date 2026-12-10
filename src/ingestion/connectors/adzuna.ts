import type { OpportunityType } from '@prisma/client';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { fetchJson, type ConnectorFetchOptions, type ConnectorResult, type RawListing, type SourceConnector } from './types.js';

/**
 * Tier 2 — Adzuna official REST API (docs/SPECS.MD §1).
 * `https://api.adzuna.com/v1/api/jobs/in/search/1?...&category=it-jobs`
 *
 * The keys are optional: without them the connector logs a skip and returns no
 * listings, so local dev, tests and the other sources keep working.
 */

interface AdzunaResult {
  id?: string | number;
  title?: string;
  company?: { display_name?: string };
  location?: { display_name?: string };
  redirect_url?: string;
  created?: string;
  description?: string;
  contract_time?: string;
  contract_type?: string;
}

interface AdzunaResponse {
  results?: AdzunaResult[];
}

export interface AdzunaFetchOptions extends ConnectorFetchOptions {
  appId?: string;
  appKey?: string;
}

function toOpportunityType(result: AdzunaResult): OpportunityType | null {
  const contractTime = (result.contract_time ?? '').toLowerCase();
  const contractType = (result.contract_type ?? '').toLowerCase();
  const haystack = `${contractTime} ${contractType}`;

  if (haystack.includes('intern')) {
    return 'INTERNSHIP';
  }
  if (haystack.includes('part')) {
    return 'PART_TIME';
  }
  if (haystack.includes('contract')) {
    return 'CONTRACT';
  }
  if (haystack.includes('full')) {
    return 'FULL_TIME';
  }
  return null;
}

function toListing(result: AdzunaResult): RawListing | null {
  const id = result.id === undefined ? '' : String(result.id);
  const title = (result.title ?? '').trim();
  const companyName = (result.company?.display_name ?? '').trim();
  const applyUrl = (result.redirect_url ?? '').trim();

  if (id.length === 0 || title.length === 0 || companyName.length === 0 || applyUrl.length === 0) {
    return null;
  }

  const location = (result.location?.display_name ?? '').trim();
  const postedAt = result.created === undefined ? null : new Date(result.created);

  return {
    sourceJobId: id,
    applyUrl,
    title,
    companyName,
    locations: location.length === 0 ? [] : [location],
    workModeHint: /remote|anywhere/i.test(location) ? 'REMOTE' : null,
    opportunityTypeHint: toOpportunityType(result),
    department: null,
    compensationText: null,
    description: (result.description ?? '').trim(),
    postedAt: postedAt !== null && Number.isNaN(postedAt.getTime()) ? null : postedAt,
  };
}

export async function fetchAdzunaBoard(
  boardIdentifier: string,
  options: AdzunaFetchOptions = {},
): Promise<ConnectorResult> {
  const board = boardIdentifier.trim().length > 0 ? boardIdentifier.trim() : 'in';
  const appId = (options.appId ?? env.ADZUNA_APP_ID ?? '').trim();
  const appKey = (options.appKey ?? env.ADZUNA_APP_KEY ?? '').trim();

  if (appId.length === 0 || appKey.length === 0) {
    logger.info(
      { source: 'ADZUNA', boardIdentifier: board },
      'Adzuna keys are not set; skipping this source',
    );
    return {
      source: 'ADZUNA',
      boardIdentifier: board,
      listings: [],
      liveSourceJobIds: [],
      skipped: true,
      reason: 'ADZUNA_KEYS_MISSING',
    };
  }

  const url = new URL(`https://api.adzuna.com/v1/api/jobs/${encodeURIComponent(board)}/search/1`);
  url.searchParams.set('app_id', appId);
  url.searchParams.set('app_key', appKey);
  url.searchParams.set('category', 'it-jobs');
  url.searchParams.set('results_per_page', '50');
  url.searchParams.set('content-type', 'application/json');

  const payload = await fetchJson<AdzunaResponse>(url.toString(), options);

  const listings: RawListing[] = [];
  const liveSourceJobIds: string[] = [];

  for (const result of payload.results ?? []) {
    const listing = toListing(result);
    if (listing === null) {
      continue;
    }
    listings.push(listing);
    liveSourceJobIds.push(listing.sourceJobId);
  }

  return {
    source: 'ADZUNA',
    boardIdentifier: board,
    listings,
    liveSourceJobIds,
    skipped: false,
  };
}

export const adzunaConnector: SourceConnector = {
  source: 'ADZUNA',
  tier: 'AGGREGATOR',
  label: 'Adzuna',
  pollCron: '0 */4 * * *',
  fetchBoard: fetchAdzunaBoard,
};
