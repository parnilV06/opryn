import type { TelegramIdentity } from '../domain/users/userService.js';
import type { BotContext } from './types.js';

/** Reads the Telegram identity from an update; `null` if the update has none. */
export function identityFromContext(ctx: BotContext): TelegramIdentity | null {
  if (ctx.from === undefined || ctx.chat === undefined) {
    return null;
  }

  return {
    telegramId: BigInt(ctx.from.id),
    chatId: BigInt(ctx.chat.id),
    firstName: ctx.from.first_name,
    username: ctx.from.username ?? null,
  };
}
