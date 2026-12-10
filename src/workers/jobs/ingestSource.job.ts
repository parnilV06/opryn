import type { Job } from 'bullmq';
import { companyNameForBoard, getConnector } from '../../ingestion/connectors/index.js';
import { isIngestionSource, serializeListing } from '../../ingestion/connectors/types.js';
import { listEnabledBoardsForTier, markBoardSynced } from '../../ingestion/syncState.js';
import { logger } from '../../utils/logger.js';
import {
  ingestNormalizeQueue,
  ingestPollQueue,
  type IngestPollJobData,
  type IngestSourceJobData,
} from '../queues.js';

/**
 * Chunk 3.3 / 3.4 — polling.
 *
 * The tier job only enqueues one job per board. Each board then runs alone, so
 * a timeout or a 500 on one company never affects the others.
 */

export interface PollTierResult {
  tier: string;
  boards: number;
  enqueued: number;
}

export async function processPollTier(job: Job<IngestPollJobData>): Promise<PollTierResult> {
  const boards = await listEnabledBoardsForTier(job.data.tier);
  let enqueued = 0;

  for (const board of boards) {
    if (!isIngestionSource(board.source)) {
      logger.warn({ source: board.source }, 'Unknown source in SourceSyncState; skipping');
      continue;
    }

    await ingestPollQueue.add('ingest:board', {
      source: board.source,
      boardIdentifier: board.boardIdentifier,
      companyName: companyNameForBoard(board.source, board.boardIdentifier),
    });
    enqueued += 1;
  }

  logger.info(
    { tier: job.data.tier, boards: boards.length, enqueued },
    'Poll tier finished enqueueing board jobs',
  );

  return { tier: job.data.tier, boards: boards.length, enqueued };
}

export interface IngestSourceResult {
  source: string;
  boardIdentifier: string;
  fetched: number;
  enqueued: number;
  skipped: boolean;
}

export async function processIngestSource(job: Job<IngestSourceJobData>): Promise<IngestSourceResult> {
  const { source, boardIdentifier, companyName } = job.data;
  const connector = getConnector(source);

  try {
    const result = await connector.fetchBoard(boardIdentifier, { companyName });

    if (result.skipped) {
      logger.info(
        { source, boardIdentifier, reason: result.reason },
        'Source skipped; no state change',
      );
      return { source, boardIdentifier, fetched: 0, enqueued: 0, skipped: true };
    }

    await ingestNormalizeQueue.add('normalize:batch', {
      source,
      boardIdentifier,
      companyName: companyName ?? companyNameForBoard(source, boardIdentifier),
      listings: result.listings.map(serializeListing),
      liveSourceJobIds: result.liveSourceJobIds,
    });

    await markBoardSynced({ source, boardIdentifier, success: true });

    logger.info(
      {
        source,
        boardIdentifier,
        fetched: result.listings.length,
        live: result.liveSourceJobIds.length,
      },
      'Board poll succeeded',
    );

    return {
      source,
      boardIdentifier,
      fetched: result.listings.length,
      enqueued: 1,
      skipped: false,
    };
  } catch (err) {
    const attempts = job.opts.attempts ?? 1;
    const isLastAttempt = job.attemptsMade + 1 >= attempts;

    // Count one failure per exhausted board, not one per retry.
    if (isLastAttempt) {
      await markBoardSynced({ source, boardIdentifier, success: false });
    }

    logger.warn(
      {
        err: err instanceof Error ? err.message : err,
        source,
        boardIdentifier,
        attempt: job.attemptsMade + 1,
      },
      'Board poll failed',
    );

    throw err;
  }
}
