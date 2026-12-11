import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Bot } from 'grammy';
import type { Transformer } from 'grammy';
import type { Update } from 'grammy/types';
import type { ExperienceLevel, OpportunityType, WorkMode } from '@prisma/client';
import { prisma } from '../src/db/client.js';
import type { BotContext } from '../src/bot/types.js';
import { todayCommand } from '../src/bot/commands/today.js';
import { moreCommand } from '../src/bot/commands/more.js';
import { savedCommand } from '../src/bot/commands/saved.js';
import { appliedCommand } from '../src/bot/commands/applied.js';
import { deleteCommand } from '../src/bot/commands/delete.js';
import { registerCallbacks } from '../src/bot/callbacks/index.js';
import { deliverDayOneBatch } from '../src/bot/conversations/onboarding.js';
import { redis } from '../src/db/redis.js';
import type { PrefConversation } from '../src/bot/conversations/steps.js';
import { installTestCatalog, removeTestCatalog } from './fixtures/catalog.js';

/**
 * Phase 5 command tests.
 *
 * A real grammY `Bot` runs headless; a transformer replaces the Telegram API,
 * so handlers run their real routing and rendering code. Postgres is the real
 * local database. Every user created here is deleted in `finally`.
 */

const TELEGRAM_BASE = 9_400_000_000_000n;
let counter = 0;
const createdUserIds: string[] = [];

interface ApiCall {
  method: string;
  payload: Record<string, unknown>;
}

interface Harness {
  calls: ApiCall[];
  sendCommand: (telegramId: bigint, command: string) => Promise<void>;
  sendCallback: (telegramId: bigint, data: string, messageText: string) => Promise<void>;
}

function createHarness(): Harness {
  const calls: ApiCall[] = [];
  let nextMessageId = 500;

  const transformer = (async (_prev: unknown, method: string, payload: unknown) => {
    const body = (payload ?? {}) as Record<string, unknown>;
    calls.push({ method, payload: body });

    if (method === 'sendMessage') {
      nextMessageId += 1;
      return {
        ok: true,
        result: {
          message_id: nextMessageId,
          date: Math.floor(Date.now() / 1000),
          chat: { id: Number(body.chat_id ?? 0), type: 'private', first_name: 'Test' },
          text: typeof body.text === 'string' ? body.text : '',
        },
      };
    }

    return { ok: true, result: true };
  }) as unknown as Transformer;

  const bot = new Bot<BotContext>('12345:test-token', {
    botInfo: {
      id: 12345,
      is_bot: true,
      first_name: 'Opryn Test',
      username: 'opryn_test_bot',
      can_join_groups: true,
      can_read_all_group_messages: false,
      supports_guest_queries: false,
      supports_inline_queries: false,
      needs_inline_query_location: false,
      can_connect_to_business: false,
      has_main_web_app: false,
      has_topics_enabled: false,
      allows_users_to_create_topics: false,
      has_topic_sidebar: false,
      can_manage_bots: false,
      supports_join_request_queries: false,
    },
  });
  bot.api.config.use(transformer);
  bot.command('today', todayCommand);
  bot.command('more', moreCommand);
  bot.command('saved', savedCommand);
  bot.command('applied', appliedCommand);
  bot.command('delete', deleteCommand);
  registerCallbacks(bot);

  let updateId = 1;
  const nextUpdateId = (): number => {
    updateId += 1;
    return updateId;
  };

  return {
    calls,
    async sendCommand(telegramId, command) {
      const id = nextUpdateId();
      const update = {
        update_id: id,
        message: {
          message_id: id,
          date: Math.floor(Date.now() / 1000),
          chat: { id: Number(telegramId), type: 'private', first_name: 'Test' },
          from: { id: Number(telegramId), is_bot: false, first_name: 'Test' },
          text: command,
          entities: [{ type: 'bot_command', offset: 0, length: command.length }],
        },
      } as Update;
      await bot.handleUpdate(update);
    },
    async sendCallback(telegramId, data, messageText) {
      const id = nextUpdateId();
      const update = {
        update_id: id,
        callback_query: {
          id: String(id),
          from: { id: Number(telegramId), is_bot: false, first_name: 'Test' },
          chat_instance: '1',
          data,
          message: {
            message_id: 777,
            date: Math.floor(Date.now() / 1000),
            chat: { id: Number(telegramId), type: 'private', first_name: 'Test' },
            text: messageText,
          },
        },
      } as Update;
      await bot.handleUpdate(update);
    },
  };
}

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

const PERSONA_STUDENT: Persona = {
  careerStage: 'STUDENT',
  experienceLevel: 'INTERN',
  opportunityTypes: ['INTERNSHIP'],
  preferredRoles: ['FRONTEND', 'FULLSTACK'],
  skills: ['react', 'typescript'],
  workModes: ['REMOTE'],
  preferredCities: ['Remote'],
};

async function createUser(
  persona: Persona,
): Promise<{ id: string; telegramId: bigint }> {
  counter += 1;
  const telegramId = TELEGRAM_BASE + BigInt(counter);
  const user = await prisma.user.create({
    data: {
      telegramId,
      chatId: telegramId,
      firstName: `phase5-cmd-${String(counter)}`,
      status: 'ACTIVE',
      onboardingStep: null,
      ...persona,
    },
  });
  createdUserIds.push(user.id);
  return { id: user.id, telegramId };
}

async function cleanup(): Promise<void> {
  if (createdUserIds.length === 0) {
    return;
  }
  await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  createdUserIds.length = 0;
}

function sendMessages(calls: ApiCall[]): Record<string, unknown>[] {
  return calls
    .filter((call) => call.method === 'sendMessage')
    .map((call) => call.payload);
}

function cardTexts(calls: ApiCall[]): string[] {
  return sendMessages(calls)
    .map((payload) => payload.text)
    .filter((text): text is string => typeof text === 'string')
    .filter((text) => text.startsWith('*'));
}

after(async () => {
  await cleanup();
  await redis.quit();
  await prisma.$disconnect();
});

test('/today sends fresh cards, then repeats them on a second tap', async () => {
  try {
    const user = await createUser(PERSONA_JUNIOR);
    const harness = createHarness();

    await harness.sendCommand(user.telegramId, '/today');
    const firstCards = cardTexts(harness.calls);
    assert.ok(firstCards.length > 0, 'expected at least one card');
    assert.ok(firstCards.length <= 5);
    assert.ok(
      sendMessages(harness.calls).some(
        (payload) => typeof payload.text === 'string' && payload.text.includes('Opryn Daily Digest'),
      ),
    );

    const rows = await prisma.userOpportunityMatch.findMany({ where: { userId: user.id } });
    assert.equal(rows.length, firstCards.length, 'one row per sent card');
    assert.ok(rows.every((row) => row.action === 'DELIVERED'));
    assert.ok(rows.every((row) => row.deliveredAt !== null));

    harness.calls.length = 0;
    await harness.sendCommand(user.telegramId, '/today');
    const repeatCards = cardTexts(harness.calls);
    assert.deepEqual(repeatCards, firstCards, 'same IST day shows the same cards');

    const rowsAfter = await prisma.userOpportunityMatch.findMany({ where: { userId: user.id } });
    assert.equal(rowsAfter.length, rows.length, 'repeat tap adds no rows');
  } finally {
    await cleanup();
  }
});

test('/more never repeats a listing already shown by /today', async () => {
  try {
    const user = await createUser(PERSONA_JUNIOR);
    const harness = createHarness();

    await harness.sendCommand(user.telegramId, '/today');
    const todayCards = cardTexts(harness.calls);
    assert.ok(todayCards.length > 0);

    harness.calls.length = 0;
    await harness.sendCommand(user.telegramId, '/more');
    const moreCards = cardTexts(harness.calls);
    assert.ok(moreCards.length > 0, 'expected /more to find unseen matches');

    for (const card of moreCards) {
      assert.equal(todayCards.includes(card), false, 'no listing is sent twice');
    }
  } finally {
    await cleanup();
  }
});

test('/saved paginates and refreshes the list in place', async () => {
  try {
    const user = await createUser(PERSONA_JUNIOR);
    const opportunities = await prisma.opportunity.findMany({
      where: { isActive: true },
      orderBy: { id: 'asc' },
      take: 12,
      select: { id: true },
    });
    assert.equal(opportunities.length, 12);
    for (const opportunity of opportunities) {
      await prisma.userOpportunityMatch.create({
        data: {
          userId: user.id,
          opportunityId: opportunity.id,
          score: 60,
          matchReasons: ['saved test'],
          action: 'SAVED',
        },
      });
    }

    const harness = createHarness();
    await harness.sendCommand(user.telegramId, '/saved');

    const first = sendMessages(harness.calls)[0];
    assert.ok(first !== undefined);
    const firstText = first.text;
    assert.ok(typeof firstText === 'string');
    assert.ok(firstText.includes('Your saved opportunities'));
    assert.ok(firstText.includes('page 1 of 3'));

    harness.calls.length = 0;
    await harness.sendCallback(user.telegramId, 'list:page:saved:2', firstText);

    const edits = harness.calls.filter((call) => call.method === 'editMessageText');
    assert.equal(edits.length, 1);
    const pageTwo = edits[0]?.payload.text;
    assert.ok(typeof pageTwo === 'string');
    assert.ok(pageTwo.includes('page 2 of 3'));
  } finally {
    await cleanup();
  }
});

test('/applied paginates and shows a page from a callback', async () => {
  try {
    const user = await createUser(PERSONA_JUNIOR);
    const opportunities = await prisma.opportunity.findMany({
      where: { isActive: true },
      orderBy: { id: 'asc' },
      take: 12,
      select: { id: true },
    });
    for (const opportunity of opportunities) {
      await prisma.userOpportunityMatch.create({
        data: {
          userId: user.id,
          opportunityId: opportunity.id,
          score: 60,
          matchReasons: ['applied test'],
          action: 'APPLIED',
        },
      });
    }

    const harness = createHarness();
    await harness.sendCommand(user.telegramId, '/applied');

    const first = sendMessages(harness.calls)[0];
    const firstText = first?.text;
    assert.ok(typeof firstText === 'string');
    assert.ok(firstText.includes('Your applied opportunities'));
    assert.ok(firstText.includes('page 1 of 3'));

    harness.calls.length = 0;
    await harness.sendCallback(user.telegramId, 'list:page:applied:3', firstText);

    const edits = harness.calls.filter((call) => call.method === 'editMessageText');
    const pageThree = edits[0]?.payload.text;
    assert.ok(typeof pageThree === 'string');
    assert.ok(pageThree.includes('page 3 of 3'));
  } finally {
    await cleanup();
  }
});

test('/saved and /applied show honest empty states', async () => {
  try {
    const user = await createUser(PERSONA_JUNIOR);
    const harness = createHarness();

    await harness.sendCommand(user.telegramId, '/saved');
    const savedText = sendMessages(harness.calls)[0]?.text;
    assert.ok(typeof savedText === 'string');
    assert.ok(savedText.includes('no saved opportunities'));

    harness.calls.length = 0;
    await harness.sendCommand(user.telegramId, '/applied');
    const appliedText = sendMessages(harness.calls)[0]?.text;
    assert.ok(typeof appliedText === 'string');
    assert.ok(appliedText.includes('not applied to any opportunities'));
  } finally {
    await cleanup();
  }
});

test('Day-1 onboarding batch sends cards outside conversation.external', async () => {
  await installTestCatalog();
  try {
    const user = await createUser(PERSONA_STUDENT);

    const replies: { text: string; options?: Record<string, unknown> }[] = [];
    const stubCtx = {
      reply: async (text: string, options?: Record<string, unknown>): Promise<void> => {
        replies.push({ text, options });
      },
    } as unknown as BotContext;

    let externalCalls = 0;
    const stubConversation = {
      external: async <T>(fn: () => Promise<T>): Promise<T> => {
        externalCalls += 1;
        return fn();
      },
    } as unknown as PrefConversation;

    const sent = await deliverDayOneBatch(stubConversation, stubCtx, user.telegramId);

    assert.ok(sent > 0, 'the student persona gets a Day-1 batch');
    assert.ok(sent <= 5);
    assert.equal(replies.length, sent + 1, 'header plus one message per card');
    assert.ok(replies[0]?.text.includes('Opryn Daily Digest'));
    for (const reply of replies.slice(1)) {
      assert.equal(reply.options?.parse_mode, 'MarkdownV2');
      assert.ok(reply.options?.reply_markup !== undefined);
    }
    assert.equal(externalCalls, 2, 'one read batch, one delivered write');

    const rows = await prisma.userOpportunityMatch.findMany({ where: { userId: user.id } });
    assert.equal(rows.length, sent);
    assert.ok(rows.every((row) => row.action === 'DELIVERED'));
  } finally {
    await cleanup();
    await removeTestCatalog();
  }
});

test('the Phase 2 /delete flow still warns, then cascades the delete', async () => {
  try {
    const user = await createUser(PERSONA_JUNIOR);
    const [opportunity] = await prisma.opportunity.findMany({
      where: { isActive: true },
      take: 1,
      select: { id: true },
    });
    assert.ok(opportunity !== undefined);
    await prisma.userOpportunityMatch.create({
      data: {
        userId: user.id,
        opportunityId: opportunity.id,
        score: 60,
        matchReasons: ['delete test'],
        action: 'SAVED',
      },
    });

    const harness = createHarness();
    await harness.sendCommand(user.telegramId, '/delete');

    const warning = sendMessages(harness.calls)[0];
    assert.ok(warning !== undefined);
    assert.ok(typeof warning.text === 'string' && warning.text.includes('Delete your Opryn account?'));

    // The real Phase 2 callback deletes from Postgres, so the DB check below
  // proves the handler ran end to end.
    const markup = warning.reply_markup as { inline_keyboard: { callback_data?: string }[][] };
    assert.deepEqual(
      markup.inline_keyboard.flat().map((button) => button.callback_data),
      ['sys:del_ok:confirm', 'sys:del_cancel'],
    );

    harness.calls.length = 0;
    await harness.sendCallback(user.telegramId, 'sys:del_ok:confirm', String(warning.text));

    assert.equal(await prisma.user.count({ where: { id: user.id } }), 0, 'callback deletes the user');
    assert.equal(
      await prisma.userOpportunityMatch.count({ where: { userId: user.id } }),
      0,
      'cascade removes the matches',
    );
    assert.ok(
      harness.calls.some((call) => call.method === 'answerCallbackQuery'),
      'the callback is acknowledged',
    );
  } finally {
    await cleanup();
  }
});
