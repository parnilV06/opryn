import { findUserByTelegramId } from '../../domain/users/userService.js';
import { identityFromContext } from '../context.js';
import { DELETE_WARNING_TEXT, NOT_REGISTERED_TEXT } from '../copy.js';
import { deleteConfirmKeyboard } from '../keyboards/account.js';
import type { BotContext } from '../types.js';

/** Chunk 2.7: asks for explicit confirmation before any data is deleted. */
export async function deleteCommand(ctx: BotContext): Promise<void> {
  const identity = identityFromContext(ctx);
  if (identity === null) {
    return;
  }

  const user = await findUserByTelegramId(identity.telegramId);
  if (user === null) {
    await ctx.reply(NOT_REGISTERED_TEXT);
    return;
  }

  await ctx.reply(DELETE_WARNING_TEXT, {
    parse_mode: 'HTML',
    reply_markup: deleteConfirmKeyboard(),
  });
}
