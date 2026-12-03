import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOBILE_ACTIONS, appLink, handoffUrl } from '../src/lib/appHandoff.js';

const ID = '5441f647-4ac1-4102-a624-943549d1726a';

test('handoff link carries only the order id and the action', () => {
  const u = new URL(handoffUrl('https://shop.neargfix.com', { id: ID, action: 'inspect' }));
  assert.equal(u.pathname, '/app/open/');
  assert.deepEqual([...u.searchParams.keys()].sort(), ['action', 'app', 'id', 'to']);
  assert.equal(u.searchParams.get('id'), ID);
  assert.equal(u.searchParams.get('action'), 'inspect');
});

test('deep link opens the order screen in the right app', () => {
  assert.equal(appLink({ id: ID, action: 'handover' }), `neargfix-partner://buy-order/${ID}?action=handover`);
  assert.equal(appLink({ app: 'employee', id: ID, action: 'pickup' }), `neargfix-employee://buy-order/${ID}?action=pickup`);
  assert.equal(MOBILE_ACTIONS.pickup.app, 'employee');
});

test('rejects anything that is not an order id or a known action', () => {
  assert.equal(handoffUrl('https://x', { id: '9000000003', action: 'inspect' }), null); // a phone number is not an id
  assert.equal(handoffUrl('https://x', { id: `${ID}&token=abc`, action: 'inspect' }), null);
  assert.equal(appLink({ id: ID, action: 'tpin' }), null);
  assert.equal(appLink({ app: 'admin', id: ID, action: 'inspect' }), null);
});
