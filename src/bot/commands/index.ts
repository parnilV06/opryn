import type { Bot } from 'grammy';
import type { BotContext } from '../types.js';
import { deleteCommand } from './delete.js';
import { pauseCommand } from './pause.js';
import { preferencesCommand } from './preferences.js';
import { profileCommand } from './profile.js';
import { startCommand } from './start.js';
import { todayCommand } from './today.js';
import { moreCommand } from './more.js';
import { savedCommand } from './saved.js';
import { appliedCommand } from './applied.js';

/** All V1 command handlers.
 * Phase 2 commands: /start, /profile, /preferences, /pause, /delete.
 * Phase 5 commands: /today, /more, /saved, /applied.
 */
export function registerCommands(bot: Bot<BotContext>): void {
  bot.command('start', startCommand);
  bot.command('profile', profileCommand);
  bot.command('preferences', preferencesCommand);
  bot.command('pause', pauseCommand);
  bot.command('delete', deleteCommand);
  bot.command('today', todayCommand);
  bot.command('more', moreCommand);
  bot.command('saved', savedCommand);
  bot.command('applied', appliedCommand);
}
