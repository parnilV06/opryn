import type { Job } from 'bullmq';
import { buildDigestCards, formatDigestHeader } from '../../bot/formatters/digest.js';
import {
  buildDigestMatches,
  digestJobId,
  hasDigestDeliveredToday,
  istDateKey,
  istDisplayDate,
  listEligibleUsersForSlot,
  type DigestUser,
} from '../../domain/digests/digestService.js';
import { logger } from '../../utils/logger.js';
import {
  DEFAULT_JOB_OPTIONS,
  telegramOutboundQueue,
  type OutboundDigestJobData,
  type PrepareDigestJobData,
} from '../queues.js';

/**
 * Chunk 6.1 / 6.2 — `digest.prepare`.
 *
 * For one IST slot: query the eligible users, build each digest, and enqueue
 * one `telegram.outbound` job per user. The worker never sends a message here.
 *
 * Idempotency has two layers:
 *   1. a deterministic job id (`digest:<slot>:<IST date>:<userId>`), so a
 *      re-run cannot add a second job for the same user and day;
 *   2. a database check, so a user who already received cards today is skipped.
 */

/** `digest.prepare` options. `listUsers` is the test seam for the slot query. */
export interface PrepareDigestOptions {
  now?: Date;
  listUsers?: (slotHour: number) => Promise<DigestUser[]>;
}

export interface PrepareDigestResult {
  slotHour: number;
  istDate: string;
  eligible: number;
  enqueued: number;
  skippedEmpty: number;
  skippedAlreadyDelivered: number;
}

export async function processPrepareDigest(
  job: Job<PrepareDigestJobData>,
  options: PrepareDigestOptions = {},
): Promise<PrepareDigestResult> {
  const now = options.now ?? new Date();
  const listUsers = options.listUsers ?? listEligibleUsersForSlot;
  const { slotHour } = job.data;
  const istDate = istDateKey(now);

  const users = await listUsers(slotHour);
  const result: PrepareDigestResult = {
    slotHour,
    istDate,
    eligible: users.length,
    enqueued: 0,
    skippedEmpty: 0,
    skippedAlreadyDelivered: 0,
  };

  for (const user of users) {
    if (await hasDigestDeliveredToday(user.id, now)) {
      result.skippedAlreadyDelivered += 1;
      continue;
    }

    const matches = await buildDigestMatches(user.id, now);
    if (matches.length === 0) {
      // Empty-Skip Rule: zero matches means zero messages.
      result.skippedEmpty += 1;
      continue;
    }

    const cards = buildDigestCards(matches, now);
    const data: OutboundDigestJobData = {
      userId: user.id,
      chatId: user.chatId,
      slotHour,
      istDate,
      header: formatDigestHeader(istDisplayDate(now), cards.length),
      headerSent: false,
      cards,
    };

    await telegramOutboundQueue.add('telegram:digest', data, {
      ...DEFAULT_JOB_OPTIONS,
      jobId: digestJobId(slotHour, istDate, user.id),
      // Keep completed jobs for a week, so the job id keeps blocking re-runs.
      removeOnComplete: { age: 7 * 24 * 60 * 60 },
    });

    result.enqueued += 1;
  }

  logger.info(result, 'Digest slot prepared');

  return result;
}
