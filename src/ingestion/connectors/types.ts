import type { OpportunityType, WorkMode } from '@prisma/client';

/**
 * Connector contracts (docs/SPECS.MD §1, docs/TRD.MD §4).
 *
 * A connector only fetches and lightly parses one source. Field inference and
 * the pre-storage filter gates stay in `src/ingestion/normalizer.ts`, so every
 * source goes through the same rules.
 */

export const INGESTION_SOURCES = ['GREENHOUSE', 'LEVER', 'ASHBY', 'ARBEITNOW', 'ADZUNA'] as const;

export type IngestionSource = (typeof INGESTION_SOURCES)[number];

export type SourceTier = 'ATS' | 'AGGREGATOR';

/** Tier 1 ATS APIs are polled every 2 hours; Tier 2 aggregators every 4 hours. */
export const SOURCE_TIERS: Readonly<Record<IngestionSource, SourceTier>> = {
  GREENHOUSE: 'ATS',
  LEVER: 'ATS',
  ASHBY: 'ATS',
  ARBEITNOW: 'AGGREGATOR',
  ADZUNA: 'AGGREGATOR',
};

export function isIngestionSource(value: string): value is IngestionSource {
  return (INGESTION_SOURCES as readonly string[]).includes(value);
}

/** ATS beats aggregator when two sources share a `dedupeHash` (SPECS §4.A). */
export function sourcePriority(source: string): number {
  if (!isIngestionSource(source)) {
    return 0;
  }
  return SOURCE_TIERS[source] === 'ATS' ? 2 : 1;
}

/** One listing as the source published it, before normalization. */
export interface RawListing {
  sourceJobId: string;
  applyUrl: string;
  title: string;
  companyName: string;
  locations: string[];
  workModeHint: WorkMode | null;
  opportunityTypeHint: OpportunityType | null;
  department: string | null;
  compensationText: string | null;
  /** Plain text, HTML already removed. */
  description: string | null;
  /** The source's own posting date, or `null` when it does not publish one. */
  postedAt: Date | null;
}

export interface ConnectorFetchOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Display name for ATS boards, which do not include it in the payload. */
  companyName?: string;
}

export interface ConnectorResult {
  source: IngestionSource;
  boardIdentifier: string;
  listings: RawListing[];
  /** Active job ids in this response; used to reconcile removed jobs. */
  liveSourceJobIds: string[];
  /** True when the source was skipped on purpose (for example missing keys). */
  skipped: boolean;
  reason?: string;
}

export interface SourceConnector {
  readonly source: IngestionSource;
  readonly tier: SourceTier;
  readonly label: string;
  readonly pollCron: string;
  fetchBoard(boardIdentifier: string, options?: ConnectorFetchOptions): Promise<ConnectorResult>;
}

export const DEFAULT_TIMEOUT_MS = 10_000;

/** A raw listing as it travels through a BullMQ job (JSON has no `Date`). */
export interface SerializedRawListing extends Omit<RawListing, 'postedAt'> {
  postedAt: string | null;
}

export function serializeListing(listing: RawListing): SerializedRawListing {
  return {
    ...listing,
    postedAt: listing.postedAt === null ? null : listing.postedAt.toISOString(),
  };
}

export function rehydrateListing(listing: SerializedRawListing): RawListing {
  return {
    ...listing,
    postedAt: listing.postedAt === null ? null : new Date(listing.postedAt),
  };
}

/**
 * Fetches JSON with a hard timeout. An abort (offline, slow host) throws so the
 * caller can count the failure for that board only.
 */
export async function fetchJson<T>(url: string, options: ConnectorFetchOptions = {}): Promise<T> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const response = await fetchImpl(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      accept: 'application/json',
      'user-agent': 'OprynBot/0.1 (+https://bot.opryn.in)',
    },
  });

  if (!response.ok) {
    throw new Error(`Request failed with HTTP ${response.status}: ${url}`);
  }

  return (await response.json()) as T;
}
