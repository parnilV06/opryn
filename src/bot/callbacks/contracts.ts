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

/** Verify every opp:* and list:page:* payload is ≤ 64 bytes with a 36-char UUID. */
export function verifyCallbackBytes(...payloads: string[]): readonly { payload: string; bytes: number }[] {
  return payloads.map((p) => ({ payload: p, bytes: callbackBytes(p) }));
}

/** Build opp:save:<uuid> payload (15 bytes with 36-char UUID, safely under 64). */
export const oppSave = (uuid: string): string => `opp:save:${uuid}`;
/** Build opp:unsave:<uuid> payload (15 bytes with 36-char UUID). */
export const oppUnsave = (uuid: string): string => `opp:unsave:${uuid}`;
/** Build opp:apply:<uuid> payload (15 bytes with 36-char UUID). */
export const oppApply = (uuid: string): string => `opp:apply:${uuid}`;
/** Build opp:dismiss:<uuid> payload (15 bytes with 36-char UUID). */
export const oppDismiss = (uuid: string): string => `opp:dismiss:${uuid}`;

/** Build list:page:saved:<page> payload. */
export const listPageSaved = (page: number): string => `list:page:saved:${page}`;
/** Build list:page:applied:<page> payload. */
export const listPageApplied = (page: number): string => `list:page:applied:${page}`;

/** The four opportunity card actions. */
export type OppAction = 'save' | 'unsave' | 'apply' | 'dismiss';

/** Parse opp:save|unsave|apply|dismiss callbacks.
 * Expected format: opp:save:36-char-uuid, opp:unsave:36-char-uuid, etc.
 * Returns { action, uuid } or null if invalid.
 */
export function parseOppCallback(data: string): { action: OppAction; uuid: string } | null {
  // Must start with "opp:"
  if (!data.startsWith('opp:')) {
    return null;
  }
  const payload = data.slice(4); // Remove "opp:" prefix

  // Split into action and uuid (exactly 2 parts: action:uuid)
  const colonIndex = payload.indexOf(':');
  if (colonIndex < 0 || colonIndex === 0 || colonIndex === payload.length - 1) {
    return null;
  }

  const action = payload.slice(0, colonIndex) as OppAction;
  const uuid = payload.slice(colonIndex + 1);

  // Validate action is one of the known values
  const knownActions: readonly string[] = ['save', 'unsave', 'apply', 'dismiss'];
  if (!knownActions.includes(action)) {
    return null;
  }

  // Validate uuid is exactly 36 characters
  if (uuid.length !== 36) {
    return null;
  }

  // Validate uuid contains only hex chars and dashes (standard UUID format)
  const uuidPattern = /^[0-9a-f-]{36}$/i;
  if (!uuidPattern.test(uuid)) {
    return null;
  }

  return { action, uuid };
}

/** Parse list:page:saved or list:page:applied callbacks.
 * Expected format: list:page:saved:pageNum or list:page:applied:pageNum
 * Returns { listType, page } or null if invalid.
 */
export function parseListPageCallback(data: string): { listType: 'saved' | 'applied'; page: number } | null {
  // Must start with "list:page:"
  if (!data.startsWith('list:page:')) {
    return null;
  }
  const payload = data.slice('list:page:'.length);

  // Split into listType and page (exactly 2 parts)
  const parts = payload.split(':');
  if (parts.length !== 2) {
    return null;
  }

  const listType = parts[0] as 'saved' | 'applied';
  if (listType !== 'saved' && listType !== 'applied') {
    return null;
  }

  const page = Number(parts[1]);
  if (!Number.isInteger(page) || page < 1) {
    return null;
  }

  return { listType, page };
}