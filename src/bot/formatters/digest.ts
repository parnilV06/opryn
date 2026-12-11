import type { DigestCard } from '../../domain/digests/digestService.js';
import type { Match } from '../../domain/matching/types.js';
import { cardFromOpportunity, escapeMarkdownV2, formatOpportunityCard } from './opportunity.js';

/**
 * Chunk 6.2 — Daily Digest composer (docs/PRD.MD §5.3).
 *
 * Reuses the canonical card formatter, so a digest card and a `/today` card
 * always look the same. All text is MarkdownV2-safe.
 */

/** Header message: title line plus the match count. */
export function formatDigestHeader(displayDate: string, count: number): string {
  return [
    `*Opryn Daily Digest — ${escapeMarkdownV2(displayDate)}*`,
    `Found *${String(count)}* fresh matches for your profile today\\.`,
  ].join('\n');
}

/** Converts matches into ready-to-send cards, without touching Telegram. */
export function buildDigestCards(
  matches: readonly Match[],
  now: Date = new Date(),
): DigestCard[] {
  return matches.map((match) => ({
    opportunityId: match.opportunity.id,
    applyUrl: match.opportunity.applyUrl,
    matchId: match.matchId,
    text: formatOpportunityCard(cardFromOpportunity(match.opportunity, match.matchReasons), now),
  }));
}
