import type { UserPreferencesPatch } from '../../domain/users/userService.js';
import {
  findUserByTelegramId,
  getOrCreateUser,
  toUserProfile,
  updatePreferences,
} from '../../domain/users/userService.js';
import { MatchingService } from '../../domain/matching/matchingService.js';
import { identityFromContext } from '../context.js';
import { ONBOARDING_COMPLETE, ONBOARDING_PAUSED_TEXT, PREFERENCES_HINT } from '../copy.js';
import { cardFromOpportunity, formatOpportunityCard } from '../formatters/opportunity.js';
import { formatProfileSummary } from '../formatters/profile.js';
import { opportunityCardKeyboard } from '../keyboards/opportunity.js';
import type { BotContext } from '../types.js';
import { logger } from '../../utils/logger.js';
import {
  draftFromProfile,
  runDigestStep,
  runLocationStep,
  runOpportunityTypesStep,
  runRolesStep,
  runSkillsStep,
  runStageStep,
  type PrefConversation,
  type PreferenceDraft,
} from './steps.js';

/** Chunk 2.2 – 2.4: the six-step onboarding conversation.
 * Every completed step is written to Postgres together with the next
 * `onboardingStep`, so an interrupted onboarding resumes from the same step.
 */

const STEP_ORDER = [
  'STATUS',
  'OPP_TYPES',
  'ROLES',
  'SKILLS',
  'LOCATION',
  'DIGEST_TIME',
] as const;

type OnboardingStep = (typeof STEP_ORDER)[number];

function normalizeStep(step: string | null): OnboardingStep {
  return (STEP_ORDER as readonly string[]).includes(step ?? '')
    ? (step as OnboardingStep)
    : 'STATUS';
}

function nextStep(step: OnboardingStep): OnboardingStep {
  const next = STEP_ORDER[STEP_ORDER.indexOf(step) + 1];
  return next ?? 'DIGEST_TIME';
}

function draftPatch(draft: PreferenceDraft): UserPreferencesPatch {
  return {
    careerStage: draft.careerStage,
    experienceLevel: draft.experienceLevel,
    opportunityTypes: draft.opportunityTypes,
    preferredRoles: draft.preferredRoles,
    skills: draft.skills,
    workModes: draft.workModes,
    preferredCities: draft.preferredCities,
    digestHourIst: draft.digestHourIst,
  };
}

async function saveProgress(
  conversation: PrefConversation,
  telegramId: bigint,
  draft: PreferenceDraft,
  onboardingStep: OnboardingStep,
): Promise<void> {
  await conversation.external(async () => {
    await updatePreferences(telegramId, { ...draftPatch(draft), onboardingStep });
  });
}

/** One ready-to-send Day-1 card. Plain data only, so replay stays safe. */
interface DayOneCard {
  opportunityId: string;
  applyUrl: string;
  matchId: string | null;
  text: string;
}

/**
 * Day-1 instant batch.
 *
 * Database reads (`getTodayMatches`) and the DELIVERED write run inside
 * `conversation.external`; the Telegram sends run outside it. Replaying the
 * conversation therefore never re-sends a message and never repeats a query.
 */
export async function deliverDayOneBatch(
  conversation: PrefConversation,
  ctx: BotContext,
  telegramId: bigint,
): Promise<number> {
  const cards = await conversation.external(async (): Promise<DayOneCard[]> => {
    const user = await findUserByTelegramId(telegramId);
    if (user === null) {
      return [];
    }

    const result = await MatchingService.getTodayMatches(user.id);
    return result.matches.slice(0, 5).map((match) => ({
      opportunityId: match.opportunity.id,
      applyUrl: match.opportunity.applyUrl,
      matchId: match.matchId,
      text: formatOpportunityCard(cardFromOpportunity(match.opportunity, match.matchReasons)),
    }));
  });

  if (cards.length === 0) {
    return 0;
  }

  const date = new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
  await ctx.reply(
    `Opryn Daily Digest — ${date}\nFound ${String(cards.length)} fresh matches for your profile today.`,
  );

  for (const card of cards) {
    try {
      await ctx.reply(card.text, {
        parse_mode: 'MarkdownV2',
        reply_markup: opportunityCardKeyboard(card.opportunityId, card.applyUrl),
      });
    } catch (err) {
      logger.warn({ err }, 'Failed to send day-1 match card');
    }
  }

  const deliveredIds = cards
    .map((card) => card.matchId)
    .filter((id): id is string => id !== null);

  if (deliveredIds.length > 0) {
    await conversation.external(async () => {
      await MatchingService.markMatchesDelivered(deliveredIds);
    });
  }

  return cards.length;
}

export async function onboardingConversation(
  conversation: PrefConversation,
  ctx: BotContext,
): Promise<void> {
  const identity = identityFromContext(ctx);
  if (identity === null) {
    return;
  }

  const profile = await conversation.external(async () =>
    toUserProfile(await getOrCreateUser(identity)),
  );

  const draft = draftFromProfile(profile);
  let step = normalizeStep(profile.onboardingStep);

  for (;;) {
    let completed: boolean;

    switch (step) {
      case 'STATUS':
        completed = await runStageStep(conversation, ctx, draft, { welcome: true });
        break;
      case 'OPP_TYPES':
        completed = await runOpportunityTypesStep(conversation, ctx, draft);
        break;
      case 'ROLES':
        completed = await runRolesStep(conversation, ctx, draft);
        break;
      case 'SKILLS':
        completed = await runSkillsStep(conversation, ctx, draft);
        break;
      case 'LOCATION':
        completed = await runLocationStep(conversation, ctx, draft);
        break;
      case 'DIGEST_TIME':
        completed = await runDigestStep(conversation, ctx, draft);
        break;
    }

    if (!completed) {
      await ctx.reply(ONBOARDING_PAUSED_TEXT);
      return;
    }

    if (step === 'DIGEST_TIME') {
      break;
    }

    step = nextStep(step);
    await saveProgress(conversation, identity.telegramId, draft, step);
  }

  await conversation.external(async () => {
    await updatePreferences(identity.telegramId, {
      ...draftPatch(draft),
      onboardingStep: null,
      status: 'ACTIVE',
    });
  });

  // Day-1 instant batch: up to 5 matches, sent once the profile is ACTIVE.
  await deliverDayOneBatch(conversation, ctx, identity.telegramId);

  const summary = formatProfileSummary({ ...draft, status: 'ACTIVE', onboardingStep: null });
  await ctx.reply(`${ONBOARDING_COMPLETE}\n\n${summary}\n\n${PREFERENCES_HINT}`, {
    parse_mode: 'HTML',
  });
}
