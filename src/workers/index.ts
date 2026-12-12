import { Worker, type Job } from 'bullmq';
import { env } from '../config/env.js';
import { disconnectPrisma } from '../db/client.js';
import type { IngestionSource } from '../ingestion/connectors/types.js';
import http from 'node:http';
import { logger } from '../utils/logger.js';
import { processExpireCheck } from './jobs/expireCheck.job.js';
import { processIngestSource, processPollTier } from './jobs/ingestSource.job.js';
import { processNormalizeBatch } from './jobs/normalizeBatch.job.js';
import { processPrepareDigest } from './jobs/prepareDigest.job.js';
import { OUTBOUND_LIMITER, processSendOutbound } from './jobs/sendOutbound.job.js';
import {
  DIGEST_SLOTS,
  DIGEST_TIMEZONE,
  QUEUE_NAMES,
  QUEUE_SETTINGS,
  catalogExpiryQueue,
  closeQueues,
  createQueueConnection,
  digestPrepareQueue,
  ingestNormalizeQueue,
  ingestPollQueue,
  registerRepeatableJobs,
  telegramOutboundQueue,
  type ExpiryJobData,
  type IngestPollJobData,
  type IngestSourceJobData,
  type NormalizeBatchJobData,
  type OutboundDigestJobData,
  type PrepareDigestJobData,
} from './queues.js';

export const healthServer = http.createServer((req, res) => {
  if ((req.method === 'GET' || req.method === 'HEAD') && req.url?.startsWith('/health')) {
    const body = JSON.stringify({ status: 'ok', service: 'opryn-worker' });
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body),
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } else {
    res.writeHead(404);
    res.end();
  }
});

/**
 * `opryn-worker` entrypoint (docs/TRD.MD §3).
 *
 * Phase 3: ingestion poll, ingestion normalize and catalog expiry.
 * Phase 6: digest prepare (concurrency 2) and telegram outbound
 * (concurrency 1, global limiter 25 messages per second).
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

  // Chunk 6.1 / 6.2 — digest preparation only; no Telegram call here.
  const digestWorker = new Worker<PrepareDigestJobData>(
    QUEUE_NAMES.digestPrepare,
    (job: Job<PrepareDigestJobData>) => processPrepareDigest(job),
    {
      connection: createQueueConnection(),
      concurrency: 2,
      settings: QUEUE_SETTINGS,
    },
  );

  // Chunk 6.3 / 6.4 — the only process allowed to call the Telegram API.
  const outboundWorker = new Worker<OutboundDigestJobData>(
    QUEUE_NAMES.telegramOutbound,
    (job: Job<OutboundDigestJobData>, token?: string) => processSendOutbound(job, token),
    {
      connection: createQueueConnection(),
      concurrency: 1,
      settings: QUEUE_SETTINGS,
      limiter: { ...OUTBOUND_LIMITER },
    },
  );

  for (const worker of [pollWorker, normalizeWorker, expiryWorker, digestWorker, outboundWorker]) {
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
    await new Promise<void>((resolve, reject) =>
      healthServer.close((err) => {
        if (err) reject(err);
        else resolve();
      }),
    );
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
    await digestPrepareQueue.waitUntilReady();
    await telegramOutboundQueue.waitUntilReady();

    await registerRepeatableJobs();
    startWorkers();

    await new Promise<void>((resolve) => {
      healthServer.listen(env.PORT, env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1', resolve);
    });
    logger.info(
      {
        port: env.PORT,
        host: env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1',
      },
      'Worker health HTTP server listening',
    );

    logger.info(
      {
        queues: Object.values(QUEUE_NAMES),
        digestTimezone: DIGEST_TIMEZONE,
        digestSchedulers: DIGEST_SLOTS.map(
          (slot) => `${String(slot.slotHour)}:00 IST (${slot.pattern})`,
        ),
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
