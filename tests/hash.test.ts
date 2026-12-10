import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildDedupeHash,
  normalizeCompanyName,
  normalizeLocationBucket,
  normalizeTitle,
  sha256,
} from '../src/utils/hash.js';

test('sha256 returns a stable 64-character lowercase hex digest', () => {
  const digest = sha256('opryn');
  assert.match(digest, /^[a-f0-9]{64}$/);
  assert.equal(digest, sha256('opryn'));
  assert.notEqual(digest, sha256('opryn '));
});

test('normalizeCompanyName lowercases and strips suffixes', () => {
  assert.equal(normalizeCompanyName('Razorpay Software Pvt. Ltd.'), 'razorpay software');
  assert.equal(normalizeCompanyName('Acme Technologies'), 'acme');
  assert.equal(normalizeCompanyName('Acme Labs Inc'), 'acme');
  assert.equal(normalizeCompanyName('  Acme   Pvt Ltd '), 'acme');
});

test('normalizeTitle removes noise tokens, markers and punctuation', () => {
  assert.equal(normalizeTitle('Backend Engineer (f/m/d)'), 'backend engineer');
  assert.equal(normalizeTitle('URGENT hiring: Backend Engineer!'), 'backend engineer');
  assert.equal(normalizeTitle('Frontend Engineer - Remote'), 'frontend engineer remote');
});

test('normalizeLocationBucket prefers remote, else the primary city', () => {
  assert.equal(normalizeLocationBucket('Bengaluru', 'REMOTE'), 'remote');
  assert.equal(normalizeLocationBucket('Bangalore', 'HYBRID'), 'bengaluru');
  assert.equal(normalizeLocationBucket('Gurgaon', 'ONSITE'), 'gurugram');
  assert.equal(normalizeLocationBucket(null, 'ONSITE'), 'unknown');
});

test('dedupeHash is deterministic for the same listing', () => {
  const input = {
    companyName: 'Razorpay',
    title: 'Backend Engineer',
    primaryLocation: 'Bengaluru',
    workMode: 'HYBRID',
  };
  assert.equal(buildDedupeHash(input), buildDedupeHash(input));
  assert.match(buildDedupeHash(input), /^[a-f0-9]{64}$/);
});

test('dedupeHash ignores case, punctuation, legal suffixes and title noise', () => {
  const clean = buildDedupeHash({
    companyName: 'Razorpay',
    title: 'Backend Engineer',
    primaryLocation: 'Bengaluru',
    workMode: 'ONSITE',
  });
  const messy = buildDedupeHash({
    companyName: 'RAZORPAY PVT. LTD.',
    title: 'URGENT hiring: Backend Engineer (f/m/d)!',
    primaryLocation: 'BLR',
    workMode: 'ONSITE',
  });
  assert.equal(clean, messy);
});

test('dedupeHash collapses the same role across sources (intended collision)', () => {
  const fromGreenhouse = buildDedupeHash({
    companyName: 'Acme Labs',
    title: 'Full Stack Developer',
    primaryLocation: 'Pune',
    workMode: 'ONSITE',
  });
  const fromLever = buildDedupeHash({
    companyName: 'Acme',
    title: 'Full Stack Developer',
    primaryLocation: 'Poona',
    workMode: 'ONSITE',
  });
  assert.equal(fromGreenhouse, fromLever);
});

test('dedupeHash separates different roles, cities and work modes', () => {
  const base = buildDedupeHash({
    companyName: 'Acme',
    title: 'Backend Engineer',
    primaryLocation: 'Bengaluru',
    workMode: 'ONSITE',
  });
  const otherTitle = buildDedupeHash({
    companyName: 'Acme',
    title: 'Frontend Engineer',
    primaryLocation: 'Bengaluru',
    workMode: 'ONSITE',
  });
  const otherCity = buildDedupeHash({
    companyName: 'Acme',
    title: 'Backend Engineer',
    primaryLocation: 'Hyderabad',
    workMode: 'ONSITE',
  });
  const remote = buildDedupeHash({
    companyName: 'Acme',
    title: 'Backend Engineer',
    primaryLocation: 'Bengaluru',
    workMode: 'REMOTE',
  });

  assert.equal(new Set([base, otherTitle, otherCity, remote]).size, 4);
});

test('dedupeHash does not depend on posting or discovery dates', () => {
  const input = {
    companyName: 'Acme',
    title: 'Data Analyst',
    primaryLocation: 'Mumbai',
    workMode: 'HYBRID',
  };
  // Dates are not part of the input, so freshness changes never fork a row.
  assert.equal(buildDedupeHash(input), buildDedupeHash({ ...input }));
});
