import { Queue, type AdvancedOptions, type JobsOptions } from 'bullmq';
import { Redis } from 'ioredis';
import { env } from '../config/env.js';
import type { DigestCard } from '../domain/digests/digestService.js';
import type { IngestionSource, SerializedRawListing, SourceTier } from '../ingestion/connectors/types.js';

/**
 * Every BullMQ queue and repeatable schedule (docs/TRD.MD §5).
 *
 * Phase 3: ingestion poll, ingestion normalize, catalog expiry.
 * Phase 6: digest prepare, telegram outbound.
 */

export const QUEUE_NAMES = {
  ingestPoll: 'ingestion.poll',
  ingestNormalize: 'ingestion.normalize',
  catalogExpiry: 'catalog.expiry',
  digestPrepare: 'digest.prepare',
  telegramOutbound: 'telegram.outbound',
} as const;

export const POLL_CRON_ATS = '0 */2 * * *';
export const POLL_CRON_AGGREGATOR = '0 */4 * * *';
export const EXPIRY_CRON = '0 */6 * * *';

/** All digest slots use Indian Standard Time, never the server timezone. */
export const DIGEST_TIMEZONE = 'Asia/Kolkata';

/**
 * Chunk 6.1 — the 3 V1 digest slots. The cron runs 30 minutes before the
 * slot hour, so the digest is ready when the user's hour starts.
 */
export const DIGEST_SLOTS = [
  { slotHour: 9, pattern: '30 8 * * *' },
  { slotHour: 14, pattern: '30 13 * * *' },
  { slotHour: 19, pattern: '30 18 * * *' },
] as const;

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

/** One `digest.prepare` run: a single IST slot. */
export interface PrepareDigestJobData {
  slotHour: number;
}

/**
 * One `telegram.outbound` job: the whole digest of one user.
 * `headerSent` and `cards` shrink as Telegram accepts messages, so a retried
 * job continues where it stopped and never re-sends a card.
 */
export interface OutboundDigestJobData {
  userId: string;
  chatId: string;
  slotHour: number;
  istDate: string;
  header: string;
  headerSent: boolean;
  cards: DigestCard[];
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

export const digestPrepareQueue = new Queue<PrepareDigestJobData>(QUEUE_NAMES.digestPrepare, {
  ...queueOptions,
  connection: createQueueConnection(),
});

export const telegramOutboundQueue = new Queue<OutboundDigestJobData>(
  QUEUE_NAMES.telegramOutbound,
  { ...queueOptions, connection: createQueueConnection() },
);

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

  // Chunk 6.1 — one IST-timezone scheduler per digest slot.
  for (const slot of DIGEST_SLOTS) {
    await digestPrepareQueue.upsertJobScheduler(
      `opryn-digest-${String(slot.slotHour)}`,
      { pattern: slot.pattern, tz: DIGEST_TIMEZONE },
      { name: 'digest:prepare', data: { slotHour: slot.slotHour } },
    );
  }
}

export async function closeQueues(): Promise<void> {
  await Promise.allSettled([
    ingestPollQueue.close(),
    ingestNormalizeQueue.close(),
    catalogExpiryQueue.close(),
    digestPrepareQueue.close(),
    telegramOutboundQueue.close(),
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
