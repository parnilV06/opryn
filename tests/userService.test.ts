import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { prisma } from '../src/db/client.js';
import {
  deleteUserByTelegramId,
  findUserByTelegramId,
  getOrCreateUser,
  toUserProfile,
  togglePauseStatus,
  updateOnboardingStep,
  updatePreferences,
} from '../src/domain/users/userService.js';

/**
 * These tests use the local Postgres from docker-compose and always remove the
 * rows they create, so the database holds no test users afterwards.
 */

const TELEGRAM_ID_BASE = 9_000_000_000_000n;
const CHAT_ID_OFFSET = 1_000_000n;
let userCounter = 0;

function nextTelegramId(): bigint {
  userCounter += 1;
  return TELEGRAM_ID_BASE + BigInt(userCounter);
}

async function cleanupUser(telegramId: bigint): Promise<void> {
  await prisma.user.deleteMany({ where: { telegramId } });
}

after(async () => {
  await prisma.$disconnect();
});

test('getOrCreateUser creates an onboarding profile with defaults', async () => {
  const telegramId = nextTelegramId();

  try {
    const user = await getOrCreateUser({
      telegramId,
      chatId: telegramId + CHAT_ID_OFFSET,
      firstName: 'Asha',
      username: 'asha',
    });

    assert.equal(user.status, 'ONBOARDING');
    assert.equal(user.onboardingStep, 'STATUS');
    assert.equal(user.digestHourIst, 9);
    assert.equal(user.careerStage, null);
    assert.equal(user.experienceLevel, null);
    assert.deepEqual(user.opportunityTypes, []);
    assert.deepEqual(user.preferredRoles, []);
    assert.deepEqual(user.skills, []);
    assert.deepEqual(user.workModes, []);
    assert.deepEqual(user.preferredCities, []);

    const profile = toUserProfile(user);
    assert.doesNotThrow(() => JSON.stringify(profile));
  } finally {
    await cleanupUser(telegramId);
  }
});

test('getOrCreateUser keeps the same row and refreshes names and chat id', async () => {
  const telegramId = nextTelegramId();

  try {
    const first = await getOrCreateUser({
      telegramId,
      chatId: telegramId + CHAT_ID_OFFSET,
      firstName: 'Asha',
      username: 'asha',
    });

    await updatePreferences(telegramId, {
      status: 'ACTIVE',
      careerStage: 'STUDENT',
      experienceLevel: 'INTERN',
      opportunityTypes: ['INTERNSHIP'],
      preferredRoles: ['FRONTEND'],
      skills: ['react'],
      workModes: ['REMOTE'],
      preferredCities: ['Remote'],
    });

    const second = await getOrCreateUser({
      telegramId,
      chatId: telegramId + CHAT_ID_OFFSET + 1n,
      firstName: 'Asha R',
      username: 'asha_r',
    });

    assert.equal(second.id, first.id);
    assert.equal(second.chatId, telegramId + CHAT_ID_OFFSET + 1n);
    assert.equal(second.firstName, 'Asha R');
    assert.equal(second.username, 'asha_r');
    assert.equal(second.status, 'ACTIVE');
    assert.deepEqual(second.skills, ['react']);
    assert.deepEqual(second.opportunityTypes, ['INTERNSHIP']);
  } finally {
    await cleanupUser(telegramId);
  }
});

test('updatePreferences changes only the fields it receives', async () => {
  const telegramId = nextTelegramId();

  try {
    await getOrCreateUser({ telegramId, chatId: telegramId + CHAT_ID_OFFSET });
    await updatePreferences(telegramId, {
      preferredRoles: ['BACKEND'],
      skills: ['nodejs', 'typescript'],
      workModes: ['HYBRID'],
      preferredCities: ['Bengaluru'],
      digestHourIst: 14,
    });

    await updatePreferences(telegramId, { digestHourIst: 19 });

    const user = await findUserByTelegramId(telegramId);
    assert.ok(user !== null);
    assert.equal(user.digestHourIst, 19);
    assert.deepEqual(user.preferredRoles, ['BACKEND']);
    assert.deepEqual(user.skills, ['nodejs', 'typescript']);
    assert.deepEqual(user.workModes, ['HYBRID']);
    assert.deepEqual(user.preferredCities, ['Bengaluru']);
  } finally {
    await cleanupUser(telegramId);
  }
});

test('onboarding step, completion and pause status persist', async () => {
  const telegramId = nextTelegramId();

  try {
    await getOrCreateUser({ telegramId, chatId: telegramId + CHAT_ID_OFFSET });

    const afterStep = await updateOnboardingStep(telegramId, 'SKILLS');
    assert.equal(afterStep.onboardingStep, 'SKILLS');

    const completed = await updatePreferences(telegramId, {
      status: 'ACTIVE',
      onboardingStep: null,
    });
    assert.equal(completed.status, 'ACTIVE');
    assert.equal(completed.onboardingStep, null);

    const paused = await togglePauseStatus(telegramId);
    assert.equal(paused?.status, 'PAUSED_USER');

    const resumed = await togglePauseStatus(telegramId);
    assert.equal(resumed?.status, 'ACTIVE');
  } finally {
    await cleanupUser(telegramId);
  }
});

test('togglePauseStatus leaves onboarding users alone', async () => {
  const telegramId = nextTelegramId();

  try {
    await getOrCreateUser({ telegramId, chatId: telegramId + CHAT_ID_OFFSET });
    const user = await togglePauseStatus(telegramId);
    assert.equal(user?.status, 'ONBOARDING');
  } finally {
    await cleanupUser(telegramId);
  }
});

test('deleting a user cascades to matches and keeps the opportunity', async () => {
  const telegramId = nextTelegramId();
  const suffix = randomUUID();
  let opportunityId: string | null = null;

  try {
    const user = await getOrCreateUser({
      telegramId,
      chatId: telegramId + CHAT_ID_OFFSET,
      firstName: 'Test',
    });

    const opportunity = await prisma.opportunity.create({
      data: {
        source: 'TEST',
        sourceJobId: `job-${suffix}`,
        dedupeHash: suffix,
        applyUrl: 'https://example.com/jobs/test',
        title: 'Backend Engineer',
        companyName: 'Example',
        companySlug: 'example',
        opportunityType: 'FULL_TIME',
        roleCategory: 'BACKEND',
        experienceLevel: 'FRESHER_0_1',
        workMode: 'REMOTE',
        locations: ['Remote'],
        skills: ['nodejs'],
      },
    });
    opportunityId = opportunity.id;

    await prisma.userOpportunityMatch.create({
      data: {
        userId: user.id,
        opportunityId: opportunity.id,
        score: 62,
        matchReasons: ['Matches Node.js'],
      },
    });

    assert.equal(await prisma.userOpportunityMatch.count({ where: { userId: user.id } }), 1);

    const deleted = await deleteUserByTelegramId(telegramId);
    assert.equal(deleted, true);
    assert.equal(await findUserByTelegramId(telegramId), null);
    assert.equal(await prisma.userOpportunityMatch.count({ where: { userId: user.id } }), 0);
    assert.equal(await prisma.opportunity.count({ where: { id: opportunity.id } }), 1);
  } finally {
    await cleanupUser(telegramId);
    if (opportunityId !== null) {
      await prisma.opportunity.deleteMany({ where: { id: opportunityId } });
    }
  }
});

test('deleteUserByTelegramId reports a missing user', async () => {
  const telegramId = nextTelegramId();
  assert.equal(await deleteUserByTelegramId(telegramId), false);
});
