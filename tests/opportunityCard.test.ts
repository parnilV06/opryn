import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  escapeMarkdownV2,
  formatOpportunityCard,
  type OpportunityCard,
} from '../src/bot/formatters/opportunity.js';
import {
  appliedItemKeyboard,
  opportunityCardKeyboard,
  paginationButtons,
  savedItemKeyboard,
} from '../src/bot/keyboards/opportunity.js';
import {
  MAX_CALLBACK_BYTES,
  callbackBytes,
  listPageApplied,
  listPageSaved,
  oppApply,
  oppDismiss,
  oppSave,
  oppUnsave,
} from '../src/bot/callbacks/contracts.js';
import { freshnessReason } from '../src/domain/matching/scoring.js';

const UUID = '123e4567-e89b-12d3-a456-426614174000';
const APPLY_URL = 'https://boards.greenhouse.io/razorpay/jobs/1001';
const NOW = new Date('2026-12-11T10:00:00.000Z');

function card(overrides: Partial<OpportunityCard> = {}): OpportunityCard {
  return {
    roleTitle: 'Frontend Engineering Intern',
    companyName: 'Razorpay',
    location: 'Bengaluru',
    workMode: 'HYBRID',
    compensationText: '₹40,000/mo',
    postedAt: null,
    discoveredAt: NOW,
    skills: ['React.js', 'C++', '.NET'],
    matchReasons: ['Matches React, TypeScript', 'Hybrid role'],
    ...overrides,
  };
}

test('escapeMarkdownV2 escapes every reserved character', () => {
  assert.equal(escapeMarkdownV2('C++'), 'C\\+\\+');
  assert.equal(escapeMarkdownV2('.NET'), '\\.NET');
  assert.equal(escapeMarkdownV2('₹40,000/mo'), '₹40,000/mo');
  assert.equal(escapeMarkdownV2('full-time'), 'full\\-time');
  assert.equal(escapeMarkdownV2('(remote)'), '\\(remote\\)');
  assert.equal(escapeMarkdownV2('snake_case'), 'snake\\_case');
  assert.equal(escapeMarkdownV2('end.'), 'end\\.');
  assert.equal(escapeMarkdownV2('wow!'), 'wow\\!');
  assert.equal(escapeMarkdownV2('a|b'), 'a\\|b');
});

test('a null compensation drops the 💰 segment and its separator', () => {
  const text = formatOpportunityCard(card({ compensationText: null }), NOW);

  assert.equal(text.includes('💰'), false);
  assert.equal(text.includes('\\|  \\|'), false, 'no dangling separator');
  assert.equal(text.split('\\|').length, 2, 'exactly one separator remains');
});

test('null postedAt falls back to Spotted today from discoveredAt', () => {
  const text = formatOpportunityCard(card({ postedAt: null, discoveredAt: NOW }), NOW);
  assert.ok(text.includes('Spotted today'));
  assert.equal(text.includes('Posted'), false);
});

test('a Remote location never repeats the work mode as Remote (REMOTE)', () => {
  const remote = formatOpportunityCard(card({ location: 'Remote', workMode: 'REMOTE' }), NOW);
  assert.ok(remote.includes('Remote'));
  assert.equal(remote.includes('REMOTE'), false);
  assert.equal(remote.includes('\\(Remote\\)'), false);

  const noCity = formatOpportunityCard(card({ location: '', workMode: 'REMOTE' }), NOW);
  assert.ok(noCity.includes('Remote'));
  assert.equal(noCity.includes('REMOTE'), false);

  const hybrid = formatOpportunityCard(card({ location: 'Bengaluru', workMode: 'HYBRID' }), NOW);
  assert.ok(hybrid.includes('Bengaluru \\(Hybrid\\)'));
  assert.equal(hybrid.includes('HYBRID'), false);

  const onsite = formatOpportunityCard(card({ location: 'Pune', workMode: 'ONSITE' }), NOW);
  assert.ok(onsite.includes('Pune \\(Onsite\\)'));
});

test('card header and match reasons use the same freshness wording', () => {
  const discoveredAt = new Date(NOW.getTime() - 21 * 3_600_000);
  const text = formatOpportunityCard(card({ postedAt: null, discoveredAt }), NOW);

  assert.ok(text.includes('Spotted 21h ago'));
  assert.equal(freshnessReason({ postedAt: null }, 21), 'Spotted 21h ago');
  assert.equal(freshnessReason({ postedAt: null }, 0.5), 'Spotted today');
  assert.equal(freshnessReason({ postedAt: NOW }, 0.5), 'Posted today');
});

test('a real postedAt wins over discoveredAt and keeps compensation', () => {
  const text = formatOpportunityCard(
    card({
      postedAt: new Date('2026-12-11T09:30:00.000Z'),
      discoveredAt: new Date('2026-12-01T00:00:00.000Z'),
      compensationText: '₹12–16 LPA',
    }),
    NOW,
  );

  assert.ok(text.includes('Posted today'));
  assert.equal(text.includes('Spotted'), false);
  assert.ok(text.includes('💰'));
  assert.ok(text.includes('₹12–16 LPA'));
});

test('card text escapes title, skills and match reasons', () => {
  const text = formatOpportunityCard(
    card({ roleTitle: 'C++ / .NET Developer', companyName: 'Acme (India)' }),
    NOW,
  );

  assert.ok(text.includes('C\\+\\+ / \\.NET Developer'));
  assert.ok(text.includes('Acme \\(India\\)'));
  assert.ok(text.includes('C\\+\\+'));
  assert.ok(text.includes('\\.NET'));
  assert.ok(text.includes('Matches React, TypeScript'));
});

test('card keyboard layout: apply row then the state action row', () => {
  const keyboard = opportunityCardKeyboard(UUID, APPLY_URL, 'default');
  assert.equal(keyboard.inline_keyboard.length, 2);

  const applyRow = keyboard.inline_keyboard[0] ?? [];
  const applyButton = applyRow[0];
  assert.ok(applyButton !== undefined);
  assert.ok('url' in applyButton);
  assert.equal(applyButton.url, APPLY_URL);

  const callbacks = (keyboard.inline_keyboard[1] ?? []).map((button) =>
    'callback_data' in button ? button.callback_data : undefined,
  );
  assert.deepEqual(callbacks, [oppSave(UUID), oppDismiss(UUID)]);

  const saved = opportunityCardKeyboard(UUID, APPLY_URL, 'saved');
  assert.deepEqual(
    (saved.inline_keyboard[1] ?? []).map((button) =>
      'callback_data' in button ? button.callback_data : undefined,
    ),
    [oppUnsave(UUID), oppDismiss(UUID)],
  );

  const applied = opportunityCardKeyboard(UUID, APPLY_URL, 'applied');
  assert.deepEqual(
    (applied.inline_keyboard[1] ?? []).map((button) =>
      'callback_data' in button ? button.callback_data : undefined,
    ),
    [oppApply(UUID)],
  );

  const dismissed = opportunityCardKeyboard(UUID, APPLY_URL, 'dismissed');
  assert.equal(dismissed.inline_keyboard.length, 1);
});

test('list and pagination keyboards use the documented payloads', () => {
  const savedRow = savedItemKeyboard(UUID, APPLY_URL).inline_keyboard.flat();
  assert.deepEqual(
    savedRow.map((button) => ('callback_data' in button ? button.callback_data : undefined)),
    [undefined, oppApply(UUID), oppUnsave(UUID)],
  );

  const appliedRow = appliedItemKeyboard(UUID, APPLY_URL).inline_keyboard.flat();
  assert.deepEqual(
    appliedRow.map((button) => ('callback_data' in button ? button.callback_data : undefined)),
    [undefined, oppUnsave(UUID)],
  );

  const page = paginationButtons(2, 3, 'saved').inline_keyboard.flat();
  assert.deepEqual(
    page.map((button) => ('callback_data' in button ? button.callback_data : undefined)),
    [listPageSaved(1), listPageSaved(3)],
  );

  const last = paginationButtons(3, 3, 'applied').inline_keyboard.flat();
  assert.deepEqual(
    last.map((button) => ('callback_data' in button ? button.callback_data : undefined)),
    [listPageApplied(2)],
  );
});

test('every Phase 5 callback payload stays at or under 64 bytes', () => {
  assert.equal(UUID.length, 36);

  const payloads = [
    oppSave(UUID),
    oppUnsave(UUID),
    oppApply(UUID),
    oppDismiss(UUID),
    listPageSaved(1),
    listPageSaved(99),
    listPageApplied(1),
    listPageApplied(99),
    ...[
      opportunityCardKeyboard(UUID, APPLY_URL, 'default'),
      opportunityCardKeyboard(UUID, APPLY_URL, 'saved'),
      opportunityCardKeyboard(UUID, APPLY_URL, 'applied'),
      savedItemKeyboard(UUID, APPLY_URL),
      appliedItemKeyboard(UUID, APPLY_URL),
      paginationButtons(1, 2, 'saved'),
      paginationButtons(2, 3, 'applied'),
    ].flatMap((keyboard) =>
      keyboard.inline_keyboard
        .flat()
        .map((button) => ('callback_data' in button ? button.callback_data : undefined))
        .filter((data): data is string => data !== undefined),
    ),
  ];

  for (const payload of payloads) {
    assert.ok(callbackBytes(payload) <= MAX_CALLBACK_BYTES, `${payload} is too long`);
  }
});
