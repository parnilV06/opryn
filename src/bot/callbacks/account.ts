import { deleteUserByTelegramId } from '../../domain/users/userService.js';
import { clearConversationState } from '../conversations/storage.js';
import { clearChatSession } from '../session.js';
import {
  DELETE_CANCELLED_TEXT,
  DELETE_CONFIRMED_TEXT,
  DELETE_NO_ACCOUNT_TEXT,
} from '../copy.js';
import type { BotContext } from '../types.js';

async function replaceOrReply(ctx: BotContext, text: string): Promise<void> {
  try {
    await ctx.editMessageText(text);
  } catch {
    await ctx.reply(text);
  }
}

/**
 * Chunk 2.7: `sys:del_ok:confirm` deletes the user (cascade removes matches)
 * and drops the Redis session, including any stored conversation state.
 */
export async function deleteConfirmedCallback(ctx: BotContext): Promise<void> {
  const from = ctx.from;
  if (from === undefined) {
    return;
  }

  const deleted = await deleteUserByTelegramId(BigInt(from.id));

  if (ctx.chat !== undefined) {
    await clearChatSession(ctx.chat.id);
    await clearConversationState(ctx.chat.id);
  }

  await ctx.answerCallbackQuery(
    deleted ? 'Account deleted' : DELETE_NO_ACCOUNT_TEXT,
  );
  await replaceOrReply(ctx, deleted ? DELETE_CONFIRMED_TEXT : DELETE_NO_ACCOUNT_TEXT);
}

export async function deleteCancelledCallback(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery('Deletion cancelled');
  await replaceOrReply(ctx, DELETE_CANCELLED_TEXT);
}
