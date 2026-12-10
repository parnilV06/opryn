/**
 * All user-facing copy for onboarding, profile and account commands.
 * Wording follows docs/PRD.MD §4 and §5.
 */

import type { ExperienceLevel, OpportunityType, UserStatus, WorkMode } from '@prisma/client';

/** Telegram HTML parse mode escapes only three characters. */
export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export const EXPERIENCE_LABELS: Record<ExperienceLevel, string> = {
  INTERN: 'Student / Intern',
  FRESHER_0_1: 'Fresher (0–1 yr)',
  JUNIOR_1_3: 'Junior (1–3 yrs)',
  MID_3_PLUS: 'Mid / Senior (3+ yrs)',
};

export const OPP_TYPE_LABELS: Record<OpportunityType, string> = {
  INTERNSHIP: 'Internship',
  FULL_TIME: 'Full-time',
  PART_TIME: 'Part-time',
  CONTRACT: 'Contract',
};

export const WORK_MODE_LABELS: Record<WorkMode, string> = {
  REMOTE: 'Remote',
  HYBRID: 'Hybrid',
  ONSITE: 'On-site',
  UNKNOWN: 'Unknown',
};

export const DIGEST_LABELS: Record<number, string> = {
  9: '9:00 AM IST',
  14: '2:00 PM IST',
  19: '7:00 PM IST',
};

export const STATUS_LABELS: Record<UserStatus, string> = {
  ONBOARDING: 'Onboarding in progress',
  ACTIVE: 'Active — daily digest on',
  PAUSED_USER: 'Paused — digests off',
  PAUSED_BLOCKED: 'Paused — bot blocked',
};

export const WELCOME_TEXT = [
  '<b>Welcome to Opryn — Opportunities Right Now!</b>',
  '',
  "I'll help you discover fresh, relevant tech jobs and internships without the noise.",
  '',
  "Let's set up your profile in 6 quick steps so I know what to look for. You can update these anytime with /preferences.",
].join('\n');

export const STAGE_BODY = 'What best describes your current experience level?';

export const OPP_TYPES_BODY =
  'Which opportunities should I look for? Pick at least one, then tap Next.';

export const ROLES_BODY = 'Which roles fit you? Pick up to 3, then tap Next.';

export const SKILLS_BODY = [
  'Send your skills as one comma-separated list.',
  '',
  'Example: React, TypeScript, Node.js',
].join('\n');

export const LOCATION_BODY =
  'Which work modes work for you? Pick at least one, then tap Next.';

export const DIGEST_BODY = 'When should I send your daily digest?';

/** Adds the onboarding step counter; `/preferences` uses the same body without it. */
export function stepPrompt(step: number, body: string, showStep: boolean): string {
  return showStep ? `<b>Step ${step} of 6:</b> ${body}` : body;
}

export const CITY_PROMPT = [
  'Which cities should I include? Send them as a comma-separated list, or tap Any India City.',
  '',
  'Example: Bengaluru, Pune, Hyderabad',
].join('\n');

export const ONBOARDING_COMPLETE = 'Profile saved ✅';

export const PREFERENCES_HINT = 'Use /preferences to change any of these.';

export const RETURNING_TEXT = [
  '<b>Welcome back to Opryn!</b>',
  '',
  'Your profile is saved. Quick menu:',
  '/profile — see your preferences',
  '/preferences — edit one field',
  '/today — see today’s matches (comes with the next build)',
  '/pause — pause or resume daily digests',
].join('\n');

export const ONBOARDING_PAUSED_TEXT =
  'Onboarding is paused. Send /start to continue where you stopped.';

export const PREFERENCES_CLOSED_TEXT = 'Done. Use /preferences to edit another field.';

export const PREFERENCES_COMMAND_HINT =
  'Menu closed. Send the command again when you are ready.';

export const NOT_REGISTERED_TEXT = 'You do not have an Opryn profile yet. Send /start to create one.';

export const ONBOARDING_FIRST_TEXT = 'Finish onboarding first. Send /start to continue.';

export const CONVERSATION_ERROR_TEXT = 'I could not open that menu. Please try again in a moment.';

export const SKILLS_EMPTY_TEXT =
  'I could not read any skills from that. Send them comma-separated, for example: React, TypeScript, Node.js';

export const SKILLS_TEXT_ONLY = 'Send your skills as text, for example: React, TypeScript, Node.js';

export const CITIES_EMPTY_TEXT =
  'I could not read those cities. Send them comma-separated, for example: Bengaluru, Pune';

export const RESUME_PROMPT = [
  'Send your resume as a PDF or DOCX file (max 5 MB).',
  '',
  'Opryn reads the file in memory to find skills and does not keep the file.',
].join('\n');

export const RESUME_SEND_FILE_TEXT = 'Send your resume as a PDF or DOCX file (max 5 MB).';

export const RESUME_NO_SKILLS_TEXT =
  'I did not find known tech skills in that file. Send another file, or edit skills with /preferences.';

export const RESUME_PARSE_ERROR_TEXT =
  'I could not read that file. Check that it is a PDF or DOCX and try again.';

export const DELETE_WARNING_TEXT = [
  '<b>Delete your Opryn account?</b>',
  '',
  'This removes your profile, preferences, saved items, and match history. You cannot undo this.',
].join('\n');

export const DELETE_CONFIRMED_TEXT =
  'Your Opryn account and all data are deleted. Send /start to create a new profile.';

export const DELETE_CANCELLED_TEXT = 'Deletion cancelled. Your data is unchanged.';

export const DELETE_NO_ACCOUNT_TEXT = 'No Opryn account was found for this chat.';
