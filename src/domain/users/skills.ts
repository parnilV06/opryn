import { SKILL_ALIASES, normalizeSkills } from '../../config/taxonomy.js';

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

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Whole-token patterns so `c` never matches inside `react` and `go` never
 * matches inside `good`.
 */
const SKILL_PATTERNS: readonly { canonical: string; patterns: readonly RegExp[] }[] = Object.entries(
  SKILL_ALIASES,
).map(([canonical, aliases]) => {
  const names = new Set<string>([canonical, ...aliases]);
  return {
    canonical,
    patterns: [...names].map(
      (name) =>
        new RegExp(`(?<![a-z0-9+#.])${escapeRegExp(name.toLowerCase())}(?![a-z0-9+#])`, 'i'),
    ),
  };
});

/**
 * Finds canonical skills in free text (a resume or a job description), ordered
 * by where they first appear. Duplicates are removed and the list is capped.
 */
export function extractSkillsFromText(
  text: string,
  limit: number = MAX_USER_SKILLS,
): string[] {
  if (text.length === 0) {
    return [];
  }

  const hits: { canonical: string; index: number; length: number }[] = [];

  for (const { canonical, patterns } of SKILL_PATTERNS) {
    let first: { index: number; length: number } | null = null;
    for (const pattern of patterns) {
      const match = pattern.exec(text);
      if (match === null) {
        continue;
      }
      if (
        first === null ||
        match.index < first.index ||
        (match.index === first.index && match[0].length > first.length)
      ) {
        first = { index: match.index, length: match[0].length };
      }
    }
    if (first !== null) {
      hits.push({ canonical, index: first.index, length: first.length });
    }
  }

  // Earlier matches win; at the same spot the more specific (longer) skill wins,
  // so "React Native" reports reactnative before react.
  hits.sort(
    (a, b) =>
      a.index - b.index || b.length - a.length || a.canonical.localeCompare(b.canonical),
  );

  const result: string[] = [];
  for (const hit of hits) {
    if (!result.includes(hit.canonical)) {
      result.push(hit.canonical);
    }
    if (result.length >= limit) {
      break;
    }
  }

  return result;
}

/** Adds new skills to an existing list without duplicates, keeping the cap. */
export function mergeSkills(
  current: readonly string[],
  next: readonly string[],
  limit: number = MAX_USER_SKILLS,
): string[] {
  return normalizeSkills([...current, ...next]).slice(0, limit);
}
