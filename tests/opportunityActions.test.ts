import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { MatchAction } from '@prisma/client';
import { prisma } from '../src/db/client.js';
import {
  dismissMatch,
  findMatchByUserAndOpportunity,
  getAppliedMatches,
  getSavedMatches,
  markMatchApplied,
  saveMatch,
  unsaveMatch,
} from '../src/domain/opportunities/opportunityService.js';

/**
 * Phase 5 match actions against local Postgres.
 * Every user created here is deleted in `finally`, so the seeded catalog and
 * the dev user are untouched after the run.
 */

const TELEGRAM_BASE = 9_300_000_000_000n;
let counter = 0;
const createdUserIds: string[] = [];

async function createUser(): Promise<{ id: string; telegramId: bigint }> {
  counter += 1;
  const telegramId = TELEGRAM_BASE + BigInt(counter);
  const user = await prisma.user.create({
    data: {
      telegramId,
      chatId: telegramId,
      firstName: `phase5-${String(counter)}`,
      status: 'ACTIVE',
      onboardingStep: null,
    },
  });
  createdUserIds.push(user.id);
  return { id: user.id, telegramId };
}

async function seededOpportunityIds(take: number): Promise<string[]> {
  const rows = await prisma.opportunity.findMany({
    where: { isActive: true },
    orderBy: { id: 'asc' },
    take,
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

async function createMatch(
  userId: string,
  opportunityId: string,
  action: MatchAction = 'UNSEEN',
): Promise<void> {
  await prisma.userOpportunityMatch.create({
    data: { userId, opportunityId, score: 60, matchReasons: ['phase 5 test'], action },
  });
}

async function cleanup(): Promise<void> {
  if (createdUserIds.length === 0) {
    return;
  }
  await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  createdUserIds.length = 0;
}

after(async () => {
  await cleanup();
  await prisma.$disconnect();
});

test('save, unsave, apply and dismiss persist with actionUpdatedAt', async () => {
  try {
    const user = await createUser();
    const [opportunityId] = await seededOpportunityIds(1);
    assert.ok(opportunityId !== undefined);
    await createMatch(user.id, opportunityId);

    const read = () =>
      prisma.userOpportunityMatch.findUnique({
        where: { userId_opportunityId: { userId: user.id, opportunityId } },
      });

    await saveMatch(user.id, opportunityId);
    let row = await read();
    assert.equal(row?.action, 'SAVED');
    assert.ok(row?.actionUpdatedAt instanceof Date);

    await unsaveMatch(user.id, opportunityId);
    row = await read();
    assert.equal(row?.action, 'DELIVERED');

    await markMatchApplied(user.id, opportunityId);
    row = await read();
    assert.equal(row?.action, 'APPLIED');

    await dismissMatch(user.id, opportunityId);
    row = await read();
    assert.equal(row?.action, 'DISMISSED');
    assert.ok(row?.actionUpdatedAt instanceof Date);
  } finally {
    await cleanup();
  }
});

test('a second user cannot mutate another user\'s match', async () => {
  try {
    const owner = await createUser();
    const intruder = await createUser();
    const [opportunityId] = await seededOpportunityIds(1);
    assert.ok(opportunityId !== undefined);
    await createMatch(owner.id, opportunityId);

    assert.equal(await findMatchByUserAndOpportunity(intruder.id, opportunityId), null);
    await assert.rejects(saveMatch(intruder.id, opportunityId));
    await assert.rejects(markMatchApplied(intruder.id, opportunityId));
    await assert.rejects(dismissMatch(intruder.id, opportunityId));

    const row = await prisma.userOpportunityMatch.findUnique({
      where: { userId_opportunityId: { userId: owner.id, opportunityId } },
    });
    assert.equal(row?.action, 'UNSEEN');
    assert.equal(row?.actionUpdatedAt, null);
  } finally {
    await cleanup();
  }
});

test('getSavedMatches paginates with page size and totals', async () => {
  try {
    const user = await createUser();
    const opportunityIds = await seededOpportunityIds(12);
    assert.equal(opportunityIds.length, 12);
    for (const opportunityId of opportunityIds) {
      await createMatch(user.id, opportunityId, 'SAVED');
    }

    const first = await getSavedMatches(user.id, 1, 5);
    assert.equal(first.items.length, 5);
    assert.equal(first.total, 12);
    assert.equal(first.page, 1);
    assert.equal(first.totalPages, 3);
    assert.ok(first.items.every((item) => item.opportunity.id.length === 36));

    const middle = await getSavedMatches(user.id, 2, 5);
    assert.equal(middle.items.length, 5);
    assert.equal(middle.page, 2);

    const last = await getSavedMatches(user.id, 3, 5);
    assert.equal(last.items.length, 2);
    assert.equal(last.totalPages, 3);

    const seen = new Set<string>();
    for (const item of [...first.items, ...middle.items, ...last.items]) {
      seen.add(item.opportunityId);
    }
    assert.equal(seen.size, 12, 'pages never repeat an item');
  } finally {
    await cleanup();
  }
});

test('getAppliedMatches paginates and never mixes in saved rows', async () => {
  try {
    const user = await createUser();
    const opportunityIds = await seededOpportunityIds(6);
    for (const [index, opportunityId] of opportunityIds.entries()) {
      await createMatch(user.id, opportunityId, index === 0 ? 'SAVED' : 'APPLIED');
    }

    const first = await getAppliedMatches(user.id, 1, 5);
    assert.equal(first.total, 5);
    assert.equal(first.items.length, 5);
    assert.equal(first.totalPages, 1);
    assert.ok(first.items.every((item) => item.action === 'APPLIED'));

    const second = await getAppliedMatches(user.id, 2, 5);
    assert.equal(second.items.length, 0);
    assert.equal(second.total, 5);
  } finally {
    await cleanup();
  }
});
