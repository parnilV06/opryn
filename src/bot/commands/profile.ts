import { findUserByTelegramId, toUserProfile } from '../../domain/users/userService.js';
import { identityFromContext } from '../context.js';
import { NOT_REGISTERED_TEXT } from '../copy.js';
import { formatProfileSummary } from '../formatters/profile.js';
import type { BotContext } from '../types.js';

/** Chunk 2.5: read-only profile summary (no watchlist section in V1). */
export async function profileCommand(ctx: BotContext): Promise<void> {
  const identity = identityFromContext(ctx);
  if (identity === null) {
    return;
  }

  const user = await findUserByTelegramId(identity.telegramId);
  if (user === null) {
    await ctx.reply(NOT_REGISTERED_TEXT);
    return;
  }

  await ctx.reply(formatProfileSummary(toUserProfile(user)), { parse_mode: 'HTML' });
}
