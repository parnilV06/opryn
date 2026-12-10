import { Bot, session } from 'grammy';
import { conversations, createConversation } from '@grammyjs/conversations';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { registerCallbacks } from './callbacks/index.js';
import { registerCommands } from './commands/index.js';
import { onboardingConversation } from './conversations/onboarding.js';
import { preferencesConversation } from './conversations/preferences.js';
import { conversationStorage } from './conversations/storage.js';
import { sessionStorage } from './session.js';
import type { BotContext } from './types.js';

export type { BotContext } from './types.js';

export function createBot(): Bot<BotContext> {
  const bot = new Bot<BotContext>(env.TELEGRAM_BOT_TOKEN);

  // Order matters: sessions, then the conversations plugin, then conversations,
  // then the command and callback handlers that enter them.
  bot.use(
    session({
      initial: () => ({}),
      storage: sessionStorage,
    }),
  );
  bot.use(conversations({ storage: conversationStorage }));
  bot.use(createConversation(onboardingConversation, 'onboarding'));
  bot.use(createConversation(preferencesConversation, 'preferences'));

  registerCommands(bot);
  registerCallbacks(bot);

  // Global error boundary: log every unhandled update error and keep the bot running.
  bot.catch(async (error) => {
    const { ctx, error: cause } = error;
    logger.error({ err: cause, updateId: ctx.update.update_id }, 'Unhandled error in bot update');

    try {
      await ctx.reply('Something went wrong. Please try again in a moment.');
    } catch (replyError) {
      logger.warn({ err: replyError }, 'Failed to send bot error message');
    }
  });

  return bot;
}

export const bot = createBot();
