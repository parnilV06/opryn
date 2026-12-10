import { getOrCreateUser } from '../../domain/users/userService.js';
import { identityFromContext } from '../context.js';
import { RETURNING_TEXT, WELCOME_TEXT } from '../copy.js';
import type { BotContext } from '../types.js';
import { logger } from '../../utils/logger.js';

/**
 * Chunk 2.1: first contact starts (or resumes) onboarding; a returning user
 * keeps their profile and gets the quick menu.
 */
export async function startCommand(ctx: BotContext): Promise<void> {
  const identity = identityFromContext(ctx);
  if (identity === null) {
    return;
  }

  const user = await getOrCreateUser(identity);

  if (user.status === 'ONBOARDING') {
    try {
      await ctx.conversation.enter('onboarding');
    } catch (err) {
      logger.warn({ err }, 'Could not enter the onboarding conversation');
      await ctx.reply(WELCOME_TEXT, { parse_mode: 'HTML' });
    }
    return;
  }

  await ctx.reply(RETURNING_TEXT, { parse_mode: 'HTML' });
}
