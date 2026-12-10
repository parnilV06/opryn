import type { ExperienceLevel, OpportunityType, WorkMode } from '@prisma/client';
import { DIGEST_LABELS } from '../copy.js';

/**
 * Callback payload contracts (docs/SPECS.MD §6.B).
 *
 * Format: `<namespace>:<action>:<targetId>[:<extra>]`. Telegram allows 64 bytes
 * per payload, so every value here is short and fixed.
 */

export const MAX_CALLBACK_BYTES = 64;

export const OPPORTUNITY_TYPES: readonly OpportunityType[] = [
  'INTERNSHIP',
  'FULL_TIME',
  'PART_TIME',
  'CONTRACT',
];

export const WORK_MODES: readonly WorkMode[] = ['REMOTE', 'HYBRID', 'ONSITE'];

export const DIGEST_HOURS = [9, 14, 19] as const;
export type DigestHour = (typeof DIGEST_HOURS)[number];

export function isDigestHour(value: number): value is DigestHour {
  return (DIGEST_HOURS as readonly number[]).includes(value);
}

export function digestLabel(hour: number): string {
  return DIGEST_LABELS[hour] ?? `${hour}:00 IST`;
}

export type StageKey = 'student' | 'fresher' | 'junior' | 'mid';

export interface StageOption {
  key: StageKey;
  label: string;
  careerStage: 'STUDENT' | 'FRESHER' | 'EXPERIENCED';
  experienceLevel: ExperienceLevel;
}

/** Step 1 maps one tap to both `careerStage` and `experienceLevel` (PRD §5.1). */
export const STAGE_OPTIONS: readonly StageOption[] = [
  {
    key: 'student',
    label: 'Student / Intern',
    careerStage: 'STUDENT',
    experienceLevel: 'INTERN',
  },
  {
    key: 'fresher',
    label: 'Fresher (0–1 yr)',
    careerStage: 'FRESHER',
    experienceLevel: 'FRESHER_0_1',
  },
  {
    key: 'junior',
    label: 'Junior (1–3 yrs)',
    careerStage: 'EXPERIENCED',
    experienceLevel: 'JUNIOR_1_3',
  },
  {
    key: 'mid',
    label: 'Mid / Senior (3+ yrs)',
    careerStage: 'EXPERIENCED',
    experienceLevel: 'MID_3_PLUS',
  },
];

export type EditField = 'stage' | 'opp' | 'roles' | 'skills' | 'location' | 'digest' | 'resume';

export const EDIT_FIELDS: readonly { field: EditField; label: string }[] = [
  { field: 'stage', label: 'Experience level' },
  { field: 'opp', label: 'Opportunity types' },
  { field: 'roles', label: 'Roles' },
  { field: 'skills', label: 'Skills' },
  { field: 'location', label: 'Work modes & cities' },
  { field: 'digest', label: 'Digest time' },
  { field: 'resume', label: 'Upload resume' },
];

export const EDIT_FIELD_LABELS: Record<EditField, string> = {
  stage: 'Experience level',
  opp: 'Opportunity types',
  roles: 'Roles',
  skills: 'Skills',
  location: 'Work modes & cities',
  digest: 'Digest time',
  resume: 'Resume skills',
};

export const prefCallbacks = {
  stage: (key: StageKey): string => `pref:set:stage:${key}`,
  oppToggle: (value: OpportunityType): string => `pref:toggle:opp:${value}`,
  roleToggle: (value: string): string => `pref:toggle:role:${value}`,
  workToggle: (value: WorkMode): string => `pref:toggle:work:${value}`,
  anyCity: 'pref:set:city:any',
  digest: (hour: DigestHour): string => `pref:set:digest:${hour}`,
  doneOpp: 'pref:done:opp',
  doneRoles: 'pref:done:roles',
  doneLocation: 'pref:done:location',
  menu: (field: EditField): string => `pref:edit:${field}`,
  menuCancel: 'pref:edit:cancel',
  resumeConfirm: 'pref:resume:confirm',
  resumeMerge: 'pref:resume:merge',
  resumeCancel: 'pref:resume:cancel',
} as const;

export const sysCallbacks = {
  deleteConfirm: 'sys:del_ok:confirm',
  deleteCancel: 'sys:del_cancel',
} as const;

type ToggleField = 'opp' | 'role' | 'work';

const STAGE_KEYS: readonly StageKey[] = STAGE_OPTIONS.map((option) => option.key);

export function parseStageCallback(data: string): StageKey | null {
  const prefix = 'pref:set:stage:';
  if (!data.startsWith(prefix)) {
    return null;
  }
  const key = data.slice(prefix.length);
  return (STAGE_KEYS as readonly string[]).includes(key) ? (key as StageKey) : null;
}

export function parseDigestCallback(data: string): DigestHour | null {
  const prefix = 'pref:set:digest:';
  if (!data.startsWith(prefix)) {
    return null;
  }
  const hour = Number(data.slice(prefix.length));
  return Number.isInteger(hour) && isDigestHour(hour) ? hour : null;
}

export function parseToggleCallback(
  data: string,
): { field: ToggleField; value: string } | null {
  const parts = data.split(':');
  if (parts.length !== 4 || parts[0] !== 'pref' || parts[1] !== 'toggle') {
    return null;
  }
  const field = parts[2];
  if (field !== 'opp' && field !== 'role' && field !== 'work') {
    return null;
  }
  const value = parts[3];
  if (value === undefined || value.length === 0) {
    return null;
  }
  return { field, value };
}

export function parseEditCallback(data: string): EditField | null {
  const prefix = 'pref:edit:';
  if (!data.startsWith(prefix)) {
    return null;
  }
  const field = data.slice(prefix.length);
  const known = EDIT_FIELDS.some((entry) => entry.field === field);
  return known ? (field as EditField) : null;
}

export function callbackBytes(data: string): number {
  return Buffer.byteLength(data, 'utf8');
}
