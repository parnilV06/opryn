import type { OpportunityType, WorkMode } from '@prisma/client';
import { fetchJson, type ConnectorFetchOptions, type ConnectorResult, type RawListing, type SourceConnector } from './types.js';
import { htmlToText } from './html.js';

/**
 * Tier 1 — Lever postings API (docs/SPECS.MD §1).
 * `https://api.lever.co/v0/postings/{company}?mode=json`
 */

interface LeverPosting {
  id?: string;
  text?: string;
  hostedUrl?: string;
  createdAt?: number;
  descriptionPlain?: string;
  description?: string;
  workplaceType?: string;
  categories?: {
    location?: string;
    allLocations?: string[];
    team?: string;
    commitment?: string;
  };
}

function toOpportunityType(commitment: string | undefined): OpportunityType | null {
  const value = (commitment ?? '').toLowerCase();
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

function toWorkMode(posting: LeverPosting, locations: readonly string[]): WorkMode | null {
  const workplace = (posting.workplaceType ?? '').toLowerCase();
  if (workplace === 'remote') {
    return 'REMOTE';
  }
  if (workplace === 'hybrid') {
    return 'HYBRID';
  }
  if (workplace === 'on-site' || workplace === 'onsite') {
    return 'ONSITE';
  }
  if (locations.some((location) => /remote|anywhere/i.test(location))) {
    return 'REMOTE';
  }
  return null;
}

function toListing(posting: LeverPosting, companyName: string): RawListing | null {
  const id = (posting.id ?? '').trim();
  const title = (posting.text ?? '').trim();
  const applyUrl = (posting.hostedUrl ?? '').trim();

  if (id.length === 0 || title.length === 0 || applyUrl.length === 0) {
    return null;
  }

  const rawLocations = posting.categories?.allLocations ?? [];
  const locations = rawLocations.length > 0
    ? rawLocations
    : [posting.categories?.location ?? ''].filter((value) => value.trim().length > 0);

  const postedAt =
    typeof posting.createdAt === 'number' && Number.isFinite(posting.createdAt)
      ? new Date(posting.createdAt)
      : null;

  const description =
    (posting.descriptionPlain ?? '').trim().length > 0
      ? (posting.descriptionPlain ?? '').trim()
      : htmlToText(posting.description);

  return {
    sourceJobId: id,
    applyUrl,
    title,
    companyName,
    locations,
    workModeHint: toWorkMode(posting, locations),
    opportunityTypeHint: toOpportunityType(posting.categories?.commitment),
    department: (posting.categories?.team ?? null) || null,
    compensationText: null,
    description,
    postedAt,
  };
}

export async function fetchLeverBoard(
  boardIdentifier: string,
  options: ConnectorFetchOptions = {},
): Promise<ConnectorResult> {
  const company = boardIdentifier.trim();
  const url = `https://api.lever.co/v0/postings/${encodeURIComponent(company)}?mode=json`;
  const payload = await fetchJson<LeverPosting[]>(url, options);

  const companyName = (options.companyName ?? company).trim();
  const postings = Array.isArray(payload) ? payload : [];
  const listings: RawListing[] = [];
  const liveSourceJobIds: string[] = [];

  for (const posting of postings) {
    const listing = toListing(posting, companyName);
    if (listing === null) {
      continue;
    }
    listings.push(listing);
    liveSourceJobIds.push(listing.sourceJobId);
  }

  return {
    source: 'LEVER',
    boardIdentifier: company,
    listings,
    liveSourceJobIds,
    skipped: false,
  };
}

export const leverConnector: SourceConnector = {
  source: 'LEVER',
  tier: 'ATS',
  label: 'Lever',
  pollCron: '0 */2 * * *',
  fetchBoard: fetchLeverBoard,
};
