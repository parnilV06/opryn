import type { Bot } from 'grammy';
import type { BotContext } from '../types.js';
import { parseOppCallback, type OppAction } from './contracts.js';
import {
  dismissMatch,
  findMatchByUserAndOpportunity,
  markMatchApplied,
  saveMatch,
  unsaveMatch,
} from '../../domain/opportunities/opportunityService.js';
import { findUserByTelegramId } from '../../domain/users/userService.js';
import { opportunityCardKeyboard, type CardState } from '../keyboards/opportunity.js';
import { APPLIED_LIST_PREFIX, editAppliedList } from '../commands/applied.js';
import { SAVED_LIST_PREFIX, editSavedList } from '../commands/saved.js';

/** Card state to show after an action has been stored. */
const STATE_AFTER: Record<OppAction, CardState> = {
  save: 'saved',
  unsave: 'default',
  apply: 'applied',
  dismiss: 'dismissed',
};

const TOAST: Record<OppAction, string> = {
  save: 'Saved ✓',
  unsave: 'Removed',
  apply: 'Marked as applied',
  dismiss: 'Dismissed',
};

async function applyAction(userId: string, opportunityId: string, action: OppAction): Promise<void> {
  switch (action) {
    case 'save':
      await saveMatch(userId, opportunityId);
      break;
    case 'unsave':
      await unsaveMatch(userId, opportunityId);
      break;
    case 'apply':
      await markMatchApplied(userId, opportunityId);
      break;
    case 'dismiss':
      await dismissMatch(userId, opportunityId);
      break;
  }
}

/**
 * Registers the `opp:save|unsave|apply|dismiss:<uuid>` handlers.
 *
 * Every mutation is scoped to `(userId, opportunityId)` of the caller: the
 * match is looked up through the caller's own user id, so one user can never
 * change another user's match. The card is then updated in place; on a
 * saved/applied list the whole page is re-rendered instead.
 */
export function registerOpportunityCallbacks(bot: Bot<BotContext>): void {
  bot.callbackQuery(/^opp:/, async (ctx) => {
    const parsed = parseOppCallback(ctx.callbackQuery.data);
    if (parsed === null) {
      await ctx.answerCallbackQuery({ text: 'This action is not valid.' });
      return;
    }

    const user = await findUserByTelegramId(BigInt(ctx.from.id));
    if (user === null) {
      await ctx.answerCallbackQuery({ text: 'Send /start to create your profile.' });
      return;
    }

    const match = await findMatchByUserAndOpportunity(user.id, parsed.uuid);
    if (match === null) {
      await ctx.answerCallbackQuery({ text: 'You can only change your own matches.' });
      return;
    }

    await applyAction(user.id, parsed.uuid, parsed.action);

    const message = ctx.callbackQuery.message;
    const messageText = message !== undefined && 'text' in message ? message.text ?? '' : '';
    const onSavedList = messageText.startsWith(SAVED_LIST_PREFIX);
    const onAppliedList = messageText.startsWith(APPLIED_LIST_PREFIX);

    if (parsed.action === 'dismiss') {
      try {
        await ctx.deleteMessage();
      } catch {
        // The message may already be gone; the match is dismissed either way.
      }
      await ctx.answerCallbackQuery({ text: TOAST.dismiss });
      return;
    }

    if (onSavedList || onAppliedList) {
      try {
        if (onSavedList) {
          await editSavedList(ctx, 1);
        } else {
          await editAppliedList(ctx, 1);
        }
      } catch {
        // The list did not change; the answer below still confirms the action.
      }
      await ctx.answerCallbackQuery({ text: TOAST[parsed.action] });
      return;
    }

    try {
      await ctx.editMessageReplyMarkup({
        reply_markup: opportunityCardKeyboard(
          parsed.uuid,
          match.opportunity.applyUrl,
          STATE_AFTER[parsed.action],
        ),
      });
    } catch {
      // Telegram rejects an unchanged keyboard; the action is already saved.
    }

    await ctx.answerCallbackQuery({ text: TOAST[parsed.action] });
  });
}
