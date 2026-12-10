import { Queue, type AdvancedOptions, type JobsOptions } from 'bullmq';
import { Redis } from 'ioredis';
import { env } from '../config/env.js';
import type { IngestionSource, SerializedRawListing, SourceTier } from '../ingestion/connectors/types.js';

/**
 * Phase 3 queues only (docs/TRD.MD §5). Digest and Telegram queues arrive in
 * Phase 6, so they are not defined here.
 */

export const QUEUE_NAMES = {
  ingestPoll: 'ingestion.poll',
  ingestNormalize: 'ingestion.normalize',
  catalogExpiry: 'catalog.expiry',
} as const;

export const POLL_CRON_ATS = '0 */2 * * *';
export const POLL_CRON_AGGREGATOR = '0 */4 * * *';
export const EXPIRY_CRON = '0 */6 * * *';

/** Retry delays from docs/TRD.MD §6: 5s, 25s, 125s. */
export const RETRY_DELAYS_MS = [5_000, 25_000, 125_000] as const;

const connections: Redis[] = [];

/** One dedicated connection per queue or worker, closed on shutdown. */
export function createQueueConnection(): Redis {
  const connection = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
  });
  connections.push(connection);
  return connection;
}

/** Custom strategy because BullMQ exponential doubles (5s, 10s, 20s). */
export function backoffStrategy(attemptsMade: number): number {
  const index = Math.min(Math.max(attemptsMade, 1), RETRY_DELAYS_MS.length) - 1;
  return RETRY_DELAYS_MS[index] ?? 125_000;
}

export const QUEUE_SETTINGS: AdvancedOptions = { backoffStrategy };

export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: 'opryn-backoff' },
  removeOnComplete: { count: 200 },
  // Dead-letter retention for inspection.
  removeOnFail: { count: 500 },
};

export interface IngestPollJobData {
  tier: SourceTier;
}

export interface IngestSourceJobData {
  source: IngestionSource;
  boardIdentifier: string;
  companyName?: string;
}

export interface NormalizeBatchJobData {
  source: IngestionSource;
  boardIdentifier: string;
  companyName?: string;
  listings: SerializedRawListing[];
  liveSourceJobIds: string[];
}

export interface ExpiryJobData {
  limit?: number;
}

const queueOptions = {
  connection: createQueueConnection(),
  settings: QUEUE_SETTINGS,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
};

export const ingestPollQueue = new Queue<IngestPollJobData | IngestSourceJobData>(
  QUEUE_NAMES.ingestPoll,
  queueOptions,
);

export const ingestNormalizeQueue = new Queue<NormalizeBatchJobData>(
  QUEUE_NAMES.ingestNormalize,
  { ...queueOptions, connection: createQueueConnection() },
);

export const catalogExpiryQueue = new Queue<ExpiryJobData>(QUEUE_NAMES.catalogExpiry, {
  ...queueOptions,
  connection: createQueueConnection(),
});

/**
 * Registers the repeatable schedules. `upsertJobScheduler` is idempotent, so
 * every worker restart updates the same schedulers instead of adding new ones.
 */
export async function registerRepeatableJobs(): Promise<void> {
  await ingestPollQueue.upsertJobScheduler(
    'opryn-poll-ats',
    { pattern: POLL_CRON_ATS },
    { name: 'ingest:tier', data: { tier: 'ATS' } },
  );

  await ingestPollQueue.upsertJobScheduler(
    'opryn-poll-aggregator',
    { pattern: POLL_CRON_AGGREGATOR },
    { name: 'ingest:tier', data: { tier: 'AGGREGATOR' } },
  );

  await catalogExpiryQueue.upsertJobScheduler(
    'opryn-catalog-expiry',
    { pattern: EXPIRY_CRON },
    { name: 'expiry:check', data: {} },
  );
}

export async function closeQueues(): Promise<void> {
  await Promise.allSettled([
    ingestPollQueue.close(),
    ingestNormalizeQueue.close(),
    catalogExpiryQueue.close(),
  ]);

  await Promise.allSettled(
    connections.map(async (connection) => {
      try {
        await connection.quit();
      } catch {
        connection.disconnect();
      }
    }),
  );

  connections.length = 0;
}
