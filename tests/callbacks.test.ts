import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_CALLBACK_BYTES,
  callbackBytes,
  sysCallbacks,
} from '../src/bot/callbacks/contracts.js';
import { deleteConfirmKeyboard } from '../src/bot/keyboards/account.js';
import { allPhase2Keyboards } from '../src/bot/keyboards/preferences.js';

function collectCallbacks(): { name: string; payloads: string[] }[] {
  const keyboards = [
    ...allPhase2Keyboards(),
    { name: 'deleteConfirm', keyboard: deleteConfirmKeyboard() },
  ];

  return keyboards.map(({ name, keyboard }) => ({
    name,
    payloads: keyboard.inline_keyboard
      .flat()
      .map((button) => ('callback_data' in button ? button.callback_data : undefined))
      .filter((data): data is string => data !== undefined),
  }));
}

test('every Phase 2 callback payload stays at or under 64 bytes', () => {
  for (const { name, payloads } of collectCallbacks()) {
    assert.ok(payloads.length > 0, `${name} has no callback buttons`);
    for (const payload of payloads) {
      assert.ok(
        callbackBytes(payload) <= MAX_CALLBACK_BYTES,
        `${name}: "${payload}" is ${callbackBytes(payload)} bytes`,
      );
    }
  }
});

test('callback payloads follow the namespace:action:target contract', () => {
  for (const { name, payloads } of collectCallbacks()) {
    for (const payload of payloads) {
      assert.match(payload, /^(pref|sys):[a-z_]+(:[A-Za-z0-9_.-]+)*$/, `${name}: ${payload}`);
      assert.ok(!payload.endsWith(':'), `${name}: ${payload}`);
    }
  }
});

test('each keyboard has unique callback payloads', () => {
  for (const { name, payloads } of collectCallbacks()) {
    assert.equal(new Set(payloads).size, payloads.length, `${name} has duplicate payloads`);
  }
});

test('delete confirmation uses the documented sys callback', () => {
  assert.equal(sysCallbacks.deleteConfirm, 'sys:del_ok:confirm');
  const deleteCallbacks = deleteConfirmKeyboard().inline_keyboard.flat();
  assert.deepEqual(
    deleteCallbacks.map((button) => ('callback_data' in button ? button.callback_data : undefined)),
    ['sys:del_ok:confirm', 'sys:del_cancel'],
  );
});
