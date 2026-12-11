import { ashbyConnector } from './ashby.js';
import { adzunaConnector } from './adzuna.js';
import { arbeitnowConnector } from './arbeitnow.js';
import { greenhouseConnector } from './greenhouse.js';
import { leverConnector } from './lever.js';
import type { IngestionSource, SourceConnector, SourceTier } from './types.js';

/**
 * Connector registry and the boards V1 polls (docs/SPECS.MD §1).
 *
 * The board identifiers match the rows `prisma/seed.ts` writes to
 * `SourceSyncState`, so seeding stays idempotent and the worker finds them.
 */

export interface BoardConfig {
  source: IngestionSource;
  boardIdentifier: string;
  companyName?: string;
}

/** Every board below answered its public API with HTTP 200 and India or
 * Remote-India listings when it was verified. */
export const DEFAULT_BOARDS: readonly BoardConfig[] = [
  { source: 'GREENHOUSE', boardIdentifier: 'groww', companyName: 'Groww' },
  { source: 'LEVER', boardIdentifier: 'meesho', companyName: 'Meesho' },
  { source: 'ASHBY', boardIdentifier: 'atlan', companyName: 'Atlan' },
  { source: 'ASHBY', boardIdentifier: 'sarvam', companyName: 'Sarvam AI' },
  { source: 'ASHBY', boardIdentifier: 'aiprise', companyName: 'AiPrise' },
  { source: 'ASHBY', boardIdentifier: 'commure', companyName: 'Commure' },
  { source: 'ARBEITNOW', boardIdentifier: 'global' },
  { source: 'ADZUNA', boardIdentifier: 'in' },
];

const CONNECTORS: Readonly<Record<IngestionSource, SourceConnector>> = {
  GREENHOUSE: greenhouseConnector,
  LEVER: leverConnector,
  ASHBY: ashbyConnector,
  ARBEITNOW: arbeitnowConnector,
  ADZUNA: adzunaConnector,
};

export function getConnector(source: IngestionSource): SourceConnector {
  return CONNECTORS[source];
}

export function connectorsForTier(tier: SourceTier): SourceConnector[] {
  return Object.values(CONNECTORS).filter((connector) => connector.tier === tier);
}

function titleCaseIdentifier(identifier: string): string {
  return identifier
    .split(/[-_\s]+/)
    .filter((word) => word.length > 0)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(' ');
}

/** Display name for a board; ATS payloads never carry the company name. */
export function companyNameForBoard(source: string, boardIdentifier: string): string {
  const board = DEFAULT_BOARDS.find(
    (entry) => entry.source === source && entry.boardIdentifier === boardIdentifier,
  );
  if (board?.companyName !== undefined) {
    return board.companyName;
  }
  return titleCaseIdentifier(boardIdentifier);
}
