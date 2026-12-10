import type { OpportunityType, WorkMode } from '@prisma/client';
import { fetchJson, type ConnectorFetchOptions, type ConnectorResult, type RawListing, type SourceConnector } from './types.js';
import { htmlToText } from './html.js';

/**
 * Tier 1 — Ashby public job board API (docs/SPECS.MD §1).
 * `https://api.ashbyhq.com/posting-api/job-board/{board_name}`
 */

interface AshbyJob {
  id?: string;
  title?: string;
  location?: string;
  secondaryLocations?: { location?: string }[];
  department?: string;
  team?: string;
  employmentType?: string;
  publishedDate?: string;
  isRemote?: boolean;
  workplaceType?: string;
  jobUrl?: string;
  applyUrl?: string;
  descriptionPlain?: string;
  descriptionHtml?: string;
  compensation?: { compensationTierSummary?: string };
}

interface AshbyResponse {
  jobs?: AshbyJob[];
}

function toOpportunityType(employmentType: string | undefined): OpportunityType | null {
  const value = (employmentType ?? '').toLowerCase();
  if (value.includes('intern')) {
    return 'INTERNSHIP';
  }
  if (value.includes('part')) {
    return 'PART_TIME';
  }
  if (value.includes('contract') || value.includes('temporary')) {
    return 'CONTRACT';
  }
  if (value.includes('full')) {
    return 'FULL_TIME';
  }
  return null;
}

function toWorkMode(job: AshbyJob, locations: readonly string[]): WorkMode | null {
  const workplace = (job.workplaceType ?? '').toLowerCase();
  if (workplace === 'remote') {
    return 'REMOTE';
  }
  if (workplace === 'hybrid') {
    return 'HYBRID';
  }
  if (workplace === 'onsite' || workplace === 'on-site') {
    return 'ONSITE';
  }
  if (job.isRemote === true || locations.some((location) => /remote|anywhere/i.test(location))) {
    return 'REMOTE';
  }
  return null;
}

function toListing(job: AshbyJob, companyName: string): RawListing | null {
  const id = (job.id ?? '').trim();
  const title = (job.title ?? '').trim();
  const applyUrl = (job.applyUrl ?? job.jobUrl ?? '').trim();

  if (id.length === 0 || title.length === 0 || applyUrl.length === 0) {
    return null;
  }

  const locations = [job.location ?? '', ...(job.secondaryLocations ?? []).map((entry) => entry.location ?? '')]
    .map((location) => location.trim())
    .filter((location) => location.length > 0);

  const parsedDate = job.publishedDate === undefined ? null : new Date(job.publishedDate);
  const postedAt = parsedDate !== null && Number.isNaN(parsedDate.getTime()) ? null : parsedDate;

  const description =
    (job.descriptionPlain ?? '').trim().length > 0
      ? (job.descriptionPlain ?? '').trim()
      : htmlToText(job.descriptionHtml);

  return {
    sourceJobId: id,
    applyUrl,
    title,
    companyName,
    locations,
    workModeHint: toWorkMode(job, locations),
    opportunityTypeHint: toOpportunityType(job.employmentType),
    department: (job.department ?? job.team ?? null) || null,
    compensationText: (job.compensation?.compensationTierSummary ?? null) || null,
    description,
    postedAt,
  };
}

export async function fetchAshbyBoard(
  boardIdentifier: string,
  options: ConnectorFetchOptions = {},
): Promise<ConnectorResult> {
  const board = boardIdentifier.trim();
  const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board)}?includeCompensation=true`;
  const payload = await fetchJson<AshbyResponse>(url, options);

  const companyName = (options.companyName ?? board).trim();
  const listings: RawListing[] = [];
  const liveSourceJobIds: string[] = [];

  for (const job of payload.jobs ?? []) {
    const listing = toListing(job, companyName);
    if (listing === null) {
      continue;
    }
    listings.push(listing);
    liveSourceJobIds.push(listing.sourceJobId);
  }

  return {
    source: 'ASHBY',
    boardIdentifier: board,
    listings,
    liveSourceJobIds,
    skipped: false,
  };
}

export const ashbyConnector: SourceConnector = {
  source: 'ASHBY',
  tier: 'ATS',
  label: 'Ashby',
  pollCron: '0 */2 * * *',
  fetchBoard: fetchAshbyBoard,
};
