import type { Bot } from 'grammy';
import type { BotContext } from '../types.js';
import { deleteCommand } from './delete.js';
import { pauseCommand } from './pause.js';
import { preferencesCommand } from './preferences.js';
import { profileCommand } from './profile.js';
import { startCommand } from './start.js';

/** Phase 2 commands. `/today`, `/more`, `/saved` and `/applied` come in Phase 5. */
export function registerCommands(bot: Bot<BotContext>): void {
  bot.command('start', startCommand);
  bot.command('profile', profileCommand);
  bot.command('preferences', preferencesCommand);
  bot.command('pause', pauseCommand);
  bot.command('delete', deleteCommand);
}
