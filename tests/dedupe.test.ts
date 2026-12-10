import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { prisma } from '../src/db/client.js';
import { upsertOpportunity, upsertOpportunities } from '../src/domain/opportunities/opportunityService.js';
import { normalizeListing } from '../src/ingestion/normalizer.js';
import type { IngestionSource, RawListing } from '../src/ingestion/connectors/types.js';

/**
 * Two-stage deduplication against the local Postgres. Every test removes its
 * own rows, so the catalog keeps only the seed data.
 */

const NOW = new Date('2026-12-10T10:00:00.000Z');
const LATER = new Date('2026-12-10T12:00:00.000Z');
const createdHashes: string[] = [];

after(async () => {
  if (createdHashes.length > 0) {
    await prisma.opportunity.deleteMany({ where: { dedupeHash: { in: createdHashes } } });
  }
  await prisma.$disconnect();
});

function listing(source: IngestionSource, overrides: Partial<RawListing> = {}): RawListing {
  return {
    sourceJobId: `${source}-${randomUUID()}`,
    applyUrl: `https://example.test/${source.toLowerCase()}/job`,
    title: 'Backend Engineer',
    companyName: `Acme ${randomUUID().slice(0, 8)}`,
    locations: ['Bengaluru, India'],
    workModeHint: null,
    opportunityTypeHint: 'FULL_TIME',
    department: 'Engineering',
    compensationText: null,
    description: 'Node.js, PostgreSQL and Redis.',
    postedAt: null,
    ...overrides,
  };
}

function normalizeOrThrow(raw: RawListing, source: IngestionSource, now = NOW) {
  const result = normalizeListing(raw, source, { now });
  if (!result.ok) {
    throw new Error(`normalization failed: ${result.reason}`);
  }
  createdHashes.push(result.opportunity.dedupeHash);
  return result.opportunity;
}

test('an identical (source, sourceJobId) listing updates the row, never duplicates it', async () => {
  const raw = listing('GREENHOUSE');
  const first = normalizeOrThrow(raw, 'GREENHOUSE');
  const second = normalizeOrThrow(raw, 'GREENHOUSE', LATER);

  const created = await upsertOpportunity(first);
  const repeated = await upsertOpportunity(second, { now: LATER });

  assert.equal(created.outcome, 'created');
  assert.equal(repeated.outcome, 'updated');
  assert.equal(repeated.id, created.id);

  const rows = await prisma.opportunity.findMany({ where: { sourceJobId: raw.sourceJobId } });
  assert.equal(rows.length, 1);

  const row = rows[0]!;
  assert.equal(row.discoveredAt.toISOString(), first.discoveredAt.toISOString());
  assert.equal(row.lastVerifiedAt.toISOString(), LATER.toISOString());
});

test('a cross-source fingerprint keeps the ATS row over the aggregator row', async () => {
  const atsRaw = listing('GREENHOUSE');
  const aggregatorRaw: RawListing = {
    ...atsRaw,
    sourceJobId: `ADZUNA-${randomUUID()}`,
    applyUrl: 'https://www.adzuna.in/land/ad/1',
  };

  const ats = normalizeOrThrow(atsRaw, 'GREENHOUSE');
  const aggregator = normalizeOrThrow(aggregatorRaw, 'ADZUNA');
  assert.equal(ats.dedupeHash, aggregator.dedupeHash);

  const created = await upsertOpportunity(ats);
  const merged = await upsertOpportunity(aggregator, { now: LATER });

  assert.equal(merged.outcome, 'merged');
  assert.equal(merged.id, created.id);

  const row = await prisma.opportunity.findUniqueOrThrow({ where: { id: created.id } });
  assert.equal(row.source, 'GREENHOUSE');
  assert.equal(row.sourceJobId, ats.sourceJobId);
  assert.equal(row.discoveredAt.toISOString(), ats.discoveredAt.toISOString());
  assert.equal(row.lastVerifiedAt.toISOString(), LATER.toISOString());
});

test('an ATS listing promotes an aggregator row but keeps discoveredAt', async () => {
  const aggregatorRaw = listing('ADZUNA');
  const atsRaw: RawListing = {
    ...aggregatorRaw,
    sourceJobId: `GREENHOUSE-${randomUUID()}`,
    applyUrl: 'https://boards.greenhouse.io/acme/jobs/9',
  };

  const aggregator = normalizeOrThrow(aggregatorRaw, 'ADZUNA');
  const ats = normalizeOrThrow(atsRaw, 'GREENHOUSE');

  const created = await upsertOpportunity(aggregator);
  const promoted = await upsertOpportunity(ats, { now: LATER });

  assert.equal(promoted.outcome, 'promoted');
  assert.equal(promoted.id, created.id);

  const row = await prisma.opportunity.findUniqueOrThrow({ where: { id: created.id } });
  assert.equal(row.source, 'GREENHOUSE');
  assert.equal(row.sourceJobId, ats.sourceJobId);
  assert.equal(row.applyUrl, ats.applyUrl);
  assert.equal(row.discoveredAt.toISOString(), aggregator.discoveredAt.toISOString());
});

test('batch upsert counts each outcome', async () => {
  const raws = [listing('GREENHOUSE'), listing('LEVER'), listing('ASHBY')];
  const opportunities = raws.map((raw, index) =>
    normalizeOrThrow(raw, ['GREENHOUSE', 'LEVER', 'ASHBY'][index] as IngestionSource),
  );

  const summary = await upsertOpportunities(opportunities);

  assert.equal(summary.created, 3);
  assert.equal(summary.ids.length, 3);
});

test('postedAt is never filled from discoveredAt', async () => {
  const raw = listing('GREENHOUSE', { postedAt: null });
  const opportunity = normalizeOrThrow(raw, 'GREENHOUSE');

  const created = await upsertOpportunity(opportunity);
  const row = await prisma.opportunity.findUniqueOrThrow({ where: { id: created.id } });

  assert.equal(row.postedAt, null);
  assert.notEqual(row.discoveredAt, null);

  // A later poll that still has no source date must not invent one.
  const repeated = normalizeOrThrow(raw, 'GREENHOUSE', LATER);
  await upsertOpportunity(repeated, { now: LATER });
  const after = await prisma.opportunity.findUniqueOrThrow({ where: { id: created.id } });
  assert.equal(after.postedAt, null);
});
