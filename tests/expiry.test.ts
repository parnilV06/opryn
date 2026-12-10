import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { prisma } from '../src/db/client.js';
import {
  expireStaleOpportunities,
  reconcileSourceJobs,
} from '../src/domain/opportunities/opportunityService.js';
import { checkListingUrl, runLinkCheckBatch } from '../src/ingestion/linkChecker.js';

/**
 * Expiry rules against the local Postgres and a fake HTTP layer.
 */

const NOW = new Date('2026-12-10T10:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const createdIds: string[] = [];

after(async () => {
  if (createdIds.length > 0) {
    await prisma.opportunity.deleteMany({ where: { id: { in: createdIds } } });
  }
  await prisma.$disconnect();
});

interface CreateInput {
  source?: string;
  sourceJobId?: string;
  companySlug?: string;
  lastVerifiedAt?: Date;
  isActive?: boolean;
}

async function createOpportunity(input: CreateInput = {}) {
  const suffix = randomUUID();
  const row = await prisma.opportunity.create({
    data: {
      source: input.source ?? 'GREENHOUSE',
      sourceJobId: input.sourceJobId ?? `job-${suffix}`,
      dedupeHash: suffix,
      applyUrl: `https://example.test/jobs/${suffix}`,
      title: 'Backend Engineer',
      companyName: 'Acme',
      companySlug: input.companySlug ?? `acme${suffix.slice(0, 6)}`,
      opportunityType: 'FULL_TIME',
      roleCategory: 'BACKEND',
      experienceLevel: 'JUNIOR_1_3',
      workMode: 'ONSITE',
      locations: ['Bengaluru'],
      skills: ['nodejs'],
      lastVerifiedAt: input.lastVerifiedAt ?? NOW,
      isActive: input.isActive ?? true,
    },
  });
  createdIds.push(row.id);
  return row;
}

function fakeResponse(status: number, url: string): Response {
  const body = status >= 400 ? '' : '<html>ok</html>';
  return {
    status,
    ok: status >= 200 && status < 300,
    url,
    body: null,
    text: async () => body,
  } as unknown as Response;
}

test('a successful ATS poll deactivates only the jobs that disappeared', async () => {
  const slug = `acme${randomUUID().slice(0, 6)}`;
  const kept = await createOpportunity({ companySlug: slug, sourceJobId: 'job-a' });
  const removed = await createOpportunity({ companySlug: slug, sourceJobId: 'job-b' });

  const result = await reconcileSourceJobs({
    source: 'GREENHOUSE',
    companySlug: slug,
    liveSourceJobIds: ['job-a'],
  });

  assert.equal(result.deactivated, 1);
  assert.equal(result.skipped, false);

  const keptRow = await prisma.opportunity.findUniqueOrThrow({ where: { id: kept.id } });
  const removedRow = await prisma.opportunity.findUniqueOrThrow({ where: { id: removed.id } });
  assert.equal(keptRow.isActive, true);
  assert.equal(removedRow.isActive, false);
});

test('an empty live response never wipes a board', async () => {
  const slug = `acme${randomUUID().slice(0, 6)}`;
  const first = await createOpportunity({ companySlug: slug, sourceJobId: 'job-c' });

  const result = await reconcileSourceJobs({
    source: 'GREENHOUSE',
    companySlug: slug,
    liveSourceJobIds: [],
  });

  assert.equal(result.deactivated, 0);
  assert.equal(result.skipped, true);

  const row = await prisma.opportunity.findUniqueOrThrow({ where: { id: first.id } });
  assert.equal(row.isActive, true);
});

test('the 30-day hard TTL deactivates only stale unverified rows', async () => {
  const stale = await createOpportunity({ lastVerifiedAt: new Date(NOW.getTime() - 31 * DAY_MS) });
  const fresh = await createOpportunity({ lastVerifiedAt: new Date(NOW.getTime() - 20 * DAY_MS) });
  await createOpportunity({ lastVerifiedAt: new Date(NOW.getTime() - 40 * DAY_MS), isActive: false });

  const result = await expireStaleOpportunities(NOW);

  assert.ok(result.deactivated >= 1);

  const staleRow = await prisma.opportunity.findUniqueOrThrow({ where: { id: stale.id } });
  const freshRow = await prisma.opportunity.findUniqueOrThrow({ where: { id: fresh.id } });
  assert.equal(staleRow.isActive, false);
  assert.equal(freshRow.isActive, true);
});

test('the link checker deactivates 404 and 410 pages', async () => {
  const missing = await checkListingUrl('https://example.test/job/1', {
    fetchImpl: (async () => fakeResponse(404, 'https://example.test/job/1')) as unknown as typeof fetch,
  });
  assert.equal(missing.verdict, 'INACTIVE');
  assert.equal(missing.reason, 'DEAD_LINK');

  const gone = await checkListingUrl('https://example.test/job/2', {
    fetchImpl: (async () => fakeResponse(410, 'https://example.test/job/2')) as unknown as typeof fetch,
  });
  assert.equal(gone.verdict, 'INACTIVE');
});

test('the link checker deactivates redirects to a generic careers page', async () => {
  const generic = await checkListingUrl('https://example.test/job/3', {
    fetchImpl: (async () => fakeResponse(200, 'https://example.test/careers')) as unknown as typeof fetch,
  });
  assert.equal(generic.verdict, 'INACTIVE');
  assert.equal(generic.reason, 'GENERIC_REDIRECT');

  const root = await checkListingUrl('https://example.test/job/4', {
    fetchImpl: (async () => fakeResponse(200, 'https://example.test/')) as unknown as typeof fetch,
  });
  assert.equal(root.verdict, 'INACTIVE');

  const specific = await checkListingUrl('https://example.test/job/5', {
    fetchImpl: (async () => fakeResponse(200, 'https://example.test/job/5')) as unknown as typeof fetch,
  });
  assert.equal(specific.verdict, 'ACTIVE');
});

test('the link checker falls back to GET when HEAD is refused', async () => {
  const calls: string[] = [];
  const fetchImpl = (async (_url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push(method);
    return method === 'HEAD'
      ? fakeResponse(405, 'https://example.test/job/6')
      : fakeResponse(200, 'https://example.test/job/6');
  }) as unknown as typeof fetch;

  const result = await checkListingUrl('https://example.test/job/6', { fetchImpl });

  assert.deepEqual(calls, ['HEAD', 'GET']);
  assert.equal(result.verdict, 'ACTIVE');
});

test('the link checker keeps a listing active on server errors and network failures', async () => {
  const serverError = await checkListingUrl('https://example.test/job/7', {
    fetchImpl: (async () => fakeResponse(503, 'https://example.test/job/7')) as unknown as typeof fetch,
  });
  assert.equal(serverError.verdict, 'UNKNOWN');

  const networkError = await checkListingUrl('https://example.test/job/8', {
    fetchImpl: (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch,
  });
  assert.equal(networkError.verdict, 'UNKNOWN');
});

test('the link batch verifies old aggregator rows and deactivates dead links', async () => {
  const dead = await createOpportunity({
    source: 'ADZUNA',
    lastVerifiedAt: new Date(NOW.getTime() - 30 * 60 * 60 * 1000),
  });

  const result = await runLinkCheckBatch({
    now: NOW,
    fetchImpl: (async () => fakeResponse(404, 'https://example.test/gone')) as unknown as typeof fetch,
  });

  assert.ok(result.checked >= 1);
  assert.ok(result.deactivated >= 1);

  const row = await prisma.opportunity.findUniqueOrThrow({ where: { id: dead.id } });
  assert.equal(row.isActive, false);
});
