import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DIGEST_MAX_AGE_DAYS,
  DIGEST_MIN_SCORE,
  FRESHNESS_DECAY_DAYS,
  FRESHNESS_DECAY_PENALTY,
  MAX_SKILL_POINTS,
  MORE_MIN_SCORE,
  ROLE_POINTS_ADJACENT,
  ROLE_POINTS_EXACT,
  ageInDays,
  compareScored,
  decayPoints,
  freshnessPoints,
  freshnessReason,
  locationPoints,
  rolePoints,
  scoreOpportunity,
  scoreParts,
  skillPoints,
} from '../src/domain/matching/scoring.js';
import { FIXTURE_NOW, HOUR, makeOpportunity, makePreferences } from './helpers/matching.js';

/** Chunk 4.2 / 4.3 — 100-point scoring, decay and reasons. */

test('the point caps add up to exactly 100', () => {
  assert.equal(ROLE_POINTS_EXACT + MAX_SKILL_POINTS + 15 + 10, 100);
  assert.equal(ROLE_POINTS_ADJACENT, 12);
  assert.equal(DIGEST_MIN_SCORE, 45);
  assert.equal(MORE_MIN_SCORE, 40);
});

test('role points: exact, adjacent and unrelated', () => {
  assert.equal(rolePoints('BACKEND', ['BACKEND']), 32);
  assert.equal(rolePoints('BACKEND', ['FULLSTACK']), 12);
  assert.equal(rolePoints('FRONTEND', ['FULLSTACK']), 12);
  assert.equal(rolePoints('BACKEND', ['DESIGN_PRODUCT']), 0);
});

test('skill points follow the documented formula', () => {
  // M = 3, R = 4 -> (3 / 4) * 33 + 3 * 2 = 30.75
  assert.equal(skillPoints(['react', 'typescript', 'nodejs'], ['react', 'typescript', 'nodejs', 'postgresql']), 30.75);
  // M = R = 5 -> 33 + 10 = 43 (cap)
  assert.equal(skillPoints(['a', 'b', 'c', 'd', 'e'], ['a', 'b', 'c', 'd', 'e']), 43);
  assert.equal(skillPoints([], ['a', 'b']), 0);
  assert.equal(skillPoints(['a'], []), 0);
  // A big overlap stays capped.
  assert.equal(
    skillPoints(['a', 'b', 'c', 'd', 'e', 'f', 'g'], ['a', 'b', 'c', 'd', 'e', 'f', 'g']),
    43,
  );
});

test('freshness points follow the four buckets', () => {
  assert.equal(freshnessPoints(0), 15);
  assert.equal(freshnessPoints(24), 15);
  assert.equal(freshnessPoints(24.1), 11);
  assert.equal(freshnessPoints(72), 11);
  assert.equal(freshnessPoints(72.1), 6);
  assert.equal(freshnessPoints(168), 6);
  assert.equal(freshnessPoints(168.1), 0);
});

test('location points: 10 for an exact fit, 6 for a fallback, 0 for none', () => {
  const preferences = makePreferences({
    workModes: ['HYBRID'],
    preferredCities: ['Bengaluru'],
  });

  assert.equal(locationPoints(makeOpportunity({ workMode: 'HYBRID', locations: ['Bengaluru'] }), preferences), 10);
  assert.equal(locationPoints(makeOpportunity({ workMode: 'HYBRID', locations: ['Pune'] }), preferences), 6);
  assert.equal(locationPoints(makeOpportunity({ workMode: 'ONSITE', locations: ['Mumbai'] }), preferences), 0);

  const remote = makePreferences({ workModes: ['REMOTE'], preferredCities: ['Remote'] });
  assert.equal(locationPoints(makeOpportunity({ workMode: 'REMOTE', locations: ['Remote'] }), remote), 10);
});

test('a perfect fit scores exactly 100', () => {
  const skills = ['nodejs', 'postgresql', 'redis', 'docker', 'aws'];
  const preferences = makePreferences({ skills });
  const opportunity = makeOpportunity({
    workMode: 'ONSITE',
    locations: ['Bengaluru'],
    skills,
    postedAt: new Date(FIXTURE_NOW.getTime() - 6 * HOUR),
  });

  const parts = scoreParts(opportunity, preferences, FIXTURE_NOW);
  assert.equal(parts.breakdown.role, 32);
  assert.equal(parts.breakdown.skills, 43);
  assert.equal(parts.breakdown.freshness, 15);
  assert.equal(parts.breakdown.location, 10);
  assert.equal(parts.breakdown.decay, 0);
  assert.equal(parts.score, 100);
});

test('listings older than 14 days lose extra ranking points', () => {
  assert.equal(FRESHNESS_DECAY_DAYS, 14);
  assert.equal(FRESHNESS_DECAY_PENALTY, 10);
  assert.equal(decayPoints(13 * 24), 0);
  assert.equal(decayPoints(14 * 24), 0);
  assert.equal(decayPoints(15 * 24), 10);

  const preferences = makePreferences();
  const young = makeOpportunity({ postedAt: new Date(FIXTURE_NOW.getTime() - 13 * 24 * HOUR) });
  const old = makeOpportunity({ postedAt: new Date(FIXTURE_NOW.getTime() - 15 * 24 * HOUR) });

  const youngScore = scoreParts(young, preferences, FIXTURE_NOW).score;
  const oldScore = scoreParts(old, preferences, FIXTURE_NOW).score;
  assert.equal(youngScore - oldScore, 10);
});

test('digest cutoff is 21 days and uses postedAt ?? discoveredAt', () => {
  assert.equal(DIGEST_MAX_AGE_DAYS, 21);

  const posted = makeOpportunity({ postedAt: new Date(FIXTURE_NOW.getTime() - 22 * 24 * HOUR) });
  const spotted = makeOpportunity({
    postedAt: null,
    discoveredAt: new Date(FIXTURE_NOW.getTime() - 22 * 24 * HOUR),
  });

  assert.equal(ageInDays(posted, FIXTURE_NOW), 22);
  assert.equal(ageInDays(spotted, FIXTURE_NOW), 22);
});

test('matchReasons names the strongest factors only', () => {
  const preferences = makePreferences();
  const opportunity = makeOpportunity({
    roleCategory: 'BACKEND',
    workMode: 'ONSITE',
    locations: ['Bengaluru'],
    skills: ['nodejs', 'postgresql', 'redis', 'docker'],
    postedAt: new Date(FIXTURE_NOW.getTime() - 6 * HOUR),
  });

  const scored = scoreOpportunity(opportunity, preferences, FIXTURE_NOW);

  assert.ok(scored.matchReasons.length >= 2);
  assert.ok(scored.matchReasons.length <= 3);
  assert.ok(scored.matchReasons.some((reason) => reason.startsWith('Matches ')));
  assert.ok(scored.matchReasons.includes('Matches your Backend preference'));
  assert.ok(scored.matchReasons.includes('Posted 6h ago'));
  assert.equal(scored.matchReasons.length, 3);
});

test('matchReasons can explain the location alone', () => {
  const preferences = makePreferences({ preferredRoles: [], skills: [] });
  const scored = scoreOpportunity(
    makeOpportunity({ workMode: 'HYBRID', locations: ['Bengaluru'] }),
    preferences,
    FIXTURE_NOW,
  );

  assert.ok(scored.matchReasons.some((reason) => reason.startsWith('Hybrid in Bengaluru')));
});

test('matchReasons never invent a posting date', () => {
  const scored = scoreOpportunity(
    makeOpportunity({ postedAt: null, discoveredAt: new Date(FIXTURE_NOW.getTime() - 2 * HOUR) }),
    makePreferences(),
    FIXTURE_NOW,
  );

  assert.ok(!scored.matchReasons.some((reason) => reason.startsWith('Posted')));
  assert.ok(scored.matchReasons.includes('Spotted 2h ago'));
  assert.equal(freshnessReason({ postedAt: null }, 2), 'Spotted 2h ago');
  assert.equal(freshnessReason({ postedAt: null }, 21), 'Spotted 21h ago');
  assert.equal(freshnessReason({ postedAt: null }, 0.5), 'Spotted today');
  assert.equal(freshnessReason({ postedAt: null }, 50), 'Spotted 2d ago');
  assert.equal(freshnessReason({ postedAt: FIXTURE_NOW }, 0.5), 'Posted today');
  assert.equal(freshnessReason({ postedAt: FIXTURE_NOW }, 30), 'Posted 1d ago');
});

test('remote listings explain the work mode as a reason', () => {
  const preferences = makePreferences({
    opportunityTypes: ['INTERNSHIP'],
    workModes: ['REMOTE'],
    preferredCities: ['Remote'],
    experienceLevel: 'INTERN',
  });
  const scored = scoreOpportunity(
    makeOpportunity({
      opportunityType: 'INTERNSHIP',
      workMode: 'REMOTE',
      locations: ['Remote'],
      experienceLevel: 'INTERN',
      skills: ['react'],
      postedAt: null,
    }),
    preferences,
    FIXTURE_NOW,
  );

  assert.ok(scored.matchReasons.includes('Remote internship'));
});

test('sorting is score desc, then discoveredAt desc, then id', () => {
  const base = makePreferences();

  const high = scoreOpportunity(makeOpportunity({ id: 'zz' }), base, FIXTURE_NOW);
  const low = scoreOpportunity(makeOpportunity({ id: 'aa', skills: [] }), base, FIXTURE_NOW);
  const sorted = [low, high].sort(compareScored);
  assert.equal(sorted[0]?.opportunity.id, 'zz');

  // Equal scores: the newer discovery wins.
  const older = scoreOpportunity(
    makeOpportunity({ id: 'a', discoveredAt: new Date(FIXTURE_NOW.getTime() - HOUR) }),
    base,
    FIXTURE_NOW,
  );
  const newer = scoreOpportunity(makeOpportunity({ id: 'b', discoveredAt: FIXTURE_NOW }), base, FIXTURE_NOW);
  assert.equal(older.score, newer.score);
  assert.equal([older, newer].sort(compareScored)[0]?.opportunity.id, 'b');

  // Still a tie: the smaller id wins.
  const alpha = scoreOpportunity(makeOpportunity({ id: 'aaa', discoveredAt: FIXTURE_NOW }), base, FIXTURE_NOW);
  const beta = scoreOpportunity(makeOpportunity({ id: 'bbb', discoveredAt: FIXTURE_NOW }), base, FIXTURE_NOW);
  assert.equal([beta, alpha].sort(compareScored)[0]?.opportunity.id, 'aaa');
});
