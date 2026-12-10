import { normalizeSkills } from '../../config/taxonomy.js';

/**
 * Skill-list helpers shared by onboarding, `/preferences` and the resume parser.
 * The V1 cap of 15 skills comes from docs/PRD.MD §5.1.
 */
export const MAX_USER_SKILLS = 15;

/** Parses free text such as `React, react, Node.js, ` into canonical tags. */
export function parseSkillInput(input: string, limit: number = MAX_USER_SKILLS): string[] {
  return normalizeSkills(input).slice(0, limit);
}

/**
 * Adds new skills to an existing list without duplicates, keeping the cap.
 * Also returns the skills that did not fit, so the caller can tell the user.
 */
export function mergeSkillsWithOverflow(
  current: readonly string[],
  next: readonly string[],
  limit: number = MAX_USER_SKILLS,
): { skills: string[]; dropped: string[] } {
  const combined = normalizeSkills([...current, ...next]);
  return { skills: combined.slice(0, limit), dropped: combined.slice(limit) };
}

/** Adds new skills to an existing list without duplicates, keeping the cap. */
export function mergeSkills(
  current: readonly string[],
  next: readonly string[],
  limit: number = MAX_USER_SKILLS,
): string[] {
  return normalizeSkills([...current, ...next]).slice(0, limit);
}
