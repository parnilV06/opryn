import { DelayedError, type Job } from 'bullmq';
import { Api, GrammyError } from 'grammy';
import { env } from '../../config/env.js';
import { markMatchDelivered } from '../../domain/matching/matchingService.js';
import { markUserBlocked } from '../../domain/users/userService.js';
import { opportunityCardKeyboard } from '../../bot/keyboards/opportunity.js';
import { logger } from '../../utils/logger.js';
import { telegramOutboundQueue, type OutboundDigestJobData } from '../queues.js';

/**
 * Chunk 6.3 / 6.4 — `telegram.outbound` rate-limited sender.
 *
 * One job carries one user's whole digest. The worker never starts a second
 * polling loop: it uses grammY's `Api` client only.
 *
 * - Global limit: BullMQ limiter on the queue (`max: 25, duration: 1000`).
 * - Per-chat limit: messages to one chat are spaced `1s` apart.
 * - `429`: read `parameters.retry_after`, rate-limit the queue, move the job to
 *   delayed and stop this attempt without spending a normal failure attempt.
 * - `403`: mark the user `PAUSED_BLOCKED`, send nothing more, return cleanly.
 *
 * Progress is written to the job data after every accepted message, so a
 * retried job never re-sends a card that Telegram already took.
 */

/** Minimum gap between two messages to the same chat (Telegram: 1 msg/sec). */
export const MESSAGE_SPACING_MS = 1_000;

/** Global outbound limit (docs/TRD.MD §6). */
export const OUTBOUND_LIMITER = { max: 25, duration: 1_000 } as const;

export interface SendMessageOptions {
  parse_mode: 'MarkdownV2';
  reply_markup?: ReturnType<typeof opportunityCardKeyboard>;
}

export type SendMessageFn = (
  chatId: string,
  text: string,
  options: SendMessageOptions,
) => Promise<unknown>;

/** Small seam so tests can replace the queue rate limiter. */
export interface RateLimiter {
  rateLimit(expireTimeMs: number): Promise<void>;
}

export interface SendOutboundOptions {
  send?: SendMessageFn;
  limiter?: RateLimiter;
  spacingMs?: number;
}

export interface SendOutboundResult {
  userId: string;
  sent: number;
  remaining: number;
  blocked: boolean;
}

let api: Api | undefined;

/** Real sender: grammY `Api`, created once per worker process. */
export const telegramSender: SendMessageFn = async (chatId, text, options) => {
  api ??= new Api(env.TELEGRAM_BOT_TOKEN);
  return api.sendMessage(chatId, text, options);
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function retryAfterMs(error: GrammyError): number {
  const retryAfter = error.parameters.retry_after;
  return (typeof retryAfter === 'number' && retryAfter > 0 ? retryAfter : 1) * 1_000;
}

interface ErrorContext {
  job: Job<OutboundDigestJobData>;
  token: string | undefined;
  limiter: RateLimiter;
  userId: string;
  chatId: string;
}

/**
 * Handles a Telegram error for one message.
 *
 * Returns `'blocked'` after pausing the user. Anything else is thrown, so a
 * rate limit becomes `DelayedError` and a real error keeps its normal retries.
 */
async function handleSendError(err: unknown, context: ErrorContext): Promise<'blocked'> {
  if (err instanceof GrammyError && err.error_code === 429) {
    const delayMs = retryAfterMs(err);
    logger.warn(
      { userId: context.userId, chatId: context.chatId, delayMs },
      'Telegram rate limit hit; delaying digest job',
    );
    await context.limiter.rateLimit(delayMs);
    await context.job.moveToDelayed(Date.now() + delayMs, context.token);
    throw new DelayedError();
  }

  if (err instanceof GrammyError && err.error_code === 403) {
    logger.warn(
      { userId: context.userId, chatId: context.chatId, description: err.description },
      'Bot is blocked by the user; pausing the user and skipping the rest',
    );
    await markUserBlocked(context.userId);
    return 'blocked';
  }

  throw err;
}

export async function processSendOutbound(
  job: Job<OutboundDigestJobData>,
  token?: string,
  options: SendOutboundOptions = {},
): Promise<SendOutboundResult> {
  const send = options.send ?? telegramSender;
  const limiter = options.limiter ?? telegramOutboundQueue;
  const spacingMs = options.spacingMs ?? MESSAGE_SPACING_MS;

  const { userId, chatId } = job.data;
  const context: ErrorContext = { job, token, limiter, userId, chatId };

  let sent = 0;
  let headerSent = job.data.headerSent;
  let remaining = [...job.data.cards];

  if (!headerSent) {
    try {
      await send(chatId, job.data.header, { parse_mode: 'MarkdownV2' });
    } catch (err) {
      await handleSendError(err, context);
      return { userId, sent, remaining: remaining.length, blocked: true };
    }

    headerSent = true;
    sent += 1;
    await job.updateData({ ...job.data, headerSent });
    await sleep(spacingMs);
  }

  for (const card of remaining) {
    try {
      await send(chatId, card.text, {
        parse_mode: 'MarkdownV2',
        reply_markup: opportunityCardKeyboard(card.opportunityId, card.applyUrl),
      });
    } catch (err) {
      await handleSendError(err, context);
      return { userId, sent, remaining: remaining.length, blocked: true };
    }

    sent += 1;
    if (card.matchId !== null) {
      await markMatchDelivered(card.matchId);
    }

    remaining = remaining.filter((item) => item.opportunityId !== card.opportunityId);
    await job.updateData({ ...job.data, headerSent, cards: remaining });
    await sleep(spacingMs);
  }

  logger.info({ userId, chatId, sent }, 'Digest delivered');

  return { userId, sent, remaining: remaining.length, blocked: false };
}
