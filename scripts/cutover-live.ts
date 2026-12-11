import 'dotenv/config';
import type { Prisma } from '@prisma/client';
import { prisma } from '../src/db/client.js';
import { companyNameForBoard } from '../src/ingestion/connectors/index.js';
import { isIngestionSource } from '../src/ingestion/connectors/types.js';
import { closeQueues, ingestPollQueue } from '../src/workers/queues.js';

/**
 * Chunk 7.3 — live catalog cutover.
 *
 * Removes the mock seed opportunities from `prisma/seed.ts` and enqueues an
 * immediate poll for every enabled `SourceSyncState` board, so real listings
 * replace the seeds before launch.
 *
 * The command does nothing without `--confirm`:
 *   npm run catalog:live-cutover
 *   npm run catalog:live-cutover -- --confirm
 */

const USAGE = `
Live catalog cutover

Removes every mock seed opportunity and queues one immediate poll per enabled
SourceSyncState board.

  npm run catalog:live-cutover             # preview only, changes nothing
  npm run catalog:live-cutover -- --confirm  # delete seeds and enqueue polls
`.trim();

/**
 * Seed rows come from `prisma/seed.ts`: they use `sourceJobId` values that
 * start with `seed-`. `source = 'SEED'` is also matched for any row that used
 * the explicit mock source.
 */
const SEED_FILTER: Prisma.OpportunityWhereInput = {
  OR: [{ source: 'SEED' }, { sourceJobId: { startsWith: 'seed-' } }],
};

async function main(): Promise<void> {
  const confirmed = process.argv.slice(2).includes('--confirm');

  const boards = await prisma.sourceSyncState.findMany({
    where: { isEnabled: true },
    orderBy: [{ source: 'asc' }, { boardIdentifier: 'asc' }],
  });

  const seeds = await prisma.opportunity.findMany({
    where: SEED_FILTER,
    select: { id: true },
  });
  const seedIds = seeds.map((seed) => seed.id);
  const seedMatches =
    seedIds.length === 0
      ? 0
      : await prisma.userOpportunityMatch.count({ where: { opportunityId: { in: seedIds } } });

  console.log(`Enabled boards: ${String(boards.length)}`);
  for (const board of boards) {
    console.log(`  - ${board.source}/${board.boardIdentifier}`);
  }
  console.log(
    `Mock seed opportunities: ${String(seedIds.length)} (match rows removed with them: ${String(seedMatches)})`,
  );

  if (!confirmed) {
    console.log(`\n${USAGE}`);
    console.log('\nNothing was changed.');
    process.exitCode = 1;
    return;
  }

  // Never empty the catalog when there is nothing to poll.
  if (boards.length === 0) {
    console.error('Aborted: no enabled SourceSyncState board, so nothing was deleted.');
    process.exitCode = 1;
    return;
  }

  const deleted = await prisma.opportunity.deleteMany({ where: SEED_FILTER });
  console.log(`Deleted ${String(deleted.count)} seed opportunities.`);

  let enqueued = 0;
  for (const board of boards) {
    if (!isIngestionSource(board.source)) {
      console.warn(`Skipped unknown source: ${board.source}`);
      continue;
    }

    await ingestPollQueue.add('ingest:board', {
      source: board.source,
      boardIdentifier: board.boardIdentifier,
      companyName: companyNameForBoard(board.source, board.boardIdentifier),
    });
    enqueued += 1;
  }

  console.log(`Enqueued ${String(enqueued)} live poll jobs on ${ingestPollQueue.name}.`);
  console.log('Cutover done. Watch opryn-worker logs for the first live ingest.');
}

main()
  .catch((error: unknown) => {
    console.error('Cutover failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeQueues();
    await prisma.$disconnect();
  });
