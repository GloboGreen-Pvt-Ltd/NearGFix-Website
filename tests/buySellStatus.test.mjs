import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/lib/buySellStatus.js';

test('allowedActions follows the server list only', () => {
  assert.deepEqual(S.allowedActions({ allowedActions: ['payout', 'RECORD_PAYOUT', 'complete'] }, S.PURCHASE_ACTIONS).map((x) => x.key), ['RECORD_PAYOUT', 'COMPLETE']);
  assert.deepEqual(S.allowedActions({}, S.PURCHASE_ACTIONS), []);
  assert.deepEqual(S.allowedActions(null, S.ENQUIRY_ACTIONS), []);
});

test('statusInfo labels known and unknown statuses', () => {
  assert.equal(S.statusInfo(S.SELL_ORDER_STATUS, 'delivery_failed').label, 'Delivery Failed');
  assert.equal(S.statusInfo(S.LISTING_STATUS, 'INACTIVE').label, 'Paused');
  assert.equal(S.statusInfo(S.PURCHASE_STATUS, 'NEW_THING').label, 'New thing');
  assert.equal(S.statusInfo(S.PURCHASE_STATUS, null).label, '—');
});

test('every tab status is a known status, each exactly once', () => {
  for (const [map, tabs] of [[S.SELL_ORDER_STATUS, S.SELL_ORDER_TABS], [S.PURCHASE_STATUS, S.PURCHASE_TABS]]) {
    const listed = tabs.flatMap((t) => t.statuses);
    assert.equal(new Set(listed).size, listed.length);
    listed.forEach((s) => assert.ok(map[s], s));
    assert.equal(listed.length, Object.keys(map).length);
  }
  assert.equal(S.tabFor(S.SELL_ORDER_TABS, 'RETURNED'), 'CLOSED');
});

test('listing transitions mirror SellRules', () => {
  assert.deepEqual(S.LISTING_TRANSITIONS.DRAFT, ['ACTIVE']);
  assert.equal(S.LISTING_TRANSITIONS.RESERVED, undefined);
});
