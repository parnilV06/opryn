import type { Opportunity } from '@prisma/client';

/**
 * MarkdownV2 helpers and the canonical Opportunity Card formatter
 * (docs/SPECS.MD §6C). This is the only card formatter in the project.
 */

const RESERVED = /[\\_*[\]()~`>#+\-=|{}.!]/g;

/** Escapes every MarkdownV2 reserved character. */
export function escapeMarkdownV2(value: string): string {
  return value.replace(RESERVED, (char) => `\\${char}`);
}

/** Data the card formatter needs. */
export interface OpportunityCard {
  roleTitle: string;
  companyName: string;
  location: string;
  workMode: string;
  compensationText: string | null;
  postedAt: Date | null;
  discoveredAt: Date;
  skills: readonly string[];
  matchReasons: readonly string[];
}

/** Maps a Prisma opportunity row plus its match reasons into card data. */
export function cardFromOpportunity(
  opportunity: Opportunity,
  matchReasons: readonly string[],
): OpportunityCard {
  return {
    roleTitle: opportunity.title,
    companyName: opportunity.companyName,
    location: opportunity.locations[0] ?? 'India',
    workMode: opportunity.workMode,
    compensationText: opportunity.compensationText,
    postedAt: opportunity.postedAt,
    discoveredAt: opportunity.discoveredAt,
    skills: [...opportunity.skills],
    matchReasons: [...matchReasons],
  };
}

function relativeLabel(date: Date, verb: 'Posted' | 'Spotted', now: Date): string {
  const hours = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 3_600_000));
  if (hours < 1) {
    return `${verb} today`;
  }
  if (hours < 24) {
    return `${verb} ${String(hours)}h ago`;
  }
  return `${verb} ${String(Math.floor(hours / 24))}d ago`;
}

/**
 * Formats one opportunity card as MarkdownV2-safe text.
 *
 * - The `💰` segment is omitted when `compensationText` is null, together with
 *   its `|` separator, so no dangling separator is ever printed.
 * - Freshness comes from `postedAt` (`Posted …`); when `postedAt` is null it
 *   falls back to `discoveredAt` (`Spotted today` / `Spotted Xd ago`).
 */
export function formatOpportunityCard(card: OpportunityCard, now: Date = new Date()): string {
  const freshness = card.postedAt === null
    ? relativeLabel(card.discoveredAt, 'Spotted', now)
    : relativeLabel(card.postedAt, 'Posted', now);

  const title = `*${escapeMarkdownV2(card.roleTitle)} — ${escapeMarkdownV2(card.companyName)}*`;

  const middleSegments = [
    `${escapeMarkdownV2(card.location)} \\(${escapeMarkdownV2(card.workMode)}\\)`,
  ];
  if (card.compensationText !== null) {
    middleSegments.push(`💰 ${escapeMarkdownV2(card.compensationText)}`);
  }
  middleSegments.push(`🕒 ${escapeMarkdownV2(freshness)}`);

  const lines = [title, middleSegments.join('  \\|  ')];

  if (card.skills.length > 0) {
    lines.push(`*Skills:* ${card.skills.map(escapeMarkdownV2).join(', ')}`);
  }

  const reasons = card.matchReasons.slice(0, 3);
  if (reasons.length > 0) {
    lines.push(`*Why it fits:* ${reasons.map(escapeMarkdownV2).join(' • ')}`);
  }

  return lines.join('\n');
}
