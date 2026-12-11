import { InlineKeyboard } from 'grammy';
import {
  listPageApplied,
  listPageSaved,
  oppApply,
  oppDismiss,
  oppSave,
  oppUnsave,
} from '../callbacks/contracts.js';

/**
 * Inline keyboards for Opportunity Cards and the saved/applied lists
 * (docs/SPECS.MD §6B). Every builder returns a grammY `InlineKeyboard`, which
 * can be passed straight in as `reply_markup`.
 */

/** Current state of the card, which decides the action row. */
export type CardState = 'default' | 'saved' | 'applied' | 'dismissed';

/** Card keyboard: Apply Now, then the action row for the current state. */
export function opportunityCardKeyboard(
  opportunityId: string,
  applyUrl: string,
  state: CardState = 'default',
): InlineKeyboard {
  const keyboard = new InlineKeyboard().url('Apply Now ↗', applyUrl);

  switch (state) {
    case 'default':
      keyboard.row().text('Save', oppSave(opportunityId)).text('Dismiss', oppDismiss(opportunityId));
      break;
    case 'saved':
      keyboard.row().text('Saved ✓', oppUnsave(opportunityId)).text('Dismiss', oppDismiss(opportunityId));
      break;
    case 'applied':
      keyboard.row().text('Applied ✓', oppApply(opportunityId));
      break;
    case 'dismissed':
      break;
  }

  return keyboard;
}

/** One saved-list row: open the listing, mark it applied, or remove it. */
export function savedItemKeyboard(opportunityId: string, applyUrl: string): InlineKeyboard {
  return new InlineKeyboard()
    .url('Apply ↗', applyUrl)
    .text('Mark Applied', oppApply(opportunityId))
    .text('Remove', oppUnsave(opportunityId));
}

/** One applied-list row: open the listing or remove it from the list. */
export function appliedItemKeyboard(opportunityId: string, applyUrl: string): InlineKeyboard {
  return new InlineKeyboard()
    .url('Apply ↗', applyUrl)
    .text('Remove', oppUnsave(opportunityId));
}

/** Prev/Next pagination row for `list:page:saved|applied:<page>`. */
export function paginationButtons(
  currentPage: number,
  totalPages: number,
  listType: 'saved' | 'applied',
): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  const build = listType === 'saved' ? listPageSaved : listPageApplied;

  if (currentPage > 1) {
    keyboard.text('‹ Prev', build(currentPage - 1));
  }
  if (currentPage < totalPages) {
    keyboard.text('Next ›', build(currentPage + 1));
  }

  return keyboard;
}

/** Copies every row of `source` onto `target` (used to build list keyboards). */
export function appendRows(target: InlineKeyboard, source: InlineKeyboard): InlineKeyboard {
  for (const row of source.inline_keyboard) {
    target.row(...row);
  }
  return target;
}
