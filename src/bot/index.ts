import { Bot, session, type Context, type SessionFlavor } from 'grammy';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { RedisSessionStorage, type SessionData } from './session.js';

export type BotContext = Context & SessionFlavor<SessionData>;

const START_MESSAGE = [
  'Opryn is online ✅',
  '',
  'Opryn finds fresh job and internship opportunities in India and sends them on Telegram.',
  'Onboarding and daily digests come in the next phase.',
].join('\n');

export function createBot(): Bot<BotContext> {
  const bot = new Bot<BotContext>(env.TELEGRAM_BOT_TOKEN);

  bot.use(
    session({
      initial: (): SessionData => ({}),
      storage: new RedisSessionStorage(),
    }),
  );

  bot.command('start', async (ctx) => {
    logger.debug({ chatId: ctx.chat.id }, 'Received /start');
    await ctx.reply(START_MESSAGE);
  });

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
