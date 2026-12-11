import { InlineKeyboard } from 'grammy';
import { NOT_REGISTERED_TEXT } from '../copy.js';
import { identityFromContext } from '../context.js';
import type { MatchWithOpportunity } from '../../domain/opportunities/opportunityService.js';
import { getAppliedMatches } from '../../domain/opportunities/opportunityService.js';
import { findUserByTelegramId } from '../../domain/users/userService.js';
import { escapeMarkdownV2 } from '../formatters/opportunity.js';
import { appendRows, appliedItemKeyboard, paginationButtons } from '../keyboards/opportunity.js';
import type { BotContext } from '../types.js';

/**
 * `/applied` — paginated applied list with inline actions.
 * Each row can be opened or removed (unsave), which re-renders the list.
 */

const PAGE_SIZE = 5;

/** Header prefix; the card-action handler uses it to detect a list message. */
export const APPLIED_LIST_PREFIX = '*Your applied opportunities*';

const APPLIED_EMPTY_TEXT =
  'You have not applied to any opportunities yet. Use /today or /more to find roles.';

interface ListView {
  text: string;
  keyboard?: InlineKeyboard;
  markdown: boolean;
}

function itemLine(position: number, row: MatchWithOpportunity): string {
  const location = row.opportunity.locations[0] ?? 'India';
  const applied = row.actionUpdatedAt === null
    ? ''
    : ` \\(applied ${escapeMarkdownV2(row.actionUpdatedAt.toISOString().slice(0, 10))}\\)`;
  const title = `${String(position)}. *${escapeMarkdownV2(row.opportunity.title)}* — ${escapeMarkdownV2(row.opportunity.companyName)}`;
  const meta = `${escapeMarkdownV2(location)} \\(${escapeMarkdownV2(row.opportunity.workMode)}\\)${applied}`;
  return `${title}\n${meta}`;
}

async function buildAppliedListView(userId: string, page: number): Promise<ListView> {
  const result = await getAppliedMatches(userId, page, PAGE_SIZE);

  if (result.total === 0) {
    return { text: APPLIED_EMPTY_TEXT, markdown: false };
  }

  const header = `${APPLIED_LIST_PREFIX} \\(page ${String(result.page)} of ${String(result.totalPages)}\\)`;
  const body = result.items
    .map((row, index) => itemLine((result.page - 1) * PAGE_SIZE + index + 1, row))
    .join('\n\n');

  const keyboard = new InlineKeyboard();
  for (const row of result.items) {
    appendRows(keyboard, appliedItemKeyboard(row.opportunityId, row.opportunity.applyUrl));
  }
  appendRows(keyboard, paginationButtons(result.page, result.totalPages, 'applied'));

  return { text: `${header}\n\n${body}`, keyboard, markdown: true };
}

/** Sends the applied list (fresh message). */
export async function sendAppliedList(ctx: BotContext, page: number = 1): Promise<void> {
  const identity = identityFromContext(ctx);
  if (identity === null) {
    return;
  }

  const user = await findUserByTelegramId(identity.telegramId);
  if (user === null) {
    await ctx.reply(NOT_REGISTERED_TEXT);
    return;
  }

  const view = await buildAppliedListView(user.id, page);
  if (view.markdown) {
    await ctx.reply(view.text, {
      parse_mode: 'MarkdownV2',
      ...(view.keyboard !== undefined ? { reply_markup: view.keyboard } : {}),
    });
    return;
  }

  await ctx.reply(view.text);
}

/** Re-renders the applied list in place (pagination and list actions). */
export async function editAppliedList(ctx: BotContext, page: number): Promise<void> {
  const identity = identityFromContext(ctx);
  if (identity === null) {
    return;
  }

  const user = await findUserByTelegramId(identity.telegramId);
  if (user === null) {
    return;
  }

  const view = await buildAppliedListView(user.id, page);
  if (view.markdown) {
    await ctx.editMessageText(view.text, {
      parse_mode: 'MarkdownV2',
      ...(view.keyboard !== undefined ? { reply_markup: view.keyboard } : {}),
    });
    return;
  }

  await ctx.editMessageText(view.text);
}

/** `/applied` command entry point. */
export function appliedCommand(ctx: BotContext): Promise<void> {
  return sendAppliedList(ctx, 1);
}
