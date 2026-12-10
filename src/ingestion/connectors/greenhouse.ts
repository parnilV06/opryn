import { DEFAULT_TIMEOUT_MS, fetchJson, type ConnectorFetchOptions, type ConnectorResult, type RawListing, type SourceConnector } from './types.js';
import { htmlToText } from './html.js';

/**
 * Tier 1 — Greenhouse board API (docs/SPECS.MD §1).
 * `https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true`
 */

interface GreenhouseJob {
  id?: number | string;
  title?: string;
  absolute_url?: string;
  updated_at?: string;
  first_published?: string;
  location?: { name?: string };
  content?: string;
  departments?: { name?: string }[];
}

interface GreenhouseResponse {
  jobs?: GreenhouseJob[];
}

function parseDate(value: string | undefined): Date | null {
  if (value === undefined) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toListing(job: GreenhouseJob, companyName: string): RawListing | null {
  const id = job.id === undefined ? '' : String(job.id);
  const title = (job.title ?? '').trim();
  const applyUrl = (job.absolute_url ?? '').trim();

  if (id.length === 0 || title.length === 0 || applyUrl.length === 0) {
    return null;
  }

  const locationName = (job.location?.name ?? '').trim();

  return {
    sourceJobId: id,
    applyUrl,
    title,
    companyName,
    locations: locationName.length === 0 ? [] : [locationName],
    workModeHint: /remote|anywhere/i.test(locationName) ? 'REMOTE' : null,
    opportunityTypeHint: null,
    department: (job.departments?.[0]?.name ?? null) || null,
    compensationText: null,
    description: htmlToText(job.content),
    // `updated_at` is an edit date, not a posting date, so it never becomes postedAt.
    postedAt: parseDate(job.first_published),
  };
}

export async function fetchGreenhouseBoard(
  boardIdentifier: string,
  options: ConnectorFetchOptions = {},
): Promise<ConnectorResult> {
  const token = boardIdentifier.trim();
  const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`;
  const payload = await fetchJson<GreenhouseResponse>(url, {
    ...options,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });

  const companyName = (options.companyName ?? token).trim();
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
    source: 'GREENHOUSE',
    boardIdentifier: token,
    listings,
    liveSourceJobIds,
    skipped: false,
  };
}

export const greenhouseConnector: SourceConnector = {
  source: 'GREENHOUSE',
  tier: 'ATS',
  label: 'Greenhouse',
  pollCron: '0 */2 * * *',
  fetchBoard: fetchGreenhouseBoard,
};
