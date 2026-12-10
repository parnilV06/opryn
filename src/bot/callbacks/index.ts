import type { Bot } from 'grammy';
import type { BotContext } from '../types.js';
import { sysCallbacks } from './contracts.js';
import { deleteCancelledCallback, deleteConfirmedCallback } from './account.js';

/**
 * Callback buttons that live outside conversations. Conversation menus
 * (`pref:*`) are handled inside their conversations.
 */
export function registerCallbacks(bot: Bot<BotContext>): void {
  bot.callbackQuery(sysCallbacks.deleteConfirm, deleteConfirmedCallback);
  bot.callbackQuery(sysCallbacks.deleteCancel, deleteCancelledCallback);

  // Last handler: answer buttons from closed menus so the client stops spinning.
  bot.on('callback_query:data', async (ctx) => {
    await ctx.answerCallbackQuery({
      text: 'This menu has closed. Use /preferences to edit your profile.',
    });
  });
}
