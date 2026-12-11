import type { Opportunity } from '@prisma/client';
import { freshnessAgeLabel } from '../../domain/matching/scoring.js';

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

const WORK_MODE_LABELS: Readonly<Record<string, string>> = {
  REMOTE: 'Remote',
  HYBRID: 'Hybrid',
  ONSITE: 'Onsite',
  UNKNOWN: 'Unknown',
};

/**
 * `Remote`, `Bengaluru (Hybrid)` or `Remote (Pune)`.
 * A location that is already `Remote` never shows `Remote (REMOTE)`.
 */
function locationLabel(location: string, workMode: string): string {
  const city = location.trim();
  const mode = WORK_MODE_LABELS[workMode] ?? workMode;

  if (city.length === 0) {
    return workMode === 'REMOTE' ? 'Remote' : 'India';
  }
  if (city.toLowerCase() === 'remote') {
    return 'Remote';
  }
  if (workMode === 'REMOTE') {
    return `Remote \\(${escapeMarkdownV2(city)}\\)`;
  }
  return `${escapeMarkdownV2(city)} \\(${escapeMarkdownV2(mode)}\\)`;
}

/** Same wording as `matchReasons`, because both use `freshnessAgeLabel`. */
function relativeLabel(date: Date, verb: 'Posted' | 'Spotted', now: Date): string {
  const hours = Math.max(0, (now.getTime() - date.getTime()) / 3_600_000);
  return `${verb} ${freshnessAgeLabel(hours)}`;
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

  const middleSegments = [locationLabel(card.location, card.workMode)];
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
