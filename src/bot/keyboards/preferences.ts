import { InlineKeyboard } from 'grammy';
import type { OpportunityType, WorkMode } from '@prisma/client';
import { ROLE_CATEGORIES, ROLE_CATEGORY_LABELS, type RoleCategory } from '../../config/taxonomy.js';
import {
  DIGEST_HOURS,
  EDIT_FIELDS,
  OPPORTUNITY_TYPES,
  STAGE_OPTIONS,
  WORK_MODES,
  digestLabel,
  prefCallbacks,
  type DigestHour,
} from '../callbacks/contracts.js';
import { OPP_TYPE_LABELS, WORK_MODE_LABELS } from '../copy.js';

/** Reusable inline keyboards for onboarding and `/preferences`. */

const mark = (selected: boolean): string => (selected ? '✓ ' : '');

export function stageKeyboard(current: string | null | undefined): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  for (const option of STAGE_OPTIONS) {
    keyboard
      .text(mark(current === option.experienceLevel) + option.label, prefCallbacks.stage(option.key))
      .row();
  }
  return keyboard;
}

export function opportunityTypesKeyboard(
  selected: readonly OpportunityType[],
): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  OPPORTUNITY_TYPES.forEach((value, index) => {
    keyboard.text(
      mark(selected.includes(value)) + OPP_TYPE_LABELS[value],
      prefCallbacks.oppToggle(value),
    );
    if (index % 2 === 1) {
      keyboard.row();
    }
  });
  if (OPPORTUNITY_TYPES.length % 2 === 1) {
    keyboard.row();
  }
  keyboard.text('Next →', prefCallbacks.doneOpp);
  return keyboard;
}

export function rolesKeyboard(selected: readonly string[]): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  ROLE_CATEGORIES.forEach((value: RoleCategory, index) => {
    keyboard.text(
      mark(selected.includes(value)) + ROLE_CATEGORY_LABELS[value],
      prefCallbacks.roleToggle(value),
    );
    if (index % 2 === 1) {
      keyboard.row();
    }
  });
  keyboard.text('Next →', prefCallbacks.doneRoles);
  return keyboard;
}

export function workModesKeyboard(selected: readonly WorkMode[]): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  for (const value of WORK_MODES) {
    keyboard.text(
      mark(selected.includes(value)) + WORK_MODE_LABELS[value],
      prefCallbacks.workToggle(value),
    );
  }
  keyboard.row().text('Next →', prefCallbacks.doneLocation);
  return keyboard;
}

export function citiesKeyboard(): InlineKeyboard {
  return new InlineKeyboard().text('Any India City', prefCallbacks.anyCity);
}

export function digestKeyboard(current: number | null | undefined): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  for (const hour of DIGEST_HOURS) {
    keyboard.text(mark(current === hour) + digestLabel(hour), prefCallbacks.digest(hour));
    keyboard.row();
  }
  return keyboard;
}

export function preferencesMenuKeyboard(): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  for (const { field, label } of EDIT_FIELDS) {
    keyboard.text(label, prefCallbacks.menu(field)).row();
  }
  keyboard.text('Close', prefCallbacks.menuCancel);
  return keyboard;
}

export function resumeConfirmKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text('Confirm & Save', prefCallbacks.resumeConfirm)
    .row()
    .text('Merge with Current', prefCallbacks.resumeMerge)
    .row()
    .text('Cancel', prefCallbacks.resumeCancel);
}

/** Used by tests to check every fixed payload against the 64-byte limit. */
export function allPhase2Keyboards(): readonly { name: string; keyboard: InlineKeyboard }[] {
  return [
    { name: 'stage', keyboard: stageKeyboard('INTERN') },
    { name: 'opp', keyboard: opportunityTypesKeyboard(['INTERNSHIP']) },
    { name: 'roles', keyboard: rolesKeyboard(['FRONTEND']) },
    { name: 'workModes', keyboard: workModesKeyboard(['REMOTE']) },
    { name: 'cities', keyboard: citiesKeyboard() },
    { name: 'digest', keyboard: digestKeyboard(9) },
    { name: 'preferencesMenu', keyboard: preferencesMenuKeyboard() },
    { name: 'resumeConfirm', keyboard: resumeConfirmKeyboard() },
  ];
}

export type { DigestHour };
