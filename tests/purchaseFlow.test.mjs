import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../src/lib/purchaseFlow.js';
import { installFetch, fresh } from './helpers.mjs';

const VALID_IMEI = '490154203237518'; // passes Luhn

test('P5 actions come only from allowedActions', () => {
  const a = F.purchaseActionsP5({ allowedActions: ['APPROVE_PICKUP_REVISION', 'REJECT_PICKUP_REVISION', 'RECEIVE', 'record_payout', 'SCHEDULE'] });
  assert.equal(a.approvePickupRevision, true);
  assert.equal(a.rejectPickupRevision, true);
  assert.equal(a.receive, true);
  assert.equal(a.recordPayout, true);
  assert.equal(a.complete, false);
  assert.equal(a.confirmPrice, false);
  assert.ok(Object.values(F.purchaseActionsP5({})).every((v) => v === false));
});

test('customer vs employee comparison, IMEI row and failed checks', () => {
  const p = {
    imei: '490154203237518',
    pickupInspection: {
      compare: [{ key: 'storage', label: 'Storage', listing: '128 GB', actual: '64 GB', match: false }, { key: 'color', label: 'Color', listing: 'Black', actual: 'Black', match: true }],
      checks: [{ key: 'SCREEN', label: 'Screen', result: 'FAIL', ok: false, note: 'Crack' }, { key: 'imei', label: 'IMEI', result: 'PASS', value: '356938035643809' }],
      imei: null,
    },
  };
  const rows = F.compareRows(p);
  assert.deepEqual(rows.map((r) => [r.key, r.mismatch]), [['storage', true], ['color', false], ['imei', true]]);
  assert.deepEqual(F.failedChecks(p), [{ label: 'Screen', note: 'Crack' }]);
  assert.deepEqual(F.inspectionReasons(p), ['Storage: listed 128 GB, found 64 GB', 'IMEI: listed 490154203237518, found 356938035643809', 'Screen failed — Crack']);
  assert.deepEqual(F.compareRows({}), []);
});

test('IMEI verification: Luhn and handover match', () => {
  assert.ok(F.luhnOk(VALID_IMEI));
  assert.ok(!F.luhnOk('490154203237519'));
  assert.ok(!F.luhnOk('12345'));
  const p = { pickupInspection: { imei: '4901 5420 3237 518' } };
  assert.equal(F.expectedImei(p), VALID_IMEI);
  assert.deepEqual(F.receiveErrors({ imei: VALID_IMEI, orderVerified: true, conditionVerified: true }, p), {});
  assert.equal(F.receiveErrors({ imei: '', orderVerified: true, conditionVerified: true }, p).imei, 'Enter the IMEI on the device to verify the handover');
  assert.equal(F.receiveErrors({ imei: '356938035643809', orderVerified: true, conditionVerified: true }, p).imei, 'Does not match the inspected IMEI');
  assert.match(F.receiveErrors({ imei: VALID_IMEI, orderVerified: false, conditionVerified: true }, p).verify, /Verify the order ID/);
  assert.deepEqual(F.receiveErrors({ orderVerified: true, conditionVerified: true }, {}), {}); // no IMEI on record
});

test('shop inspection validation (server messages)', () => {
  const ok = { imei: VALID_IMEI, modelVerified: true, condition: 'Good', checks: { display: true }, batteryHealth: '88', photos: ['https://a/1.jpg', 'https://a/2.jpg'] };
  assert.deepEqual(F.inspectionErrors(ok), {});
  assert.equal(F.inspectionErrors({ ...ok, imei: '490154203237519' }).imei, 'Enter a valid 15-digit IMEI');
  assert.match(F.inspectionErrors({ ...ok, imei: '', serial: 'AB1' }).imei, /serial number/);
  assert.deepEqual(F.inspectionErrors({ ...ok, imei: '', serial: 'C02XK1AB' }), {});
  assert.equal(F.inspectionErrors({ ...ok, modelVerified: null }).modelVerified, 'Confirm whether the model matches');
  assert.equal(F.inspectionErrors({ ...ok, modelVerified: false }).notes, 'Describe the model mismatch in the notes');
  assert.equal(F.inspectionErrors({ ...ok, condition: 'Mint' }).condition, 'Choose the device condition');
  assert.equal(F.inspectionErrors({ ...ok, checks: {} }).display, 'Check the display');
  assert.equal(F.inspectionErrors({ ...ok, batteryHealth: '0' }).batteryHealth, 'Battery health must be 1–100%');
  assert.equal(F.inspectionErrors({ ...ok, batteryHealth: '101' }).batteryHealth, 'Battery health must be 1–100%');
  assert.equal(F.inspectionErrors({ ...ok, photos: ['https://a/1.jpg', 'https://a/1.jpg'] }).photos, 'Add at least 2 device photos');
  assert.equal(F.inspectionErrors({ ...ok, photos: Array.from({ length: 9 }, (_, i) => `https://a/${i}`) }).photos, 'Add up to 8 photos');
  const body = F.inspectionBody({ ...ok, checks: { display: true, touch: false, cameras: undefined }, accessories: ['Box', 'Box', ' Charger '], notes: '  fine ' });
  assert.deepEqual(body.checks, { display: true, touch: false });
  assert.deepEqual(body.accessories, ['Box', 'Charger']);
  assert.equal(body.batteryHealth, 88);
  assert.equal(body.notes, 'fine');
  assert.equal(body.serial, null);
});

test('price revision rules: doorstep (≥5) vs shop (≥10)', () => {
  assert.deepEqual(F.pickupReviseErrors({ amount: '15000', reason: 'Back cracked' }, 18000), {});
  assert.equal(F.pickupReviseErrors({ amount: '18000', reason: 'Back cracked' }, 18000).amount, 'That’s the accepted quote — approve the quote instead');
  assert.equal(F.pickupReviseErrors({ amount: '0', reason: 'xxxxx' }, 18000).amount, 'Enter the final price');
  assert.equal(F.pickupReviseErrors({ amount: '20000000', reason: 'xxxxx' }, 18000).amount, 'That price looks too high');
  assert.equal(F.pickupReviseErrors({ amount: '1', reason: 'abc' }, 18000).reason, 'Explain the price (at least 5 characters)');
  assert.deepEqual(F.shopReviseErrors({ amount: '15000', reason: 'Battery at 70 percent' }, 18000), {});
  assert.equal(F.shopReviseErrors({ amount: '15000', reason: 'too short' }, 18000).reason, 'Explain the revision (at least 10 characters)');
  assert.match(F.shopReviseErrors({ amount: '18000', reason: 'xxxxxxxxxxxx' }, 18000).amount, /same as the quote/);
  assert.equal(F.reinspectError('ab'), 'Tell the pickup person what to re-check');
  assert.equal(F.reinspectError('Check camera'), null);
  assert.equal(F.rejectRevisionError(''), 'Tell the pickup person why');
});

test('payout recording rules: UPI / BANK / CASH', () => {
  assert.deepEqual(F.payoutErrors({ method: 'UPI', account: 'ravi@okhdfc', reference: 'UTR123456' }), {});
  assert.deepEqual(F.payoutErrors({ method: 'UPI', account: '', reference: 'UTR123456' }), {});
  assert.equal(F.payoutErrors({ method: 'UPI', account: 'ravi', reference: 'UTR123456' }).account, 'Enter a valid UPI ID (name@bank)');
  assert.equal(F.payoutErrors({ method: 'UPI', reference: '' }).reference, 'Enter the transaction reference (UTR, 6–30 letters/digits)');
  assert.deepEqual(F.payoutErrors({ method: 'BANK', account: '123456789012/HDFC0001234', reference: 'NEFT998877' }), {});
  assert.equal(F.payoutErrors({ method: 'BANK', account: '12ab', reference: 'NEFT998877' }).account, 'Enter the account number (optionally /IFSC)');
  assert.deepEqual(F.payoutErrors({ method: 'CASH' }), {});
  assert.equal(F.payoutErrors({ method: 'CASH', reference: 'ab' }).reference, 'The reference must be 6–30 letters/digits');
  assert.equal(F.payoutErrors({ method: 'CHEQUE' }).method, 'Choose UPI, bank transfer or cash');
});

test('timeline: doorstep vs shop visit, from real timestamps only', () => {
  const door = F.purchaseTimeline({ fulfilment: 'PICKUP', createdAt: 't0', pickupDate: '2026-12-01', pickupSlotStart: '10:00:00', pickup: { assignedAt: 't1', inspectedAt: 't2', receivedAt: 't3' }, payment: { recordedAt: 't2b', paidAt: 't4' }, completedAt: 't5' });
  assert.ok(door.find((s) => s.label === 'Inspection submitted').done);
  assert.ok(!door.find((s) => s.label === 'Journey started').done);
  assert.ok(door.find((s) => s.label === 'Purchase completed').done);
  assert.ok(!door.some((s) => s.label === 'Shop inspection'));
  const visit = F.purchaseTimeline({ fulfilment: 'SHOP_VISIT', createdAt: 't0', inspectedAt: 't1', payment: { recordedAt: 't2' } });
  assert.ok(!visit.some((s) => s.label === 'Pickup assigned'));
  assert.deepEqual(visit.filter((s) => s.done).map((s) => s.label), ['Quote accepted', 'Shop inspection', 'Payment recorded']);
});

test('receipt eligibility and number', () => {
  assert.ok(F.receiptEligible({ status: 'COMPLETED', payment: { status: 'PAID' } }));
  assert.ok(!F.receiptEligible({ status: 'PAID', payment: { status: 'PAID' } }));
  assert.ok(!F.receiptEligible({ status: 'COMPLETED', payment: { status: 'AWAITING_CONFIRMATION' } }));
  assert.equal(F.receiptNo({ orderNumber: 'SELL-1001' }), 'SELL-1001');
  assert.equal(F.receiptNo({ id: 'abcdef12-3456' }), 'ABCDEF12');
});

test('P5 steps go to the existing endpoints; payload passthrough; server errors surface', async () => {
  const calls = installFetch(() => ({ status: 200, body: { id: 'P' } }));
  const api = await fresh('../src/lib/buySellApi.js');
  const steps = [
    ['pickup-revision/approve', {}], ['pickup-revision/reject', { reason: 'Recheck' }], ['pickup-price/confirm', {}],
    ['pickup-price/revise', { amount: 15000, reason: 'Back cracked' }], ['pickup-reinspect', { reason: 'Camera' }],
    ['receive', { imei: VALID_IMEI, orderVerified: true, conditionVerified: true }], ['inspection', { condition: 'Good' }],
    ['price/confirm', {}], ['price/revise', { amount: 1, reason: 'xxxxxxxxxx' }], ['payout', { method: 'CASH', account: null, reference: null }], ['complete', {}],
  ];
  for (const [s, b] of steps) await api.buyApi.purchaseStep('P', s, b);
  await api.buyApi.purchaseStep('P', 'receive', null); // shop visit: no body
  assert.deepEqual(calls.map((c) => c.url.replace('https://api.test/order/sell-orders/shop-purchases/P/', '')), [...steps.map(([s]) => s), 'receive']);
  assert.deepEqual(calls.at(-1).body, {});
  installFetch(() => ({ status: 409, body: { message: "The IMEI doesn't match the device inspected at the customer's place" } }));
  const api2 = await fresh('../src/lib/buySellApi.js');
  await assert.rejects(api2.buyApi.purchaseStep('P', 'receive', { imei: '1' }), (e) => e.status === 409 && /IMEI doesn't match/.test(e.message));
  installFetch(() => ({ status: 403, body: { message: 'Only shop owners can manage purchases' } }));
  const api3 = await fresh('../src/lib/buySellApi.js');
  await assert.rejects(api3.buyApi.purchaseStep('P', 'complete', {}), (e) => e.status === 403);
  await assert.rejects(api3.buyApi.purchaseStep('P', 'mark-paid', {}));
});
