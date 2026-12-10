import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assessLocation,
  CanonicalOpportunitySchema,
  inferOpportunityType,
  inferRoleCategory,
  isTooOld,
  normalizeListing,
  stripTrackingParams,
} from '../src/ingestion/normalizer.js';
import type { RawListing } from '../src/ingestion/connectors/types.js';

const NOW = new Date('2026-12-10T10:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

function listing(overrides: Partial<RawListing> = {}): RawListing {
  return {
    sourceJobId: 'job-1',
    applyUrl: 'https://boards.greenhouse.io/acme/jobs/1',
    title: 'Frontend Engineer',
    companyName: 'Acme Technologies Pvt Ltd',
    locations: ['Bengaluru, India'],
    workModeHint: null,
    opportunityTypeHint: null,
    department: 'Engineering',
    compensationText: null,
    description: 'We build with React, TypeScript and PostgreSQL.',
    postedAt: null,
    ...overrides,
  };
}

test('stripTrackingParams removes UTM and tracking keys', () => {
  const cleaned = stripTrackingParams(
    'https://boards.greenhouse.io/acme/jobs/1?utm_source=telegram&utm_medium=chat&gh_src=abc&job=1#apply',
  );
  assert.ok(cleaned !== null);
  assert.equal(cleaned, 'https://boards.greenhouse.io/acme/jobs/1?job=1');
  assert.equal(stripTrackingParams('not-a-url'), null);
  assert.equal(stripTrackingParams('ftp://example.com/job'), null);
  assert.equal(stripTrackingParams(''), null);
});

test('location gate accepts Indian cities and global remote roles', () => {
  const india = assessLocation({ locations: ['Bangalore, India'] });
  assert.equal(india.eligible, true);
  assert.equal(india.isIndiaEligible, true);
  assert.deepEqual(india.locations, ['Bengaluru']);

  const remote = assessLocation({ locations: ['Remote'] });
  assert.equal(remote.eligible, true);
  assert.deepEqual(remote.locations, ['Remote']);
  assert.equal(remote.workMode, 'REMOTE');

  const hybrid = assessLocation({ locations: ['Hybrid - Pune'] });
  assert.equal(hybrid.eligible, true);
  assert.equal(hybrid.workMode, 'HYBRID');
});

test('location gate rejects US-only and EU-only remote roles', () => {
  const us = assessLocation({ locations: ['Remote - United States'] });
  assert.equal(us.eligible, false);
  assert.equal(us.verdict, 'REMOTE_REGION_RESTRICTED');

  const eu = assessLocation({ locations: ['Remote (EU only)'] });
  assert.equal(eu.eligible, false);

  const uk = assessLocation({ locations: ['Remote, UK'] });
  assert.equal(uk.eligible, false);

  const onsite = assessLocation({ locations: ['San Francisco, CA'] });
  assert.equal(onsite.eligible, false);
  assert.equal(onsite.verdict, 'OUTSIDE_INDIA');
});

test('domain gate rejects non-tech roles', () => {
  assert.equal(inferRoleCategory('Frontend Engineer'), 'FRONTEND');
  assert.equal(inferRoleCategory('Product Designer'), 'DESIGN_PRODUCT');
  assert.equal(inferRoleCategory('Machine Learning Engineer'), 'DATA_AI');
  assert.equal(inferRoleCategory('Sales Manager'), null);

  const result = normalizeListing(
    listing({ title: 'Sales Manager', department: 'Sales', description: 'Sell our product.' }),
    'GREENHOUSE',
    { now: NOW },
  );
  assert.equal(result.ok, false);
  assert.equal(result.ok === false && result.reason, 'DOMAIN_NOT_ELIGIBLE');
});

test('age gate rejects listings older than 30 days', () => {
  const old = normalizeListing(
    listing({ postedAt: new Date(NOW.getTime() - 40 * DAY_MS) }),
    'GREENHOUSE',
    { now: NOW },
  );
  assert.equal(old.ok, false);
  assert.equal(old.ok === false && old.reason, 'TOO_OLD');

  const fresh = normalizeListing(
    listing({ postedAt: new Date(NOW.getTime() - 20 * DAY_MS) }),
    'GREENHOUSE',
    { now: NOW },
  );
  assert.equal(fresh.ok, true);

  assert.equal(isTooOld(null, NOW), false);
  assert.equal(isTooOld(new Date(NOW.getTime() - 31 * DAY_MS), NOW), true);
});

test('postedAt stays null when the source gives no date', () => {
  const result = normalizeListing(listing({ postedAt: null }), 'GREENHOUSE', { now: NOW });
  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }

  assert.equal(result.opportunity.postedAt, null);
  assert.equal(result.opportunity.discoveredAt.toISOString(), NOW.toISOString());
  assert.equal(result.opportunity.lastVerifiedAt.toISOString(), NOW.toISOString());
  assert.equal(result.opportunity.isActive, true);
});

test('normalizer builds a full canonical opportunity', () => {
  const result = normalizeListing(
    listing({
      title: 'Backend Engineering Intern',
      description: 'Work with Node.js, PostgreSQL and Redis. 0 years experience needed.',
      locations: ['Bengaluru'],
      opportunityTypeHint: 'INTERNSHIP',
      compensationText: '₹40,000/mo',
      postedAt: new Date(NOW.getTime() - 5 * 60 * 60 * 1000),
    }),
    'GREENHOUSE',
    { now: NOW },
  );

  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }

  const opportunity = result.opportunity;
  assert.equal(opportunity.source, 'GREENHOUSE');
  assert.equal(opportunity.roleCategory, 'BACKEND');
  assert.equal(opportunity.opportunityType, 'INTERNSHIP');
  assert.equal(opportunity.experienceLevel, 'INTERN');
  assert.equal(opportunity.workMode, 'ONSITE');
  assert.equal(opportunity.companySlug, 'acmetechnologiespvtltd');
  assert.equal(opportunity.compensationText, '₹40,000/mo');
  assert.equal(opportunity.minYearsExp, 0);
  assert.ok(opportunity.skills.includes('nodejs'));
  assert.ok(opportunity.skills.includes('postgresql'));
  assert.equal(opportunity.dedupeHash.length, 64);
  assert.doesNotThrow(() => CanonicalOpportunitySchema.parse(opportunity));
});

test('normalizer extracts skills from title and description only on word boundaries', () => {
  const result = normalizeListing(
    listing({
      title: 'React Developer',
      description: 'Good communication skills. We use React and Go.',
    }),
    'LEVER',
    { now: NOW },
  );

  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }

  assert.deepEqual(result.opportunity.skills.slice(0, 2), ['react', 'go']);
  assert.equal(result.opportunity.skills.includes('c'), false);
});

test('canonical schema is strict about unknown fields', () => {
  const result = normalizeListing(listing(), 'GREENHOUSE', { now: NOW });
  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }

  const parsed = CanonicalOpportunitySchema.safeParse({
    ...result.opportunity,
    unexpected: true,
  });
  assert.equal(parsed.success, false);
});

test('inferOpportunityType prefers title keywords', () => {
  assert.equal(inferOpportunityType('Frontend Intern'), 'INTERNSHIP');
  assert.equal(inferOpportunityType('Designer (Part-Time)'), 'PART_TIME');
  assert.equal(inferOpportunityType('Backend Engineer', 'This is a contract role'), 'CONTRACT');
  assert.equal(inferOpportunityType('Backend Engineer'), 'FULL_TIME');
});
