import { identityFromContext } from '../context.js';
import { NOT_REGISTERED_TEXT, ONBOARDING_FIRST_TEXT } from '../copy.js';
import { MatchingService } from '../../domain/matching/matchingService.js';
import { findUserByTelegramId } from '../../domain/users/userService.js';
import { cardFromOpportunity, formatOpportunityCard } from '../formatters/opportunity.js';
import { opportunityCardKeyboard } from '../keyboards/opportunity.js';
import type { BotContext } from '../types.js';
import { logger } from '../../utils/logger.js';

/**
 * `/more` — up to 3 unseen matches at score 40 or more. Matching is
 * idempotent on `(userId, opportunityId)`, so a listing that was already
 * delivered is never returned twice.
 */
export async function moreCommand(ctx: BotContext): Promise<void> {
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

  const result = await MatchingService.getMoreMatches(user.id);
  const matches = result.matches.slice(0, 3);

  if (matches.length === 0) {
    await ctx.reply(
      'No more unseen opportunities match you right now. Broaden your /preferences to see more.',
    );
    return;
  }

  await ctx.reply(
    `Opryn — more opportunities\nHere are ${String(matches.length)} more matches for you.`,
  );

  for (const match of matches) {
    const card = formatOpportunityCard(cardFromOpportunity(match.opportunity, match.matchReasons));
    try {
      await ctx.reply(card, {
        parse_mode: 'MarkdownV2',
        reply_markup: opportunityCardKeyboard(match.opportunity.id, match.opportunity.applyUrl),
      });
    } catch (err) {
      logger.warn({ err, matchId: match.matchId }, 'Failed to send /more card');
    }
  }

  const deliveredIds = matches
    .map((match) => match.matchId)
    .filter((id): id is string => id !== null);
  await MatchingService.markMatchesDelivered(deliveredIds);
}
