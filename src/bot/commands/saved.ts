import { InlineKeyboard } from 'grammy';
import { NOT_REGISTERED_TEXT } from '../copy.js';
import { identityFromContext } from '../context.js';
import type { MatchWithOpportunity } from '../../domain/opportunities/opportunityService.js';
import { getSavedMatches } from '../../domain/opportunities/opportunityService.js';
import { findUserByTelegramId } from '../../domain/users/userService.js';
import { escapeMarkdownV2 } from '../formatters/opportunity.js';
import { appendRows, paginationButtons, savedItemKeyboard } from '../keyboards/opportunity.js';
import type { BotContext } from '../types.js';

/**
 * `/saved` — paginated saved list with inline actions.
 * Each row can be opened, marked applied, or removed (unsave), which
 * re-renders the same list page.
 */

const PAGE_SIZE = 5;

/** Header prefix; the card-action handler uses it to detect a list message. */
export const SAVED_LIST_PREFIX = '*Your saved opportunities*';

const SAVED_EMPTY_TEXT =
  'You have no saved opportunities yet. Tap Save on a card to keep it here.';

interface ListView {
  text: string;
  keyboard?: InlineKeyboard;
  markdown: boolean;
}

function itemLine(position: number, row: MatchWithOpportunity): string {
  const location = row.opportunity.locations[0] ?? 'India';
  const title = `${String(position)}. *${escapeMarkdownV2(row.opportunity.title)}* — ${escapeMarkdownV2(row.opportunity.companyName)}`;
  const meta = `${escapeMarkdownV2(location)} \\(${escapeMarkdownV2(row.opportunity.workMode)}\\)`;
  return `${title}\n${meta}`;
}

async function buildSavedListView(userId: string, page: number): Promise<ListView> {
  const result = await getSavedMatches(userId, page, PAGE_SIZE);

  if (result.total === 0) {
    return { text: SAVED_EMPTY_TEXT, markdown: false };
  }

  const header = `${SAVED_LIST_PREFIX} \\(page ${String(result.page)} of ${String(result.totalPages)}\\)`;
  const body = result.items
    .map((row, index) => itemLine((result.page - 1) * PAGE_SIZE + index + 1, row))
    .join('\n\n');

  const keyboard = new InlineKeyboard();
  for (const row of result.items) {
    appendRows(keyboard, savedItemKeyboard(row.opportunityId, row.opportunity.applyUrl));
  }
  appendRows(keyboard, paginationButtons(result.page, result.totalPages, 'saved'));

  return { text: `${header}\n\n${body}`, keyboard, markdown: true };
}

/** Sends the saved list (fresh message). */
export async function sendSavedList(ctx: BotContext, page: number = 1): Promise<void> {
  const identity = identityFromContext(ctx);
  if (identity === null) {
    return;
  }

  const user = await findUserByTelegramId(identity.telegramId);
  if (user === null) {
    await ctx.reply(NOT_REGISTERED_TEXT);
    return;
  }

  const view = await buildSavedListView(user.id, page);
  if (view.markdown) {
    await ctx.reply(view.text, {
      parse_mode: 'MarkdownV2',
      ...(view.keyboard !== undefined ? { reply_markup: view.keyboard } : {}),
    });
    return;
  }

  await ctx.reply(view.text);
}

/** Re-renders the saved list in place (pagination and list actions). */
export async function editSavedList(ctx: BotContext, page: number): Promise<void> {
  const identity = identityFromContext(ctx);
  if (identity === null) {
    return;
  }

  const user = await findUserByTelegramId(identity.telegramId);
  if (user === null) {
    return;
  }

  const view = await buildSavedListView(user.id, page);
  if (view.markdown) {
    await ctx.editMessageText(view.text, {
      parse_mode: 'MarkdownV2',
      ...(view.keyboard !== undefined ? { reply_markup: view.keyboard } : {}),
    });
    return;
  }

  await ctx.editMessageText(view.text);
}

/** `/saved` command entry point. */
export function savedCommand(ctx: BotContext): Promise<void> {
  return sendSavedList(ctx, 1);
}
