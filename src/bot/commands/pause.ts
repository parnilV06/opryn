import { findUserByTelegramId, togglePauseStatus } from '../../domain/users/userService.js';
import { identityFromContext } from '../context.js';
import { NOT_REGISTERED_TEXT, ONBOARDING_FIRST_TEXT } from '../copy.js';
import type { BotContext } from '../types.js';

/** Chunk 2.7: toggles `ACTIVE` <-> `PAUSED_USER`. */
export async function pauseCommand(ctx: BotContext): Promise<void> {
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
    await ctx.reply(`${ONBOARDING_FIRST_TEXT}\n\nDigests start after your profile is complete.`);
    return;
  }

  const updated = await togglePauseStatus(identity.telegramId);
  if (updated === null) {
    await ctx.reply(NOT_REGISTERED_TEXT);
    return;
  }

  if (updated.status === 'PAUSED_USER') {
    await ctx.reply(
      'Daily digests are paused. Send /pause again when you want them back.',
    );
    return;
  }

  await ctx.reply('Daily digests are on again. You will get your next digest at your saved time.');
}
