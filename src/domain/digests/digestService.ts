import { prisma } from '../../db/client.js';
import { IST_TIMEZONE, MatchingService, startOfIstDay } from '../matching/matchingService.js';
import { DIGEST_MAX_AGE_DAYS, DIGEST_MIN_SCORE } from '../matching/scoring.js';
import type { Match } from '../matching/types.js';

/**
 * Phase 6 — scheduled daily digest inputs (docs/SPECS.MD §5, docs/TRD.MD §5).
 *
 * This module owns the digest questions: who gets a digest in a slot, which
 * matches go into it, and whether a digest was already delivered today. It
 * never sends Telegram messages; the `telegram.outbound` worker does that.
 */

/** The three V1 digest slots, in IST (`User.digestHourIst`). */
export const DIGEST_SLOT_HOURS = [9, 14, 19] as const;

/** Digest batch size upper bound (docs/PRD.MD §5.3: 5 to 10). */
export const DIGEST_MAX_CARDS = 10;

export type DigestSlotHour = (typeof DIGEST_SLOT_HOURS)[number];

export function isDigestSlotHour(value: number): value is DigestSlotHour {
  return (DIGEST_SLOT_HOURS as readonly number[]).includes(value);
}

/** A user who is eligible for one digest slot. `chatId` is a plain string. */
export interface DigestUser {
  id: string;
  chatId: string;
  firstName: string | null;
}

/** One opportunity card as the outbound worker sends it. */
export interface DigestCard {
  opportunityId: string;
  applyUrl: string;
  matchId: string | null;
  text: string;
}

/** `YYYY-MM-DD` for the current IST date, used in job ids. */
export function istDateKey(now: Date = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: IST_TIMEZONE });
}

/** `11 Dec 2026` for the digest header. */
export function istDisplayDate(now: Date = new Date()): string {
  return now.toLocaleDateString('en-IN', {
    timeZone: IST_TIMEZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Deterministic BullMQ id: one digest per user per slot per IST day.
 * BullMQ rejects `:` inside a custom job id, so the parts are joined with `-`.
 */
export function digestJobId(slotHour: number, istDate: string, userId: string): string {
  return `digest-${String(slotHour)}-${istDate}-${userId}`;
}

/**
 * Chunk 6.1 — only `ACTIVE` users whose slot equals `slotHour`.
 * `ONBOARDING`, `PAUSED_USER` and `PAUSED_BLOCKED` never reach a digest.
 */
export async function listEligibleUsersForSlot(slotHour: number): Promise<DigestUser[]> {
  const users = await prisma.user.findMany({
    where: { status: 'ACTIVE', digestHourIst: slotHour },
    select: { id: true, chatId: true, firstName: true },
    orderBy: { id: 'asc' },
  });

  return users.map((user) => ({
    id: user.id,
    chatId: user.chatId.toString(),
    firstName: user.firstName,
  }));
}

/**
 * Chunk 6.2 — idempotency guard. A user who already received any card today
 * (digest, `/today` or `/more`) is skipped, so a re-run of a slot on the same
 * IST day sends nothing twice.
 */
export async function hasDigestDeliveredToday(
  userId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const count = await prisma.userOpportunityMatch.count({
    where: { userId, deliveredAt: { gte: startOfIstDay(now) } },
  });

  return count > 0;
}

/** 5–10 unseen matches at score 45 or more, inside the 21-day digest cutoff. */
export async function buildDigestMatches(
  userId: string,
  now: Date = new Date(),
): Promise<Match[]> {
  const result = await MatchingService.getMatchesForUser(userId, {
    now,
    minScore: DIGEST_MIN_SCORE,
    limit: DIGEST_MAX_CARDS,
    maxAgeDays: DIGEST_MAX_AGE_DAYS,
  });

  return result.matches;
}
