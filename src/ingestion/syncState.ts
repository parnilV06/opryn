import type { SourceSyncState } from '@prisma/client';
import { prisma } from '../db/client.js';
import { SOURCE_TIERS, isIngestionSource, type IngestionSource, type SourceTier } from './connectors/types.js';

/**
 * `SourceSyncState` bookkeeping (docs/SPECS.MD §3).
 *
 * One row per source board. A failed or timed-out board only touches its own
 * row, so one slow company never stops the rest of the poll.
 */

export async function ensureSyncState(
  source: string,
  boardIdentifier: string,
): Promise<SourceSyncState> {
  return prisma.sourceSyncState.upsert({
    where: { source_boardIdentifier: { source, boardIdentifier } },
    create: { source, boardIdentifier },
    update: {},
  });
}

export interface BoardSyncResult {
  source: string;
  boardIdentifier: string;
  success: boolean;
  now?: Date;
}

/** Success resets the failure count; failure increments only this board. */
export async function markBoardSynced(input: BoardSyncResult): Promise<void> {
  const now = input.now ?? new Date();
  const key = { source: input.source, boardIdentifier: input.boardIdentifier };

  await prisma.sourceSyncState.upsert({
    where: { source_boardIdentifier: key },
    create: {
      ...key,
      lastSyncedAt: now,
      lastSuccessAt: input.success ? now : null,
      consecutiveFailures: input.success ? 0 : 1,
      isEnabled: true,
    },
    update: input.success
      ? { lastSyncedAt: now, lastSuccessAt: now, consecutiveFailures: 0 }
      : { lastSyncedAt: now, consecutiveFailures: { increment: 1 } },
  });
}

/** Boards the worker should poll for one tier. Rows come from the seed data. */
export function listEnabledBoardsForTier(tier: SourceTier): Promise<SourceSyncState[]> {
  const sources: IngestionSource[] = [
    ...(Object.keys(SOURCE_TIERS) as IngestionSource[]).filter(
      (source) => isIngestionSource(source) && SOURCE_TIERS[source] === tier,
    ),
  ];

  return prisma.sourceSyncState.findMany({
    where: { isEnabled: true, source: { in: sources } },
    orderBy: [{ source: 'asc' }, { boardIdentifier: 'asc' }],
  });
}
