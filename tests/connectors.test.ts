import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchAshbyBoard } from '../src/ingestion/connectors/ashby.js';
import { fetchGreenhouseBoard } from '../src/ingestion/connectors/greenhouse.js';
import { fetchLeverBoard } from '../src/ingestion/connectors/lever.js';
import { fetchArbeitnowBoard } from '../src/ingestion/connectors/arbeitnow.js';
import { fetchAdzunaBoard } from '../src/ingestion/connectors/adzuna.js';
import { companyNameForBoard, DEFAULT_BOARDS } from '../src/ingestion/connectors/index.js';
import { sourcePriority } from '../src/ingestion/connectors/types.js';

/** Connector parsing against realistic payload shapes, with a fake fetch. */

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function fakeFetch(body: unknown, status = 200): typeof fetch {
  return (async () => jsonResponse(body, status)) as unknown as typeof fetch;
}

test('Greenhouse boards parse into raw listings', async () => {
  const fetchImpl = fakeFetch({
    jobs: [
      {
        id: 4012345,
        title: 'Backend Engineer',
        absolute_url: 'https://boards.greenhouse.io/acme/jobs/4012345?gh_src=abc',
        first_published: '2026-12-05T10:00:00-05:00',
        updated_at: '2026-12-09T10:00:00-05:00',
        location: { name: 'Remote - India' },
        content: '<p>We use <b>Node.js</b> and PostgreSQL.</p>',
        departments: [{ name: 'Engineering' }],
      },
      { title: 'Broken job without id' },
    ],
  });

  const result = await fetchGreenhouseBoard('acme', { fetchImpl, companyName: 'Acme' });

  assert.equal(result.source, 'GREENHOUSE');
  assert.equal(result.listings.length, 1);
  assert.deepEqual(result.liveSourceJobIds, ['4012345']);

  const listing = result.listings[0]!;
  assert.equal(listing.sourceJobId, '4012345');
  assert.equal(listing.companyName, 'Acme');
  assert.equal(listing.workModeHint, 'REMOTE');
  assert.equal(listing.department, 'Engineering');
  assert.deepEqual(listing.locations, ['Remote - India']);
  assert.equal(listing.description?.includes('<p>'), false);
  assert.ok(listing.description?.includes('Node.js'));
  assert.equal(listing.postedAt?.toISOString(), '2026-12-05T15:00:00.000Z');
});

test('Lever postings parse epoch createdAt and commitment', async () => {
  const fetchImpl = fakeFetch([
    {
      id: 'lever-77',
      text: 'Frontend Engineering Intern',
      hostedUrl: 'https://jobs.lever.co/acme/lever-77',
      createdAt: 1_765_000_000_000,
      descriptionPlain: 'React and TypeScript.',
      workplaceType: 'hybrid',
      categories: {
        location: 'Bengaluru',
        allLocations: ['Bengaluru', 'Remote'],
        team: 'Frontend',
        commitment: 'Internship',
      },
    },
  ]);

  const result = await fetchLeverBoard('acme', { fetchImpl, companyName: 'Acme' });

  const listing = result.listings[0]!;
  assert.equal(listing.sourceJobId, 'lever-77');
  assert.equal(listing.opportunityTypeHint, 'INTERNSHIP');
  assert.equal(listing.workModeHint, 'HYBRID');
  assert.deepEqual(listing.locations, ['Bengaluru', 'Remote']);
  assert.equal(listing.postedAt?.toISOString(), new Date(1_765_000_000_000).toISOString());
  assert.equal(listing.department, 'Frontend');
});

test('Ashby jobs parse publishedDate, remote flag and compensation', async () => {
  const fetchImpl = fakeFetch({
    jobs: [
      {
        id: 'ashby-9',
        title: 'ML Engineer',
        location: 'Bengaluru',
        department: 'AI',
        employmentType: 'FullTime',
        publishedDate: '2026-12-08T00:00:00.000Z',
        isRemote: true,
        jobUrl: 'https://jobs.ashbyhq.com/acme/ashby-9',
        descriptionPlain: 'PyTorch and NLP.',
        compensation: { compensationTierSummary: '₹20–30 LPA' },
      },
    ],
  });

  const result = await fetchAshbyBoard('acme', { fetchImpl, companyName: 'Acme' });

  const listing = result.listings[0]!;
  assert.equal(listing.sourceJobId, 'ashby-9');
  assert.equal(listing.workModeHint, 'REMOTE');
  assert.equal(listing.opportunityTypeHint, 'FULL_TIME');
  assert.equal(listing.compensationText, '₹20–30 LPA');
  assert.equal(listing.postedAt?.toISOString(), '2026-12-08T00:00:00.000Z');
  assert.equal(listing.description, 'PyTorch and NLP.');
});

test('Arbeitnow converts Unix seconds and the remote flag', async () => {
  const fetchImpl = fakeFetch({
    data: [
      {
        slug: 'qa-engineer-zoho',
        title: 'QA Engineer',
        company_name: 'Zoho',
        description: '<p>Manual testing and Selenium.</p>',
        remote: true,
        url: 'https://www.arbeitnow.com/view/qa-engineer-zoho',
        location: 'India',
        created_at: 1_765_000_000,
        job_types: ['full_time'],
      },
    ],
  });

  const result = await fetchArbeitnowBoard('global', { fetchImpl });

  const listing = result.listings[0]!;
  assert.equal(listing.sourceJobId, 'qa-engineer-zoho');
  assert.equal(listing.workModeHint, 'REMOTE');
  assert.equal(listing.opportunityTypeHint, 'FULL_TIME');
  assert.equal(listing.postedAt?.toISOString(), new Date(1_765_000_000_000).toISOString());
  assert.equal(listing.description?.includes('<p>'), false);
});

test('Adzuna skips cleanly when the API keys are missing', async () => {
  const fetchImpl = (async () => {
    throw new Error('Adzuna must not be called without keys');
  }) as unknown as typeof fetch;

  const result = await fetchAdzunaBoard('in', { fetchImpl, appId: '', appKey: '' });

  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'ADZUNA_KEYS_MISSING');
  assert.deepEqual(result.listings, []);
  assert.deepEqual(result.liveSourceJobIds, []);
});

test('Adzuna parses results when keys are provided', async () => {
  const fetchImpl = fakeFetch({
    results: [
      {
        id: 5011,
        title: 'Data Analyst',
        company: { display_name: 'Meesho' },
        location: { display_name: 'Bengaluru, Karnataka' },
        redirect_url: 'https://www.adzuna.in/land/ad/5011?utm_source=api',
        created: '2026-12-06T09:00:00Z',
        description: 'SQL, Python and Power BI.',
        contract_time: 'full_time',
      },
    ],
  });

  const result = await fetchAdzunaBoard('in', { fetchImpl, appId: 'id', appKey: 'key' });

  const listing = result.listings[0]!;
  assert.equal(listing.sourceJobId, '5011');
  assert.equal(listing.companyName, 'Meesho');
  assert.equal(listing.opportunityTypeHint, 'FULL_TIME');
  assert.equal(listing.postedAt?.toISOString(), '2026-12-06T09:00:00.000Z');
  assert.equal(result.skipped, false);
});

test('a failing source is isolated from a healthy one', async () => {
  const goodFetch = fakeFetch({ jobs: [{ id: 1, title: 'Backend Engineer', absolute_url: 'https://x.test/1', location: { name: 'Pune' } }] });
  const badFetch = (async () => jsonResponse({ error: 'boom' }, 500)) as unknown as typeof fetch;

  const [good, bad] = await Promise.allSettled([
    fetchGreenhouseBoard('good', { fetchImpl: goodFetch, companyName: 'Good' }),
    fetchGreenhouseBoard('bad', { fetchImpl: badFetch, companyName: 'Bad' }),
  ]);

  assert.equal(good.status, 'fulfilled');
  assert.equal(bad.status, 'rejected');
  if (good.status === 'fulfilled') {
    assert.equal(good.value.listings.length, 1);
  }
});

test('connectors stop waiting after the timeout', async () => {
  const hangingFetch = ((_url: string, init?: RequestInit) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    })) as unknown as typeof fetch;

  await assert.rejects(() =>
    fetchGreenhouseBoard('slow', { fetchImpl: hangingFetch, timeoutMs: 20 }),
  );
});

test('registry knows every seeded board and ATS beats aggregator', () => {
  for (const board of DEFAULT_BOARDS) {
    assert.ok(companyNameForBoard(board.source, board.boardIdentifier).length > 0);
  }
  assert.equal(companyNameForBoard('GREENHOUSE', 'razorpay'), 'Razorpay');
  assert.equal(companyNameForBoard('GREENHOUSE', 'unknown-board'), 'Unknown Board');
  assert.ok(sourcePriority('GREENHOUSE') > sourcePriority('ADZUNA'));
  assert.equal(sourcePriority('GREENHOUSE'), sourcePriority('LEVER'));
});
