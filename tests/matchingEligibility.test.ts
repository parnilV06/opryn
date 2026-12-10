import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ENTRY_LEVEL_MAX_YEARS,
  buildEligibilityWhere,
  checkEligibility,
  cityMatches,
  isRemoteOnly,
  passesExperienceCeiling,
  passesWorkModeAndCity,
} from '../src/domain/matching/eligibility.js';
import { makeOpportunity, makePreferences } from './helpers/matching.js';

/** Chunk 4.1 — hard eligibility gates. */

test('gate 1: inactive and non-India listings are excluded', () => {
  const preferences = makePreferences();

  assert.equal(
    checkEligibility(makeOpportunity({ isActive: false }), preferences),
    'INACTIVE',
  );
  assert.equal(
    checkEligibility(makeOpportunity({ isIndiaEligible: false }), preferences),
    'NOT_INDIA_ELIGIBLE',
  );
  assert.equal(checkEligibility(makeOpportunity(), preferences), null);
});

test('gate 3: only preferred opportunity types pass', () => {
  const preferences = makePreferences({ opportunityTypes: ['INTERNSHIP'] });

  assert.equal(
    checkEligibility(makeOpportunity({ opportunityType: 'FULL_TIME' }), preferences),
    'TYPE_NOT_PREFERRED',
  );
  assert.equal(
    checkEligibility(makeOpportunity({ opportunityType: 'INTERNSHIP' }), preferences),
    null,
  );
});

test('gate 4: interns and freshers never see senior roles', () => {
  assert.equal(ENTRY_LEVEL_MAX_YEARS, 2);

  for (const level of ['INTERN', 'FRESHER_0_1'] as const) {
    assert.equal(
      passesExperienceCeiling(makeOpportunity({ title: 'Senior Backend Engineer' }), level),
      false,
    );
    assert.equal(
      passesExperienceCeiling(makeOpportunity({ title: 'Staff Engineer' }), level),
      false,
    );
    assert.equal(
      passesExperienceCeiling(makeOpportunity({ title: 'Engineering Manager' }), level),
      false,
    );
    assert.equal(
      passesExperienceCeiling(makeOpportunity({ minYearsExp: 2 }), level),
      false,
    );
    assert.equal(
      passesExperienceCeiling(makeOpportunity({ experienceLevel: 'MID_3_PLUS' }), level),
      false,
    );
    assert.equal(
      passesExperienceCeiling(makeOpportunity({ minYearsExp: 1 }), level),
      true,
    );
  }

  // Experienced users keep senior roles.
  assert.equal(
    passesExperienceCeiling(makeOpportunity({ title: 'Senior Backend Engineer' }), 'JUNIOR_1_3'),
    true,
  );
});

test('gate 4 matches senior words on word boundaries only', () => {
  assert.equal(
    passesExperienceCeiling(makeOpportunity({ title: 'Leadership Program Intern' }), 'INTERN'),
    true,
  );
  assert.equal(
    passesExperienceCeiling(makeOpportunity({ title: 'Team Lead (Internship)' }), 'INTERN'),
    false,
  );
});

test('gate 5a: remote-only users never see on-site or hybrid roles', () => {
  const preferences = makePreferences({ workModes: ['REMOTE'], preferredCities: ['Remote'] });
  assert.equal(isRemoteOnly(preferences), true);

  assert.equal(
    checkEligibility(makeOpportunity({ workMode: 'ONSITE' }), preferences),
    'WORK_MODE',
  );
  assert.equal(
    checkEligibility(makeOpportunity({ workMode: 'HYBRID' }), preferences),
    'WORK_MODE',
  );
  assert.equal(
    checkEligibility(makeOpportunity({ workMode: 'REMOTE', locations: ['Remote'] }), preferences),
    null,
  );
});

test('gate 5b: on-site and hybrid roles must match a preferred city', () => {
  const preferences = makePreferences({ preferredCities: ['Bengaluru', 'Hyderabad'] });

  assert.equal(cityMatches(makeOpportunity({ locations: ['Bengaluru'] }), preferences), true);
  assert.equal(cityMatches(makeOpportunity({ locations: ['Hyderabad'] }), preferences), true);
  assert.equal(cityMatches(makeOpportunity({ locations: ['Chennai'] }), preferences), false);
  assert.equal(
    passesWorkModeAndCity(makeOpportunity({ workMode: 'ONSITE', locations: ['Chennai'] }), preferences),
    false,
  );
  assert.equal(
    passesWorkModeAndCity(makeOpportunity({ workMode: 'REMOTE', locations: ['Remote'] }), preferences),
    true,
  );
});

test('gate 5b: Any India City accepts every Indian city', () => {
  const preferences = makePreferences({ preferredCities: ['Any India City'] });

  assert.equal(cityMatches(makeOpportunity({ locations: ['Pune'] }), preferences), true);
  assert.equal(cityMatches(makeOpportunity({ locations: ['Chennai'] }), preferences), true);
  assert.equal(cityMatches(makeOpportunity({ locations: [] }), preferences), false);
});

test('the Prisma gate excludes seen listings and caps experience', () => {
  const where = buildEligibilityWhere(makePreferences({ experienceLevel: 'INTERN' }), 'user-1');

  assert.equal(where.isActive, true);
  assert.equal(where.isIndiaEligible, true);
  assert.deepEqual(where.opportunityType, { in: ['FULL_TIME'] });
  assert.deepEqual(where.matches, { none: { userId: 'user-1' } });
  assert.deepEqual(where.experienceLevel, { not: 'MID_3_PLUS' });
  assert.ok(Array.isArray(where.AND));

  const experienced = buildEligibilityWhere(makePreferences(), 'user-1');
  assert.equal(experienced.experienceLevel, undefined);
  assert.equal(experienced.AND, undefined);
});
