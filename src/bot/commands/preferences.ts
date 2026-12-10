import { findUserByTelegramId } from '../../domain/users/userService.js';
import { identityFromContext } from '../context.js';
import { CONVERSATION_ERROR_TEXT, NOT_REGISTERED_TEXT, ONBOARDING_FIRST_TEXT } from '../copy.js';
import type { BotContext } from '../types.js';
import { logger } from '../../utils/logger.js';

/** Chunk 2.5: opens the field-by-field inline editor conversation. */
export async function preferencesCommand(ctx: BotContext): Promise<void> {
  const identity = identityFromContext(ctx);
  if (identity === null) {
    return;
  }

  const user = await findUserByTelegramId(identity.telegramId);
  if (user === null) {
    await ctx.reply(NOT_REGISTERED_TEXT);
    return;
  }
  if (user.status === 'ONBOARDING') {
    await ctx.reply(ONBOARDING_FIRST_TEXT);
    return;
  }

  try {
    await ctx.conversation.enter('preferences');
  } catch (err) {
    logger.warn({ err }, 'Could not enter the preferences conversation');
    await ctx.reply(CONVERSATION_ERROR_TEXT);
  }
}
