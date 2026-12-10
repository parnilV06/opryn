import type { Bot } from 'grammy';
import { logger } from '../../utils/logger.js';
import type { BotContext } from '../types.js';

/**
 * Commands that work today. Telegram shows them in the Menu button and in the
 * `/` autocomplete popup. `/today`, `/more`, `/saved` and `/applied` arrive in
 * Phase 5, so they are not listed here yet.
 */
export const BOT_COMMANDS = [
  { command: 'start', description: 'Set up or restart your profile' },
  { command: 'profile', description: 'See your saved preferences' },
  { command: 'preferences', description: 'Edit preferences or upload a resume' },
  { command: 'pause', description: 'Pause or resume your daily digest' },
  { command: 'delete', description: 'Delete your account and all data' },
] as const;

/**
 * Registers the command menu. A failure here is not fatal: the bot still
 * answers commands, the menu is only a shortcut.
 */
export async function registerCommandMenu(bot: Bot<BotContext>): Promise<void> {
  try {
    await bot.api.setMyCommands([...BOT_COMMANDS]);
    logger.info({ count: BOT_COMMANDS.length }, 'Telegram command menu registered');
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : err },
      'Could not register the Telegram command menu; bot keeps running',
    );
  }
}
