import type { OpportunityType, WorkMode } from '@prisma/client';
import { fetchJson, type ConnectorFetchOptions, type ConnectorResult, type RawListing, type SourceConnector } from './types.js';
import { htmlToText } from './html.js';

/**
 * Tier 2 — Arbeitnow public job board feed (docs/SPECS.MD §1).
 * `https://www.arbeitnow.com/api/job-board-api`
 *
 * The feed is mostly German roles, so the normalizer's India gate removes the
 * rest. Only remote roles and listings that name India pass.
 */

interface ArbeitnowJob {
  slug?: string;
  title?: string;
  company_name?: string;
  description?: string;
  remote?: boolean;
  url?: string;
  tags?: string[];
  location?: string;
  created_at?: number;
  job_types?: string[];
}

interface ArbeitnowResponse {
  data?: ArbeitnowJob[];
}

function toOpportunityType(jobTypes: readonly string[] | undefined): OpportunityType | null {
  const values = (jobTypes ?? []).map((value) => value.toLowerCase());
  if (values.some((value) => value.includes('intern'))) {
    return 'INTERNSHIP';
  }
  if (values.some((value) => value.includes('part'))) {
    return 'PART_TIME';
  }
  if (values.some((value) => value.includes('contract') || value.includes('freelance'))) {
    return 'CONTRACT';
  }
  if (values.some((value) => value.includes('full'))) {
    return 'FULL_TIME';
  }
  return null;
}

function toListing(job: ArbeitnowJob): RawListing | null {
  const id = (job.slug ?? '').trim();
  const title = (job.title ?? '').trim();
  const companyName = (job.company_name ?? '').trim();
  const applyUrl = (job.url ?? '').trim();

  if (id.length === 0 || title.length === 0 || companyName.length === 0 || applyUrl.length === 0) {
    return null;
  }

  const workModeHint: WorkMode | null = job.remote === true ? 'REMOTE' : null;

  const postedAt =
    typeof job.created_at === 'number' && Number.isFinite(job.created_at)
      ? // Arbeitnow sends Unix seconds.
        new Date(job.created_at * 1000)
      : null;

  return {
    sourceJobId: id,
    applyUrl,
    title,
    companyName,
    locations: [(job.location ?? '').trim()].filter((location) => location.length > 0),
    workModeHint,
    opportunityTypeHint: toOpportunityType(job.job_types),
    department: null,
    compensationText: null,
    description: htmlToText(job.description),
    postedAt,
  };
}

export async function fetchArbeitnowBoard(
  boardIdentifier: string,
  options: ConnectorFetchOptions = {},
): Promise<ConnectorResult> {
  const board = boardIdentifier.trim().length > 0 ? boardIdentifier.trim() : 'global';
  const payload = await fetchJson<ArbeitnowResponse>(
    'https://www.arbeitnow.com/api/job-board-api',
    options,
  );

  const listings: RawListing[] = [];
  const liveSourceJobIds: string[] = [];

  for (const job of payload.data ?? []) {
    const listing = toListing(job);
    if (listing === null) {
      continue;
    }
    listings.push(listing);
    liveSourceJobIds.push(listing.sourceJobId);
  }

  return {
    source: 'ARBEITNOW',
    boardIdentifier: board,
    listings,
    liveSourceJobIds,
    skipped: false,
  };
}

export const arbeitnowConnector: SourceConnector = {
  source: 'ARBEITNOW',
  tier: 'AGGREGATOR',
  label: 'Arbeitnow',
  pollCron: '0 */4 * * *',
  fetchBoard: fetchArbeitnowBoard,
};
