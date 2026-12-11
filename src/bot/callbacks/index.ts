import type { Bot } from 'grammy';
import type { BotContext } from '../types.js';
import { registerAccountCallbacks } from './account.js';
import { parseListPageCallback } from './contracts.js';
import { registerOpportunityCallbacks } from './opportunity.js';
import { editAppliedList } from '../commands/applied.js';
import { editSavedList } from '../commands/saved.js';
import { logger } from '../../utils/logger.js';

/**
 * Registers every callback group:
 * - Phase 2 account callbacks (`sys:del_ok:confirm`, `sys:del_cancel`),
 * - Phase 5 card actions (`opp:*`),
 * - Phase 5 list pagination (`list:page:saved|applied:<page>`).
 */
export function registerCallbacks(bot: Bot<BotContext>): void {
  registerAccountCallbacks(bot);
  registerOpportunityCallbacks(bot);

  bot.callbackQuery(/^list:page:/, async (ctx) => {
    const parsed = parseListPageCallback(ctx.callbackQuery.data);
    if (parsed === null) {
      await ctx.answerCallbackQuery({ text: 'This page is not valid.' });
      return;
    }

    try {
      if (parsed.listType === 'saved') {
        await editSavedList(ctx, parsed.page);
      } else {
        await editAppliedList(ctx, parsed.page);
      }
      await ctx.answerCallbackQuery();
    } catch (err) {
      logger.warn({ err, page: parsed.page }, 'Could not switch list page');
      await ctx.answerCallbackQuery({ text: 'Could not load that page.' });
    }
  });
}

export type { BotContext } from '../types.js';
