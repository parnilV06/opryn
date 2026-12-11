import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { ExperienceLevel, MatchAction, OpportunityType, WorkMode } from '@prisma/client';
import { prisma } from '../src/db/client.js';
import {
  getMatchesForUser,
  getMoreMatches,
  getTodayMatches,
  markMatchesDelivered,
  startOfIstDay,
} from '../src/domain/matching/matchingService.js';
import { ADJACENT_ROLES } from '../src/domain/matching/scoring.js';
import {
  TEST_COMPANIES,
  installTestCatalog,
  removeTestCatalog,
} from './fixtures/catalog.js';

/**
 * Chunks 4.4 / 4.5 — MatchingService against the fixture catalog.
 *
 * The live catalog changes every few hours, so each run inserts its own rows
 * (`tests/fixtures/catalog.ts`) and deletes them again. Where a live listing can
 * also pass a persona's gates, tests assert on role adjacency (docs/SPECS.MD §5)
 * instead of one company name.
 */

const TELEGRAM_BASE = 9_100_000_000_000n;
let counter = 0;
const createdUserIds: string[] = [];

interface Persona {
  careerStage: string;
  experienceLevel: ExperienceLevel;
  opportunityTypes: OpportunityType[];
  preferredRoles: string[];
  skills: string[];
  workModes: WorkMode[];
  preferredCities: string[];
}

async function createUser(persona: Persona): Promise<string> {
  counter += 1;
  const telegramId = TELEGRAM_BASE + BigInt(counter);
  const user = await prisma.user.create({
    data: {
      telegramId,
      chatId: telegramId,
      firstName: `persona-${String(counter)}`,
      status: 'ACTIVE',
      onboardingStep: null,
      ...persona,
    },
  });
  createdUserIds.push(user.id);
  return user.id;
}

async function cleanup(): Promise<void> {
  if (createdUserIds.length === 0) {
    return;
  }
  await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  createdUserIds.length = 0;
}

before(async () => {
  await installTestCatalog();
});

after(async () => {
  await cleanup();
  await removeTestCatalog();
  await prisma.$disconnect();
});

/** Roles that may appear next to a preferred role, per the scoring table. */
function allowedRoles(preferredRole: string): Set<string> {
  return new Set([preferredRole, ...(ADJACENT_ROLES[preferredRole] ?? [])]);
}

const PERSONA_STUDENT: Persona = {
  careerStage: 'STUDENT',
  experienceLevel: 'INTERN',
  opportunityTypes: ['INTERNSHIP'],
  preferredRoles: ['FRONTEND', 'FULLSTACK'],
  skills: ['react', 'typescript'],
  workModes: ['REMOTE'],
  preferredCities: ['Remote'],
};

const PERSONA_FRESHER: Persona = {
  careerStage: 'FRESHER',
  experienceLevel: 'FRESHER_0_1',
  opportunityTypes: ['INTERNSHIP', 'FULL_TIME'],
  preferredRoles: ['DATA_AI'],
  skills: ['python', 'sql', 'ml'],
  workModes: ['HYBRID'],
  preferredCities: ['Bengaluru', 'Hyderabad'],
};

const PERSONA_JUNIOR: Persona = {
  careerStage: 'EXPERIENCED',
  experienceLevel: 'JUNIOR_1_3',
  opportunityTypes: ['FULL_TIME', 'INTERNSHIP'],
  preferredRoles: ['BACKEND'],
  skills: ['nodejs', 'postgresql', 'redis', 'docker'],
  workModes: ['HYBRID', 'ONSITE'],
  preferredCities: ['Any India City'],
};

const PERSONA_DEVOPS: Persona = {
  careerStage: 'EXPERIENCED',
  experienceLevel: 'JUNIOR_1_3',
  opportunityTypes: ['FULL_TIME', 'PART_TIME'],
  preferredRoles: ['DEVOPS_CLOUD'],
  skills: ['aws', 'kubernetes', 'terraform'],
  workModes: ['REMOTE', 'HYBRID'],
  preferredCities: ['Any India City'],
};

const PERSONA_NICHE: Persona = {
  careerStage: 'STUDENT',
  experienceLevel: 'INTERN',
  opportunityTypes: ['PART_TIME'],
  preferredRoles: ['MOBILE'],
  skills: ['rust'],
  workModes: ['REMOTE'],
  preferredCities: ['Remote'],
};

test('IST day boundary starts at 18:30 UTC of the previous day', () => {
  assert.equal(
    startOfIstDay(new Date('2026-12-10T10:00:00.000Z')).toISOString(),
    '2026-12-09T18:30:00.000Z',
  );
  // 00:10 IST on 11 Dec is still 18:40 UTC on 10 Dec.
  assert.equal(
    startOfIstDay(new Date('2026-12-10T18:40:00.000Z')).toISOString(),
    '2026-12-10T18:30:00.000Z',
  );
});

test('persona 1: React student gets remote internships only', async () => {
  try {
    const userId = await createUser(PERSONA_STUDENT);
    const result = await getTodayMatches(userId);

    assert.equal(result.alreadyDeliveredToday, false);
    assert.ok(result.matches.length > 0);
    assert.ok(result.matches.length <= 5);

    for (const match of result.matches) {
      assert.equal(match.opportunity.opportunityType, 'INTERNSHIP');
      assert.equal(match.opportunity.workMode, 'REMOTE');
      assert.ok(match.score >= 45);
      assert.ok(match.matchId !== null);
      assert.ok(match.matchReasons.length >= 1);
      assert.ok(match.matchReasons.length <= 3);
    }

    assert.equal(result.matches[0]?.opportunity.companyName, TEST_COMPANIES.internLab);
    assert.ok(result.matches[0]!.score >= 45);
    assert.ok(result.matches[0]!.matchReasons.some((reason) => reason.startsWith('Matches ')));
  } finally {
    await cleanup();
  }
});

test('persona 2: Python fresher sees data roles and no senior roles', async () => {
  try {
    const userId = await createUser(PERSONA_FRESHER);
    const result = await getTodayMatches(userId);

    assert.ok(result.matches.length > 0);

    const allowed = allowedRoles('DATA_AI');
    for (const match of result.matches) {
      assert.equal(allowed.has(match.opportunity.roleCategory), true);
      assert.notEqual(match.opportunity.experienceLevel, 'MID_3_PLUS');
      assert.ok(match.score >= 45);
      assert.equal(/senior|staff|lead|principal|manager/i.test(match.opportunity.title), false);
    }

    const companies = result.matches.map((match) => match.opportunity.companyName);
    assert.equal(companies.includes(TEST_COMPANIES.dataLab), true, 'a data role still ranks');

    const titles = result.matches.map((match) => match.opportunity.title);
    assert.equal(titles.includes('Senior Data Scientist'), false, 'the senior data role stays out');
  } finally {
    await cleanup();
  }
});

test('persona 3: junior backend developer ranks the backend role first', async () => {
  try {
    const userId = await createUser(PERSONA_JUNIOR);
    const result = await getTodayMatches(userId);

    assert.ok(result.matches.length >= 2);

    const allowed = allowedRoles('BACKEND');
    for (const match of result.matches) {
      assert.equal(allowed.has(match.opportunity.roleCategory), true);
      assert.ok(match.score >= 45);
    }

    const backend = result.matches.filter(
      (match) => match.opportunity.roleCategory === 'BACKEND',
    );
    assert.equal(backend.length >= 1, true, 'at least one exact backend role ranks');
    assert.equal(
      backend.some((match) => match.opportunity.companyName === TEST_COMPANIES.backendLab),
      true,
    );

    const scores = result.matches.map((match) => match.score);
    assert.deepEqual([...scores].sort((a, b) => b - a), scores);
  } finally {
    await cleanup();
  }
});

test('persona 4: DevOps junior gets DevOps roles only above the threshold', async () => {
  try {
    const userId = await createUser(PERSONA_DEVOPS);
    const result = await getTodayMatches(userId);

    assert.ok(result.matches.length > 0);

    const allowed = allowedRoles('DEVOPS_CLOUD');
    for (const match of result.matches) {
      assert.ok(match.score >= 45);
      assert.equal(allowed.has(match.opportunity.roleCategory), true);
    }

    const devops = result.matches.filter(
      (match) => match.opportunity.roleCategory === 'DEVOPS_CLOUD',
    );
    assert.equal(
      devops.some((match) => match.opportunity.companyName === TEST_COMPANIES.cloudLab),
      true,
    );
  } finally {
    await cleanup();
  }
});

test('persona 5: a weak-fit user gets no padded digest and no senior roles', async () => {
  try {
    const userId = await createUser(PERSONA_NICHE);

    const today = await getTodayMatches(userId);
    assert.deepEqual(today.matches, []);
    assert.equal(today.alreadyDeliveredToday, false);

    const more = await getMoreMatches(userId);
    assert.deepEqual(more.matches, []);

    const stored = await prisma.userOpportunityMatch.count({ where: { userId } });
    assert.equal(stored, 0);
  } finally {
    await cleanup();
  }
});

test('getTodayMatches repeat-tap returns today\'s delivered matches', async () => {
  try {
    const userId = await createUser(PERSONA_STUDENT);

    const first = await getTodayMatches(userId);
    assert.equal(first.alreadyDeliveredToday, false);
    assert.ok(first.matches.length > 0);

    const matchIds = first.matches.map((match) => match.matchId).filter((id): id is string => id !== null);
    assert.equal(matchIds.length, first.matches.length);

    assert.equal(await markMatchesDelivered(matchIds), matchIds.length);
    assert.equal(await markMatchesDelivered(matchIds), 0);

    const second = await getTodayMatches(userId);
    assert.equal(second.alreadyDeliveredToday, true);
    assert.deepEqual(
      second.matches.map((match) => match.matchId).sort(),
      [...matchIds].sort(),
    );

    const rows = await prisma.userOpportunityMatch.findMany({ where: { userId } });
    assert.equal(rows.length, matchIds.length);
    assert.ok(rows.every((row) => row.action === ('DELIVERED' satisfies MatchAction)));
    assert.ok(rows.every((row) => row.deliveredAt !== null));
  } finally {
    await cleanup();
  }
});

test('getMoreMatches never repeats a listing and keeps its own threshold', async () => {
  try {
    const userId = await createUser(PERSONA_JUNIOR);

    const first = await getMoreMatches(userId);
    assert.ok(first.matches.length > 0);
    assert.ok(first.matches.length <= 3);
    for (const match of first.matches) {
      assert.ok(match.score >= 40);
    }

    const second = await getMoreMatches(userId);
    const firstIds = new Set(first.matches.map((match) => match.opportunity.id));
    for (const match of second.matches) {
      assert.equal(firstIds.has(match.opportunity.id), false);
    }

    // Persistence is idempotent: one row per (user, opportunity).
    const deliveredIds = first.matches.map((match) => match.matchId);
    const rows = await prisma.userOpportunityMatch.findMany({ where: { userId } });
    assert.equal(rows.length, new Set(deliveredIds).size + second.matches.length);
    assert.ok(rows.every((row) => row.action === 'UNSEEN'));
  } finally {
    await cleanup();
  }
});

test('matching handles missing users and empty preferences', async () => {
  assert.deepEqual(await getTodayMatches('00000000-0000-0000-0000-000000000000'), {
    matches: [],
    alreadyDeliveredToday: false,
  });

  try {
    const userId = await createUser({ ...PERSONA_JUNIOR, opportunityTypes: [] });
    const result = await getMatchesForUser(userId);
    assert.deepEqual(result.matches, []);
  } finally {
    await cleanup();
  }
});

test('every test user and its matches are gone', async () => {
  const users = await prisma.user.count({ where: { telegramId: { gte: TELEGRAM_BASE } } });
  assert.equal(users, 0);
});
