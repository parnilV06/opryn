import type { UserPreferencesPatch } from '../../domain/users/userService.js';
import { getOrCreateUser, toUserProfile, updatePreferences } from '../../domain/users/userService.js';
import { identityFromContext } from '../context.js';
import { ONBOARDING_COMPLETE, ONBOARDING_PAUSED_TEXT, PREFERENCES_HINT } from '../copy.js';
import { formatProfileSummary } from '../formatters/profile.js';
import type { BotContext } from '../types.js';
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

/**
 * Chunk 2.2 – 2.4: the six-step onboarding conversation.
 *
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

  const summary = formatProfileSummary({ ...draft, status: 'ACTIVE', onboardingStep: null });
  await ctx.reply(`${ONBOARDING_COMPLETE}\n\n${summary}\n\n${PREFERENCES_HINT}`, {
    parse_mode: 'HTML',
  });
}
