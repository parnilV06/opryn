import type { UserProfile } from '../../domain/users/userService.js';
import { ROLE_CATEGORY_LABELS, normalizeRoleCategory } from '../../config/taxonomy.js';
import {
  DIGEST_LABELS,
  EXPERIENCE_LABELS,
  OPP_TYPE_LABELS,
  STATUS_LABELS,
  WORK_MODE_LABELS,
  escapeHtml,
} from '../copy.js';

function joinOr(values: readonly string[]): string {
  return values.length === 0 ? 'Not set' : values.map(escapeHtml).join(', ');
}

/** HTML summary of saved preferences, used by `/profile` and onboarding. */
export function formatProfileSummary(profile: UserProfile): string {
  const experience =
    profile.experienceLevel === null
      ? 'Not set'
      : EXPERIENCE_LABELS[profile.experienceLevel];

  const roles = profile.preferredRoles.map((role) => {
    const category = normalizeRoleCategory(role);
    return category === null ? role : ROLE_CATEGORY_LABELS[category];
  });

  const digest = DIGEST_LABELS[profile.digestHourIst] ?? `${profile.digestHourIst}:00 IST`;

  return [
    '<b>Your Opryn profile</b>',
    '',
    `<b>Experience:</b> ${experience}`,
    `<b>Opportunity types:</b> ${joinOr(profile.opportunityTypes.map((type) => OPP_TYPE_LABELS[type]))}`,
    `<b>Roles:</b> ${joinOr(roles)}`,
    `<b>Skills:</b> ${joinOr(profile.skills)}`,
    `<b>Work modes:</b> ${joinOr(profile.workModes.map((mode) => WORK_MODE_LABELS[mode]))}`,
    `<b>Cities:</b> ${joinOr(profile.preferredCities)}`,
    `<b>Digest:</b> ${escapeHtml(digest)}`,
    `<b>Status:</b> ${STATUS_LABELS[profile.status]}`,
  ].join('\n');
}
