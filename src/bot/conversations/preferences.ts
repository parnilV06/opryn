import { findUserByTelegramId, toUserProfile, updatePreferences } from '../../domain/users/userService.js';
import type { UserPreferencesPatch, UserProfile } from '../../domain/users/userService.js';
import { MAX_USER_SKILLS, mergeSkillsWithOverflow } from '../../domain/users/skills.js';
import {
  downloadTelegramFile,
  extractResumeText,
  extractSkillsFromText,
  validateResumeFile,
} from '../../domain/users/resumeParser.js';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import {
  EDIT_FIELD_LABELS,
  parseEditCallback,
  prefCallbacks,
  type EditField,
} from '../callbacks/contracts.js';
import {
  NOT_REGISTERED_TEXT,
  ONBOARDING_FIRST_TEXT,
  PREFERENCES_COMMAND_HINT,
  RESUME_NO_SKILLS_TEXT,
  RESUME_PARSE_ERROR_TEXT,
  RESUME_PROMPT,
  RESUME_SEND_FILE_TEXT,
} from '../copy.js';
import { formatProfileSummary } from '../formatters/profile.js';
import { preferencesMenuKeyboard, resumeConfirmKeyboard } from '../keyboards/preferences.js';
import type { BotContext } from '../types.js';
import { identityFromContext } from '../context.js';
import {
  answerCallback,
  draftFromProfile,
  replacePrompt,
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
 * Chunk 2.5 – 2.6: `/preferences` opens one field at a time. Each edit writes
 * only that field, so other preferences stay unchanged.
 */

const MENU_PROMPT = [
  '<b>What do you want to update?</b>',
  '',
  'Pick one field. Your other preferences stay the same.',
].join('\n');

async function persist(
  conversation: PrefConversation,
  telegramId: bigint,
  patch: UserPreferencesPatch,
): Promise<void> {
  await conversation.external(async () => {
    await updatePreferences(telegramId, patch);
  });
}

async function loadProfile(
  conversation: PrefConversation,
  telegramId: bigint,
): Promise<UserProfile | null> {
  return conversation.external(async () => {
    const user = await findUserByTelegramId(telegramId);
    return user === null ? null : toUserProfile(user);
  });
}

/** Resumes are downloaded and parsed in one external call, then discarded. */
async function runResumeStep(
  conversation: PrefConversation,
  ctx: BotContext,
  draft: PreferenceDraft,
  telegramId: bigint,
): Promise<boolean> {
  await ctx.reply(RESUME_PROMPT, { parse_mode: 'HTML' });

  for (;;) {
    const update = await conversation.wait();
    if (update.message?.text?.startsWith('/') === true) {
      return false;
    }

    const document = update.message?.document;
    if (document === undefined) {
      if (update.message !== undefined) {
        await update.reply(RESUME_SEND_FILE_TEXT);
      }
      continue;
    }

    const validation = validateResumeFile({
      fileName: document.file_name ?? null,
      mimeType: document.mime_type ?? null,
      size: document.file_size ?? null,
    });

    if (!validation.ok) {
      await update.reply(validation.reason);
      continue;
    }

    // `getFile` stays a direct API call so the conversation replay stays in sync.
    const file = await update.api.getFile(document.file_id);
    if (file.file_path === undefined) {
      await update.reply(RESUME_PARSE_ERROR_TEXT);
      continue;
    }
    const filePath = file.file_path;

    let skills: string[];
    try {
      skills = await conversation.external(async () => {
        const buffer = await downloadTelegramFile(filePath, env.TELEGRAM_BOT_TOKEN);
        try {
          const text = await extractResumeText(buffer, validation.kind);
          return extractSkillsFromText(text);
        } finally {
          // The raw resume bytes are dropped as soon as parsing ends.
          buffer.fill(0);
        }
      });
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : err },
        'Resume parsing failed; no file was stored',
      );
      await update.reply(RESUME_PARSE_ERROR_TEXT);
      continue;
    }

    if (skills.length === 0) {
      await update.reply(RESUME_NO_SKILLS_TEXT);
      continue;
    }

    const currentSkills = draft.skills;
    await update.reply(
      `<b>Skills I found:</b>\n${skills.join(', ')}\n\nSave these skills?`,
      { parse_mode: 'HTML', reply_markup: resumeConfirmKeyboard() },
    );

    for (;;) {
      const confirmUpdate = await conversation.wait();
      if (confirmUpdate.message?.text?.startsWith('/') === true) {
        return false;
      }


      const data = confirmUpdate.callbackQuery?.data;
      if (data === undefined) {
        continue;
      }

      if (data === prefCallbacks.resumeCancel) {
        await answerCallback(confirmUpdate);
        await replacePrompt(confirmUpdate,
          'Resume upload cancelled. Your skills are unchanged.',
        );
        return true;
      }

      if (data !== prefCallbacks.resumeConfirm && data !== prefCallbacks.resumeMerge) {
        await answerCallback(confirmUpdate);
        continue;
      }

      const merge = mergeSkillsWithOverflow(currentSkills, skills);
      const isMerge = data === prefCallbacks.resumeMerge;
      const nextSkills = isMerge ? merge.skills : skills.slice(0, MAX_USER_SKILLS);
      const dropped = isMerge ? merge.dropped : [];

      draft.skills = nextSkills;
      await answerCallback(confirmUpdate);
      await persist(conversation, telegramId, { skills: nextSkills });

      const savedLines = [`<b>Skills saved:</b> ${nextSkills.join(', ')}`];
      if (dropped.length > 0) {
        savedLines.push(
          '',
          `Skill limit is ${MAX_USER_SKILLS}, so I kept the ${MAX_USER_SKILLS} skills you had and did not add ${dropped.length}: ${dropped.join(', ')}.`,
          'Swap skills in with /preferences if you need them.',
        );
      }

      await replacePrompt(confirmUpdate, savedLines.join('\n'));
      return true;
    }
  }
}

async function runField(
  conversation: PrefConversation,
  ctx: BotContext,
  field: EditField,
  draft: PreferenceDraft,
  telegramId: bigint,
): Promise<boolean> {
  switch (field) {
    case 'stage': {
      if (!(await runStageStep(conversation, ctx, draft, { showStep: false }))) {
        return false;
      }
      await persist(conversation, telegramId, {
        careerStage: draft.careerStage,
        experienceLevel: draft.experienceLevel,
      });
      return true;
    }
    case 'opp': {
      if (!(await runOpportunityTypesStep(conversation, ctx, draft, { showStep: false }))) {
        return false;
      }
      await persist(conversation, telegramId, { opportunityTypes: draft.opportunityTypes });
      return true;
    }
    case 'roles': {
      if (!(await runRolesStep(conversation, ctx, draft, { showStep: false }))) {
        return false;
      }
      await persist(conversation, telegramId, { preferredRoles: draft.preferredRoles });
      return true;
    }
    case 'skills': {
      if (!(await runSkillsStep(conversation, ctx, draft, { showStep: false }))) {
        return false;
      }
      await persist(conversation, telegramId, { skills: draft.skills });
      return true;
    }
    case 'location': {
      if (!(await runLocationStep(conversation, ctx, draft, { showStep: false }))) {
        return false;
      }
      await persist(conversation, telegramId, {
        workModes: draft.workModes,
        preferredCities: draft.preferredCities,
      });
      return true;
    }
    case 'digest': {
      if (!(await runDigestStep(conversation, ctx, draft, { showStep: false }))) {
        return false;
      }
      await persist(conversation, telegramId, { digestHourIst: draft.digestHourIst });
      return true;
    }
    case 'resume':
      return runResumeStep(conversation, ctx, draft, telegramId);
  }

  return false;
}

export async function preferencesConversation(
  conversation: PrefConversation,
  ctx: BotContext,
): Promise<void> {
  const identity = identityFromContext(ctx);
  if (identity === null) {
    return;
  }

  const initialProfile = await loadProfile(conversation, identity.telegramId);
  if (initialProfile === null) {
    await ctx.reply(NOT_REGISTERED_TEXT);
    return;
  }
  if (initialProfile.status === 'ONBOARDING') {
    await ctx.reply(ONBOARDING_FIRST_TEXT);
    return;
  }

  let draft = draftFromProfile(initialProfile);

  await ctx.reply(MENU_PROMPT, {
    parse_mode: 'HTML',
    reply_markup: preferencesMenuKeyboard(),
  });

  for (;;) {
    const update = await conversation.wait();
    if (update.message?.text?.startsWith('/') === true) {
      await update.reply(PREFERENCES_COMMAND_HINT);
      return;
    }

    const data = update.callbackQuery?.data;
    if (data === undefined) {
      continue;
    }

    if (data === prefCallbacks.menuCancel) {
      await answerCallback(update);
      await replacePrompt(
        update,
        'Preferences closed. Use /preferences to edit again.',
      );
      return;
    }

    const field = parseEditCallback(data);
    if (field === null) {
      await answerCallback(update);
      continue;
    }

    await answerCallback(update);
    await replacePrompt(update, `Updating <b>${EDIT_FIELD_LABELS[field]}</b>…`);

    const completed = await runField(conversation, update, field, draft, identity.telegramId);
    if (!completed) {
      await update.reply(PREFERENCES_COMMAND_HINT);
      return;
    }

    const latest = await loadProfile(conversation, identity.telegramId);
    if (latest !== null) {
      draft = draftFromProfile(latest);
    }

    const summary = formatProfileSummary(
      latest ?? { ...draft, status: initialProfile.status, onboardingStep: null },
    );

    await update.reply(`${summary}\n\nTap a field to edit it again, or Close.`, {
      parse_mode: 'HTML',
      reply_markup: preferencesMenuKeyboard(),
    });
  }
}
