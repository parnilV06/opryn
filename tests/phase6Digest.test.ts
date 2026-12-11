import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { Job } from 'bullmq';
import { DelayedError } from 'bullmq';
import { GrammyError } from 'grammy';
import type { ExperienceLevel, OpportunityType, UserStatus, WorkMode } from '@prisma/client';
import { prisma } from '../src/db/client.js';
import {
  buildDigestMatches,
  digestJobId,
  hasDigestDeliveredToday,
  istDateKey,
  listEligibleUsersForSlot,
  type DigestUser,
} from '../src/domain/digests/digestService.js';
import { processPrepareDigest } from '../src/workers/jobs/prepareDigest.job.js';
import { processSendOutbound, type SendMessageFn } from '../src/workers/jobs/sendOutbound.job.js';
import {
  DIGEST_SLOTS,
  DIGEST_TIMEZONE,
  QUEUE_NAMES,
  closeQueues,
  digestPrepareQueue,
  registerRepeatableJobs,
  telegramOutboundQueue,
  type OutboundDigestJobData,
  type PrepareDigestJobData,
} from '../src/workers/queues.js';

/**
 * Phase 6 tests: slot query, empty-skip, idempotency, 429, 403 and an
 * end-to-end run across the 3 IST slots.
 *
 * Postgres and Redis are the real local services. Telegram is always a fake
 * sender, so no message leaves the machine. Test users are deleted in
 * `finally`, and every queue job created here is removed in `after`.
 */

const TELEGRAM_BASE = 9_500_000_000_000n;
let counter = 0;
const createdUserIds: string[] = [];
const createdJobIds = new Set<string>();

interface Persona {
  careerStage: string;
  experienceLevel: ExperienceLevel;
  opportunityTypes: OpportunityType[];
  preferredRoles: string[];
  skills: string[];
  workModes: WorkMode[];
  preferredCities: string[];
}

const PERSONA_JUNIOR: Persona = {
  careerStage: 'EXPERIENCED',
  experienceLevel: 'JUNIOR_1_3',
  opportunityTypes: ['FULL_TIME', 'INTERNSHIP'],
  preferredRoles: ['BACKEND'],
  skills: ['nodejs', 'postgresql', 'redis', 'docker'],
  workModes: ['HYBRID', 'ONSITE'],
  preferredCities: ['Any India City'],
};

/** No opportunity types, so the matcher has zero candidates by definition. */
const PERSONA_NO_TYPES: Persona = {
  ...PERSONA_JUNIOR,
  opportunityTypes: [],
};

interface TestUser {
  id: string;
  telegramId: bigint;
}

async function createUser(input: {
  digestHourIst: number;
  status?: UserStatus;
  persona?: Persona;
}): Promise<TestUser> {
  counter += 1;
  const telegramId = TELEGRAM_BASE + BigInt(counter);
  const user = await prisma.user.create({
    data: {
      telegramId,
      chatId: telegramId,
      firstName: `phase6-${String(counter)}`,
      status: input.status ?? 'ACTIVE',
      onboardingStep: input.status === 'ONBOARDING' ? 'SKILLS' : null,
      digestHourIst: input.digestHourIst,
      ...(input.persona ?? PERSONA_JUNIOR),
    },
  });

  createdUserIds.push(user.id);
  return { id: user.id, telegramId };
}

async function cleanupDatabase(): Promise<void> {
  if (createdUserIds.length === 0) {
    return;
  }
  await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  createdUserIds.length = 0;
}

function slotUser(user: TestUser): DigestUser {
  return { id: user.id, chatId: user.telegramId.toString(), firstName: null };
}

function prepareJob(slotHour: number): Job<PrepareDigestJobData> {
  return { data: { slotHour } } as unknown as Job<PrepareDigestJobData>;
}

/** Minimal job object: only the parts `processSendOutbound` uses. */
class FakeDigestJob {
  data: OutboundDigestJobData;
  readonly delayedAt: number[] = [];

  constructor(data: OutboundDigestJobData) {
    this.data = data;
  }

  async updateData(next: OutboundDigestJobData): Promise<void> {
    this.data = next;
  }

  async moveToDelayed(timestamp: number): Promise<void> {
    this.delayedAt.push(timestamp);
  }

  asJob(): Job<OutboundDigestJobData> {
    return this as unknown as Job<OutboundDigestJobData>;
  }
}

interface SentMessage {
  chatId: string;
  text: string;
}

interface Recorder {
  send: SendMessageFn;
  calls: SentMessage[];
}

interface RecorderOptions {
  /** Chats that answer with the given error on every message. */
  blocked?: Map<string, unknown>;
  /** Answers exactly one call with the given error. */
  failOnCall?: { call: number; error: unknown };
}

function createRecorder(options: RecorderOptions = {}): Recorder {
  const calls: SentMessage[] = [];
  let callCount = 0;

  const send: SendMessageFn = async (chatId, text) => {
    callCount += 1;

    const blockedError = options.blocked?.get(chatId);
    if (blockedError !== undefined) {
      throw blockedError;
    }
    if (options.failOnCall?.call === callCount) {
      throw options.failOnCall.error;
    }

    calls.push({ chatId, text });
    return { message_id: callCount };
  };

  return { send, calls };
}

function tooManyRequests(retryAfter: number): GrammyError {
  return new GrammyError(
    'Too Many Requests',
    {
      ok: false,
      error_code: 429,
      description: `Too Many Requests: retry after ${String(retryAfter)}`,
      parameters: { retry_after: retryAfter },
    },
    'sendMessage',
    {},
  );
}

function botBlocked(): GrammyError {
  return new GrammyError(
    'Forbidden',
    { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' },
    'sendMessage',
    {},
  );
}

/** Enqueues one digest for `user` and returns its job. */
async function prepareOne(
  user: TestUser,
  slotHour: number,
  now: Date,
): Promise<OutboundDigestJobData> {
  const jobId = digestJobId(slotHour, istDateKey(now), user.id);
  createdJobIds.add(jobId);

  const result = await processPrepareDigest(prepareJob(slotHour), {
    now,
    listUsers: async () => [slotUser(user)],
  });
  assert.equal(result.enqueued, 1, 'expected exactly one outbound job');

  const queued = await telegramOutboundQueue.getJob(jobId);
  assert.ok(queued !== undefined, 'the outbound job is in the queue');
  return queued.data;
}

after(async () => {
  await cleanupDatabase();

  for (const jobId of createdJobIds) {
    const job = await telegramOutboundQueue.getJob(jobId);
    if (job !== undefined) {
      await job.remove();
    }
  }
  createdJobIds.clear();

  await closeQueues();
  await prisma.$disconnect();
});

test('slot query selects only ACTIVE users whose digest hour matches', async () => {
  try {
    const active9 = await createUser({ digestHourIst: 9 });
    const active14 = await createUser({ digestHourIst: 14 });
    const active19 = await createUser({ digestHourIst: 19 });
    const onboarding9 = await createUser({ digestHourIst: 9, status: 'ONBOARDING' });
    const paused9 = await createUser({ digestHourIst: 9, status: 'PAUSED_USER' });
    const blocked9 = await createUser({ digestHourIst: 9, status: 'PAUSED_BLOCKED' });

    const expectedForSlot: Record<number, TestUser> = {
      9: active9,
      14: active14,
      19: active19,
    };

    for (const slotHour of [9, 14, 19]) {
      const users = await listEligibleUsersForSlot(slotHour);
      const ids = users.map((user) => user.id);
      assert.ok(ids.includes(expectedForSlot[slotHour]!.id), `slot ${slotHour} has its user`);

      // Every returned row really is ACTIVE and in this slot.
      const rows = await prisma.user.findMany({
        where: { id: { in: ids } },
        select: { status: true, digestHourIst: true },
      });
      assert.ok(rows.every((row) => row.status === 'ACTIVE' && row.digestHourIst === slotHour));
    }

    const nine = (await listEligibleUsersForSlot(9)).map((user) => user.id);
    assert.equal(nine.includes(active14.id), false, 'another slot is excluded');
    assert.equal(nine.includes(active19.id), false, 'another slot is excluded');
    assert.equal(nine.includes(onboarding9.id), false, 'ONBOARDING is excluded');
    assert.equal(nine.includes(paused9.id), false, 'PAUSED_USER is excluded');
    assert.equal(nine.includes(blocked9.id), false, 'PAUSED_BLOCKED is excluded');
  } finally {
    await cleanupDatabase();
  }
});

test('empty-skip rule enqueues zero messages for a 0-match user', async () => {
  try {
    const user = await createUser({ digestHourIst: 9, persona: PERSONA_NO_TYPES });
    const now = new Date();

    assert.equal((await buildDigestMatches(user.id, now)).length, 0, 'the user has no matches');

    const result = await processPrepareDigest(prepareJob(9), {
      now,
      listUsers: async () => [slotUser(user)],
    });

    assert.equal(result.eligible, 1);
    assert.equal(result.enqueued, 0);
    assert.equal(result.skippedEmpty, 1);
    assert.equal(result.skippedAlreadyDelivered, 0);

    const jobId = digestJobId(9, istDateKey(now), user.id);
    assert.equal(await telegramOutboundQueue.getJob(jobId), undefined, 'no outbound job exists');
    assert.equal(await hasDigestDeliveredToday(user.id, now), false);
  } finally {
    await cleanupDatabase();
  }
});

test('re-running the same IST slot on the same day never sends twice', async () => {
  try {
    const user = await createUser({ digestHourIst: 14 });
    const now = new Date();
    const data = await prepareOne(user, 14, now);

    assert.ok(data.cards.length >= 1, 'a digest carries at least one card');
    assert.ok(data.cards.length <= 10, 'a digest never carries more than 10 cards');
    assert.ok(data.header.includes('Opryn Daily Digest'));
    assert.ok(data.header.includes(String(data.cards.length)), 'the header shows the card count');

    const recorder = createRecorder();
    const fakeJob = new FakeDigestJob(data);
    const first = await processSendOutbound(fakeJob.asJob(), undefined, {
      send: recorder.send,
      spacingMs: 0,
    });

    assert.equal(first.blocked, false);
    assert.equal(first.sent, data.cards.length + 1, 'header plus one message per card');
    assert.equal(first.remaining, 0);
    const firstRunSends = recorder.calls.length;

    const rows = await prisma.userOpportunityMatch.findMany({ where: { userId: user.id } });
    assert.ok(rows.every((row) => row.action === 'DELIVERED' && row.deliveredAt !== null));
    assert.equal(await hasDigestDeliveredToday(user.id, now), true);

    const second = await processPrepareDigest(prepareJob(14), {
      now,
      listUsers: async () => [slotUser(user)],
    });

    assert.equal(second.enqueued, 0, 'the second run enqueues nothing');
    assert.equal(second.skippedAlreadyDelivered, 1);
    assert.equal(recorder.calls.length, firstRunSends, 'no message is sent twice');

    const jobId = digestJobId(14, istDateKey(now), user.id);
    const jobs = await telegramOutboundQueue.getJobs(['waiting', 'delayed', 'active', 'completed']);
    assert.equal(jobs.filter((job) => job.data.userId === user.id).length, 1);
    assert.ok((await telegramOutboundQueue.getJob(jobId)) !== undefined);
  } finally {
    await cleanupDatabase();
  }
});

test('429 retry_after delays the job and keeps every message', async () => {
  try {
    const user = await createUser({ digestHourIst: 19 });
    const now = new Date();
    const data = await prepareOne(user, 19, now);

    const recorder = createRecorder({ failOnCall: { call: 1, error: tooManyRequests(2) } });
    const fakeJob = new FakeDigestJob(data);
    const limits: number[] = [];
    const limiter = {
      rateLimit: async (expireTimeMs: number): Promise<void> => {
        limits.push(expireTimeMs);
      },
    };

    await assert.rejects(
      () =>
        processSendOutbound(fakeJob.asJob(), 'lock-token', {
          send: recorder.send,
          limiter,
          spacingMs: 0,
        }),
      (err: unknown) => err instanceof DelayedError,
    );

    assert.deepEqual(limits, [2_000], 'the queue is rate-limited for retry_after seconds');
    assert.equal(fakeJob.delayedAt.length, 1, 'the job is moved to delayed');
    assert.ok((fakeJob.delayedAt[0] ?? 0) >= Date.now() + 1_900);

    assert.equal(recorder.calls.length, 0, 'nothing was accepted by Telegram');
    assert.equal(fakeJob.data.cards.length, data.cards.length, 'no card is lost');
    assert.equal(fakeJob.data.headerSent, false);
    assert.equal(
      await prisma.userOpportunityMatch.count({
        where: { userId: user.id, deliveredAt: { not: null } },
      }),
      0,
      'nothing is marked delivered',
    );

    // The delayed job, when it runs again, delivers the whole digest.
    const retryRecorder = createRecorder();
    const retry = await processSendOutbound(fakeJob.asJob(), 'lock-token', {
      send: retryRecorder.send,
      spacingMs: 0,
    });
    assert.equal(retry.sent, data.cards.length + 1);
    assert.equal(retry.remaining, 0);
  } finally {
    await cleanupDatabase();
  }
});

test('403 flips the user to PAUSED_BLOCKED and the next user is unaffected', async () => {
  try {
    const blockedUser = await createUser({ digestHourIst: 9 });
    const healthyUser = await createUser({ digestHourIst: 9 });
    const now = new Date();

    const blockedData = await prepareOne(blockedUser, 9, now);
    const healthyData = await prepareOne(healthyUser, 9, now);

    const recorder = createRecorder({
      blocked: new Map([[blockedUser.telegramId.toString(), botBlocked()]]),
    });

    const blockedJob = new FakeDigestJob(blockedData);
    const blockedResult = await processSendOutbound(blockedJob.asJob(), undefined, {
      send: recorder.send,
      spacingMs: 0,
    });

    assert.equal(blockedResult.blocked, true);
    assert.equal(blockedResult.sent, 0, 'no message is sent to a blocked chat');
    assert.equal(blockedJob.data.cards.length, blockedData.cards.length, 'cards are not marked sent');

    const paused = await prisma.user.findUnique({
      where: { id: blockedUser.id },
      select: { status: true },
    });
    assert.equal(paused?.status, 'PAUSED_BLOCKED');
    assert.equal(await hasDigestDeliveredToday(blockedUser.id, now), false);

    // The next user in the batch is untouched.
    const healthyJob = new FakeDigestJob(healthyData);
    const healthyResult = await processSendOutbound(healthyJob.asJob(), undefined, {
      send: recorder.send,
      spacingMs: 0,
    });
    assert.equal(healthyResult.blocked, false);
    assert.equal(healthyResult.sent, healthyData.cards.length + 1);
    assert.equal(healthyResult.remaining, 0);

    // A blocked user is not eligible for later slots.
    const eligible = await listEligibleUsersForSlot(9);
    assert.equal(eligible.some((user) => user.id === blockedUser.id), false);
  } finally {
    await cleanupDatabase();
  }
});

test('end-to-end digests deliver across 09:00, 14:00 and 19:00 IST', async () => {
  try {
    const active9 = await createUser({ digestHourIst: 9 });
    const empty9 = await createUser({ digestHourIst: 9, persona: PERSONA_NO_TYPES });
    const paused9 = await createUser({ digestHourIst: 9, status: 'PAUSED_USER' });
    const active14 = await createUser({ digestHourIst: 14 });
    const blocked14 = await createUser({ digestHourIst: 14 });
    const active19 = await createUser({ digestHourIst: 19 });

    const now = new Date();
    const istDate = istDateKey(now);

    // Mirrors the real slot query: only ACTIVE users of that slot.
    const members: Record<number, TestUser[]> = {
      9: [active9, empty9],
      14: [active14, blocked14],
      19: [active19],
    };

    const blockedChatId = blocked14.telegramId.toString();
    const recorder = createRecorder({ blocked: new Map([[blockedChatId, botBlocked()]]) });
    const delivered = new Map<string, number>();

    for (const slot of DIGEST_SLOTS) {
      const result = await processPrepareDigest(prepareJob(slot.slotHour), {
        now,
        listUsers: async () =>
          (members[slot.slotHour] ?? []).map((user) => slotUser(user)),
      });

      assert.equal(result.eligible, (members[slot.slotHour] ?? []).length);
      assert.equal(result.skippedAlreadyDelivered, 0);

      for (const user of members[slot.slotHour] ?? []) {
        const jobId = digestJobId(slot.slotHour, istDate, user.id);
        createdJobIds.add(jobId);

        const queued = await telegramOutboundQueue.getJob(jobId);
        if (queued === undefined) {
          delivered.set(user.id, 0);
          continue;
        }

        const outcome = await processSendOutbound(
          new FakeDigestJob(queued.data).asJob(),
          undefined,
          { send: recorder.send, spacingMs: 0 },
        );
        delivered.set(user.id, outcome.sent);
      }
    }

    for (const user of [active9, active14, active19]) {
      assert.ok((delivered.get(user.id) ?? 0) >= 2, 'active users get a header and a card');
    }
    assert.equal(delivered.get(empty9.id), 0, 'a 0-match user gets nothing');
    assert.equal(delivered.get(blocked14.id), 0, 'a blocked user gets nothing');
    assert.equal(recorder.calls.some((call) => call.chatId === empty9.telegramId.toString()), false);
    assert.equal(recorder.calls.some((call) => call.chatId === paused9.telegramId.toString()), false);
    assert.equal(
      recorder.calls.some((call) => call.chatId === blockedChatId),
      false,
      'nothing reaches the blocked chat',
    );

    // Paused users never enter any slot query.
    for (const slotHour of [9, 14, 19]) {
      const users = await listEligibleUsersForSlot(slotHour);
      assert.equal(users.some((user) => user.id === paused9.id), false);
    }

    const blockedStatus = await prisma.user.findUnique({
      where: { id: blocked14.id },
      select: { status: true },
    });
    assert.equal(blockedStatus?.status, 'PAUSED_BLOCKED');
    assert.equal(await hasDigestDeliveredToday(blocked14.id, now), false);

    // Delivered matches carry DELIVERED and today's deliveredAt.
    const rows = await prisma.userOpportunityMatch.findMany({
      where: { userId: { in: [active9.id, active14.id, active19.id] } },
    });
    assert.ok(rows.length >= 3);
    assert.ok(rows.every((row) => row.action === 'DELIVERED' && row.deliveredAt !== null));
    for (const user of [active9, active14, active19]) {
      assert.equal(await hasDigestDeliveredToday(user.id, now), true);
    }

    // The 0-match user never got a match row.
    assert.equal(await prisma.userOpportunityMatch.count({ where: { userId: empty9.id } }), 0);
  } finally {
    await cleanupDatabase();
  }
});

test('all 5 queues and 3 IST digest schedulers register cleanly', async () => {
  assert.deepEqual(Object.values(QUEUE_NAMES), [
    'ingestion.poll',
    'ingestion.normalize',
    'catalog.expiry',
    'digest.prepare',
    'telegram.outbound',
  ]);

  await registerRepeatableJobs();

  const schedulers = await digestPrepareQueue.getJobSchedulers();
  const digestSchedulers = schedulers.filter(
    (scheduler) =>
      scheduler.name === 'digest:prepare' ||
      scheduler.key.includes('opryn-digest-') ||
      (scheduler.id?.startsWith('opryn-digest-') ?? false),
  );

  assert.equal(digestSchedulers.length, 3);
  assert.ok(
    digestSchedulers.every(
      (scheduler) => scheduler.tz === DIGEST_TIMEZONE && scheduler.name === 'digest:prepare',
    ),
  );

  const hours = digestSchedulers
    .map((scheduler) => scheduler.template?.data?.slotHour)
    .sort((a, b) => (a ?? 0) - (b ?? 0));
  assert.deepEqual(hours, [9, 14, 19]);

  for (const expected of [
    { slotHour: 9, pattern: '30 8 * * *' },
    { slotHour: 14, pattern: '30 13 * * *' },
    { slotHour: 19, pattern: '30 18 * * *' },
  ]) {
    const match = digestSchedulers.find(
      (scheduler) => scheduler.template?.data?.slotHour === expected.slotHour,
    );
    assert.ok(match !== undefined);
    assert.equal(match.pattern, expected.pattern);
  }
});
