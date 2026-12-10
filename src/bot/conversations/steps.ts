import type { Conversation } from '@grammyjs/conversations';
import type { InlineKeyboard } from 'grammy';
import type { OpportunityType, WorkMode } from '@prisma/client';
import {
  ANY_INDIA_CITY,
  REMOTE_CITY,
  ROLE_CATEGORIES,
  ROLE_CATEGORY_LABELS,
  normalizeCities,
  normalizeRoleCategory,
  type RoleCategory,
} from '../../config/taxonomy.js';
import type { UserProfile } from '../../domain/users/userService.js';
import { parseSkillInput } from '../../domain/users/skills.js';
import {
  OPPORTUNITY_TYPES,
  STAGE_OPTIONS,
  WORK_MODES,
  digestLabel,
  parseDigestCallback,
  parseStageCallback,
  parseToggleCallback,
  prefCallbacks,
} from '../callbacks/contracts.js';
import {
  CITIES_EMPTY_TEXT,
  CITY_PROMPT,
  DIGEST_BODY,
  LOCATION_BODY,
  OPP_TYPES_BODY,
  OPP_TYPE_LABELS,
  ROLES_BODY,
  SKILLS_BODY,
  SKILLS_EMPTY_TEXT,
  SKILLS_TEXT_ONLY,
  STAGE_BODY,
  WELCOME_TEXT,
  WORK_MODE_LABELS,
  stepPrompt,
} from '../copy.js';
import {
  citiesKeyboard,
  digestKeyboard,
  opportunityTypesKeyboard,
  rolesKeyboard,
  stageKeyboard,
  workModesKeyboard,
} from '../keyboards/preferences.js';
import type { BotContext } from '../types.js';

/** Shared onboarding / preference-editing steps (Chunks 2.2 – 2.4). */

export type PrefConversation = Conversation<BotContext, BotContext>;

export interface PreferenceDraft {
  careerStage: string | null;
  experienceLevel: UserProfile['experienceLevel'];
  opportunityTypes: OpportunityType[];
  preferredRoles: string[];
  skills: string[];
  workModes: WorkMode[];
  preferredCities: string[];
  digestHourIst: number;
}

export function draftFromProfile(profile: UserProfile): PreferenceDraft {
  return {
    careerStage: profile.careerStage,
    experienceLevel: profile.experienceLevel,
    opportunityTypes: [...profile.opportunityTypes],
    preferredRoles: [...profile.preferredRoles],
    skills: [...profile.skills],
    workModes: [...profile.workModes],
    preferredCities: [...profile.preferredCities],
    digestHourIst: profile.digestHourIst,
  };
}

/**
 * Telegram calls stay outside `conversation.external`. The plugin records them
 * as replay steps, so wrapping them in an external task would desync the log.
 */
export async function answerCallback(ctx: BotContext, alert?: string): Promise<void> {
  try {
    await ctx.answerCallbackQuery(
      alert === undefined ? undefined : { text: alert, show_alert: true },
    );
  } catch {
    /* the callback query may already be too old to answer */
  }
}

export async function refreshMarkup(ctx: BotContext, keyboard: InlineKeyboard): Promise<void> {
  const chatId = ctx.chat?.id;
  const messageId = ctx.callbackQuery?.message?.message_id;
  if (chatId === undefined || messageId === undefined) {
    return;
  }
  try {
    await ctx.api.editMessageReplyMarkup(chatId, messageId, { reply_markup: keyboard });
  } catch {
    /* message may be too old to edit, or unchanged */
  }
}

export async function replacePrompt(ctx: BotContext, text: string): Promise<void> {
  const chatId = ctx.chat?.id;
  const messageId = ctx.callbackQuery?.message?.message_id;
  if (chatId === undefined || messageId === undefined) {
    return;
  }
  try {
    await ctx.api.editMessageText(chatId, messageId, text, { parse_mode: 'HTML' });
  } catch {
    /* message may be too old to edit */
  }
}

function isCommandUpdate(ctx: BotContext): boolean {
  return ctx.message?.text?.startsWith('/') === true;
}

/* -------------------------------------------------------------------------- */
/* Step 1 — STATUS                                                            */
/* -------------------------------------------------------------------------- */

export async function runStageStep(
  conversation: PrefConversation,
  ctx: BotContext,
  draft: PreferenceDraft,
  options: { welcome?: boolean; showStep?: boolean } = {},
): Promise<boolean> {
  const prompt = stepPrompt(1, STAGE_BODY, options.showStep !== false);
  await ctx.reply(options.welcome === true ? `${WELCOME_TEXT}\n\n${prompt}` : prompt, {
    parse_mode: 'HTML',
    reply_markup: stageKeyboard(draft.experienceLevel),
  });

  for (;;) {
    const update = await conversation.wait();
    if (isCommandUpdate(update)) {
      return false;
    }

    const data = update.callbackQuery?.data;
    if (data === undefined) {
      continue;
    }

    const key = parseStageCallback(data);
    const option = STAGE_OPTIONS.find((item) => item.key === key);
    await answerCallback(update);

    if (option === undefined) {
      continue;
    }

    draft.careerStage = option.careerStage;
    draft.experienceLevel = option.experienceLevel;
    await replacePrompt(update, `<b>Experience level:</b> ${option.label}`);
    return true;
  }
}

/* -------------------------------------------------------------------------- */
/* Step 2 — OPP_TYPES                                                         */
/* -------------------------------------------------------------------------- */

export async function runOpportunityTypesStep(
  conversation: PrefConversation,
  ctx: BotContext,
  draft: PreferenceDraft,
  options: { showStep?: boolean } = {},
): Promise<boolean> {
  await ctx.reply(stepPrompt(2, OPP_TYPES_BODY, options.showStep !== false), {
    parse_mode: 'HTML',
    reply_markup: opportunityTypesKeyboard(draft.opportunityTypes),
  });

  for (;;) {
    const update = await conversation.wait();
    if (isCommandUpdate(update)) {
      return false;
    }

    const data = update.callbackQuery?.data;
    if (data === undefined) {
      continue;
    }

    if (data === prefCallbacks.doneOpp) {
      if (draft.opportunityTypes.length === 0) {
        await answerCallback(update, 'Pick at least one opportunity type.');
        continue;
      }
      await answerCallback(update);
      await replacePrompt(
        update,
        `<b>Opportunity types:</b> ${draft.opportunityTypes
          .map((type) => OPP_TYPE_LABELS[type])
          .join(', ')}`,
      );
      return true;
    }

    const toggle = parseToggleCallback(data);
    const value = toggle?.value as OpportunityType | undefined;
    await answerCallback(update);

    if (toggle?.field !== 'opp' || value === undefined || !OPPORTUNITY_TYPES.includes(value)) {
      continue;
    }

    draft.opportunityTypes = draft.opportunityTypes.includes(value)
      ? draft.opportunityTypes.filter((item) => item !== value)
      : OPPORTUNITY_TYPES.filter((item) => item === value || draft.opportunityTypes.includes(item));

    await refreshMarkup(update, opportunityTypesKeyboard(draft.opportunityTypes));
  }
}

/* -------------------------------------------------------------------------- */
/* Step 3 — ROLES                                                             */
/* -------------------------------------------------------------------------- */

export async function runRolesStep(
  conversation: PrefConversation,
  ctx: BotContext,
  draft: PreferenceDraft,
  options: { showStep?: boolean } = {},
): Promise<boolean> {
  await ctx.reply(stepPrompt(3, ROLES_BODY, options.showStep !== false), {
    parse_mode: 'HTML',
    reply_markup: rolesKeyboard(draft.preferredRoles),
  });

  for (;;) {
    const update = await conversation.wait();
    if (isCommandUpdate(update)) {
      return false;
    }

    const data = update.callbackQuery?.data;
    if (data === undefined) {
      continue;
    }

    if (data === prefCallbacks.doneRoles) {
      if (draft.preferredRoles.length === 0) {
        await answerCallback(update, 'Pick at least one role.');
        continue;
      }
      await answerCallback(update);
      await replacePrompt(
        update,
        `<b>Roles:</b> ${draft.preferredRoles
          .map((role) => {
            const category = normalizeRoleCategory(role);
            return category === null ? role : ROLE_CATEGORY_LABELS[category];
          })
          .join(', ')}`,
      );
      return true;
    }

    const toggle = parseToggleCallback(data);
    if (toggle?.field !== 'role') {
      await answerCallback(update);
      continue;
    }

    const role = normalizeRoleCategory(toggle.value);
    if (role === null) {
      await answerCallback(update);
      continue;
    }

    if (draft.preferredRoles.includes(role)) {
      draft.preferredRoles = draft.preferredRoles.filter((item) => item !== role);
      await answerCallback(update);
    } else if (draft.preferredRoles.length >= 3) {
      await answerCallback(update, 'You can pick up to 3 roles.');
      continue;
    } else {
      draft.preferredRoles = ROLE_CATEGORIES.filter(
        (item: RoleCategory) => item === role || draft.preferredRoles.includes(item),
      );
      await answerCallback(update);
    }

    await refreshMarkup(update, rolesKeyboard(draft.preferredRoles));
  }
}

/* -------------------------------------------------------------------------- */
/* Step 4 — SKILLS                                                            */
/* -------------------------------------------------------------------------- */

export async function runSkillsStep(
  conversation: PrefConversation,
  ctx: BotContext,
  draft: PreferenceDraft,
  options: { showStep?: boolean } = {},
): Promise<boolean> {
  await ctx.reply(stepPrompt(4, SKILLS_BODY, options.showStep !== false), { parse_mode: 'HTML' });

  for (;;) {
    const update = await conversation.wait();
    if (isCommandUpdate(update)) {
      return false;
    }

    const text = update.message?.text;
    if (text === undefined) {
      if (update.message !== undefined) {
        await update.reply(SKILLS_TEXT_ONLY);
      }
      continue;
    }

    const skills = parseSkillInput(text);
    if (skills.length === 0) {
      await update.reply(SKILLS_EMPTY_TEXT);
      continue;
    }

    draft.skills = skills;
    await update.reply(`<b>Skills saved:</b> ${skills.join(', ')}`, { parse_mode: 'HTML' });
    return true;
  }
}

/* -------------------------------------------------------------------------- */
/* Step 5 — LOCATION                                                          */
/* -------------------------------------------------------------------------- */

export async function runLocationStep(
  conversation: PrefConversation,
  ctx: BotContext,
  draft: PreferenceDraft,
  options: { showStep?: boolean } = {},
): Promise<boolean> {
  await ctx.reply(stepPrompt(5, LOCATION_BODY, options.showStep !== false), {
    parse_mode: 'HTML',
    reply_markup: workModesKeyboard(draft.workModes),
  });

  for (;;) {
    const update = await conversation.wait();
    if (isCommandUpdate(update)) {
      return false;
    }

    const data = update.callbackQuery?.data;
    if (data === undefined) {
      continue;
    }

    if (data === prefCallbacks.doneLocation) {
      if (draft.workModes.length === 0) {
        await answerCallback(update, 'Pick at least one work mode.');
        continue;
      }
      await answerCallback(update);
      await replacePrompt(
        update,
        `<b>Work modes:</b> ${draft.workModes.map((mode) => WORK_MODE_LABELS[mode]).join(', ')}`,
      );
      break;
    }

    const toggle = parseToggleCallback(data);
    const value = toggle?.value as WorkMode | undefined;
    await answerCallback(update);

    if (toggle?.field !== 'work' || value === undefined || !WORK_MODES.includes(value)) {
      continue;
    }

    draft.workModes = draft.workModes.includes(value)
      ? draft.workModes.filter((item) => item !== value)
      : WORK_MODES.filter((item) => item === value || draft.workModes.includes(item));

    await refreshMarkup(update, workModesKeyboard(draft.workModes));
  }

  const needsCities =
    draft.workModes.includes('HYBRID') || draft.workModes.includes('ONSITE');

  if (!needsCities) {
    draft.preferredCities = [REMOTE_CITY];
    return true;
  }

  await ctx.reply(CITY_PROMPT, { parse_mode: 'HTML', reply_markup: citiesKeyboard() });

  for (;;) {
    const update = await conversation.wait();
    if (isCommandUpdate(update)) {
      return false;
    }

    const data = update.callbackQuery?.data;
    if (data === prefCallbacks.anyCity) {
      draft.preferredCities = [ANY_INDIA_CITY];
      await answerCallback(update);
      await replacePrompt(update, `<b>Cities:</b> ${ANY_INDIA_CITY}`);
      return true;
    }

    const text = update.message?.text;
    if (text === undefined) {
      if (data !== undefined) {
        await answerCallback(update);
      }
      continue;
    }

    const cities = normalizeCities(text).filter((city) => city !== REMOTE_CITY);
    if (cities.length === 0) {
      await update.reply(CITIES_EMPTY_TEXT);
      continue;
    }

    draft.preferredCities = cities;
    await update.reply(`<b>Cities saved:</b> ${cities.join(', ')}`, { parse_mode: 'HTML' });
    return true;
  }
}

/* -------------------------------------------------------------------------- */
/* Step 6 — DIGEST_TIME                                                       */
/* -------------------------------------------------------------------------- */

export async function runDigestStep(
  conversation: PrefConversation,
  ctx: BotContext,
  draft: PreferenceDraft,
  options: { showStep?: boolean } = {},
): Promise<boolean> {
  await ctx.reply(stepPrompt(6, DIGEST_BODY, options.showStep !== false), {
    parse_mode: 'HTML',
    reply_markup: digestKeyboard(draft.digestHourIst),
  });

  for (;;) {
    const update = await conversation.wait();
    if (isCommandUpdate(update)) {
      return false;
    }

    const data = update.callbackQuery?.data;
    if (data === undefined) {
      continue;
    }

    const hour = parseDigestCallback(data);
    await answerCallback(update);

    if (hour === null) {
      continue;
    }

    draft.digestHourIst = hour;
    await replacePrompt(update, `<b>Daily digest:</b> ${digestLabel(hour)}`);
    return true;
  }
}
