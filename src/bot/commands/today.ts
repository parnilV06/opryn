import { identityFromContext } from '../context.js';
import { NOT_REGISTERED_TEXT, ONBOARDING_FIRST_TEXT } from '../copy.js';
import { MatchingService } from '../../domain/matching/matchingService.js';
import { findUserByTelegramId } from '../../domain/users/userService.js';
import { cardFromOpportunity, formatOpportunityCard } from '../formatters/opportunity.js';
import { opportunityCardKeyboard } from '../keyboards/opportunity.js';
import type { BotContext } from '../types.js';
import { logger } from '../../utils/logger.js';

/**
 * `/today` — the daily digest.
 *
 * The first tap of the IST day returns up to 5 fresh matches and marks them
 * DELIVERED after Telegram accepts each card. A repeat tap on the same IST day
 * re-sends today's delivered matches and adds no new rows, so a double tap
 * never duplicates a listing.
 */
export async function todayCommand(ctx: BotContext): Promise<void> {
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

  const result = await MatchingService.getTodayMatches(user.id);
  const matches = result.matches.slice(0, 5);

  if (matches.length === 0) {
    await ctx.reply(
      'You are all caught up. No new matching opportunities right now. Broaden your /preferences to see more.',
    );
    return;
  }

  const date = new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
  await ctx.reply(
    `Opryn Daily Digest — ${date}\nFound ${String(matches.length)} fresh matches for your profile today.`,
  );

  for (const match of matches) {
    const card = formatOpportunityCard(cardFromOpportunity(match.opportunity, match.matchReasons));
    try {
      await ctx.reply(card, {
        parse_mode: 'MarkdownV2',
        reply_markup: opportunityCardKeyboard(match.opportunity.id, match.opportunity.applyUrl),
      });
    } catch (err) {
      logger.warn({ err, matchId: match.matchId }, 'Failed to send /today card');
    }
  }

  const deliveredIds = matches
    .map((match) => match.matchId)
    .filter((id): id is string => id !== null);
  await MatchingService.markMatchesDelivered(deliveredIds);
}
