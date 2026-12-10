import { Worker, type Job } from 'bullmq';
import { disconnectPrisma } from '../db/client.js';
import type { IngestionSource } from '../ingestion/connectors/types.js';
import { logger } from '../utils/logger.js';
import { processExpireCheck } from './jobs/expireCheck.job.js';
import { processIngestSource, processPollTier } from './jobs/ingestSource.job.js';
import { processNormalizeBatch } from './jobs/normalizeBatch.job.js';
import {
  QUEUE_NAMES,
  QUEUE_SETTINGS,
  catalogExpiryQueue,
  closeQueues,
  createQueueConnection,
  ingestNormalizeQueue,
  ingestPollQueue,
  registerRepeatableJobs,
  type ExpiryJobData,
  type IngestPollJobData,
  type IngestSourceJobData,
  type NormalizeBatchJobData,
} from './queues.js';

/**
 * `opryn-worker` entrypoint (docs/TRD.MD §3).
 *
 * Phase 3 queues only: ingestion poll, ingestion normalize and catalog expiry.
 */

const workers: Worker[] = [];
let shuttingDown = false;

function startWorkers(): void {
  const pollWorker = new Worker<IngestPollJobData | IngestSourceJobData>(
    QUEUE_NAMES.ingestPoll,
    async (job: Job<IngestPollJobData | IngestSourceJobData>) => {
      if (job.name === 'ingest:tier') {
        return processPollTier(job as Job<IngestPollJobData>);
      }
      return processIngestSource(job as Job<IngestSourceJobData>);
    },
    {
      connection: createQueueConnection(),
      concurrency: 3,
      settings: QUEUE_SETTINGS,
    },
  );

  const normalizeWorker = new Worker<NormalizeBatchJobData>(
    QUEUE_NAMES.ingestNormalize,
    (job: Job<NormalizeBatchJobData>) => processNormalizeBatch(job),
    {
      connection: createQueueConnection(),
      concurrency: 5,
      settings: QUEUE_SETTINGS,
    },
  );

  const expiryWorker = new Worker<ExpiryJobData>(
    QUEUE_NAMES.catalogExpiry,
    (job: Job<ExpiryJobData>) => processExpireCheck(job),
    {
      connection: createQueueConnection(),
      concurrency: 5,
      settings: QUEUE_SETTINGS,
    },
  );

  for (const worker of [pollWorker, normalizeWorker, expiryWorker]) {
    worker.on('failed', (job, err) => {
      logger.warn(
        { queue: worker.name, jobId: job?.id, jobName: job?.name, err: err.message },
        'Worker job failed',
      );
    });
    worker.on('error', (err) => {
      logger.error({ queue: worker.name, err: err.message }, 'Worker connection error');
    });
    workers.push(worker);
  }
}

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;

  logger.info({ signal }, 'Worker received shutdown signal');

  try {
    // `close()` waits for the jobs that are already running.
    await Promise.allSettled(workers.map(async (worker) => worker.close()));
    await closeQueues();
    await disconnectPrisma();
    logger.info('Worker shutdown complete');
    process.exit(0);
  } catch (err) {
    logger.error({ err }, 'Worker shutdown failed');
    process.exit(1);
  }
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

async function start(): Promise<void> {
  try {
    // A quick Redis ping so a bad REDIS_URL fails with a clear message.
    await ingestPollQueue.waitUntilReady();
    await ingestNormalizeQueue.waitUntilReady();
    await catalogExpiryQueue.waitUntilReady();

    await registerRepeatableJobs();
    startWorkers();

    logger.info(
      {
        queues: Object.values(QUEUE_NAMES),
        sources: ['GREENHOUSE', 'LEVER', 'ASHBY', 'ARBEITNOW', 'ADZUNA'] satisfies IngestionSource[],
      },
      'opryn-worker started with repeatable schedules',
    );
  } catch (err) {
    logger.error({ err }, 'Failed to start opryn-worker');
    await closeQueues();
    await disconnectPrisma();
    process.exit(1);
  }
}

void start();
