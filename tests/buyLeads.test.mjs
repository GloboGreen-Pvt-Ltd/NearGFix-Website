import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/lib/buyLeads.js';
import { installFetch, fresh } from './helpers.mjs';

test('customer request filtering: only CUSTOMER listings from the nearby feed', () => {
  assert.equal(B.isCustomerRequest({ sellerType: 'CUSTOMER', source: 'listing' }), true);
  assert.equal(B.isCustomerRequest({ sellerType: 'CUSTOMER', source: 'product' }), false);
  assert.equal(B.isCustomerRequest({ sellerType: 'SHOP', source: 'listing' }), false);
  assert.equal(B.isCustomerRequest({ sellerType: 'customer' }), true);
});

test('request buckets (app requestBucket)', () => {
  assert.equal(B.requestBucket({}, null, null), 'NEW');
  assert.equal(B.requestBucket({}, { quotationStatus: 'PROPOSED', orderStatus: 'AWAITING_QUOTATION' }), 'QUOTED');
  assert.equal(B.requestBucket({}, { quotationStatus: 'PROPOSED', orderStatus: 'SELL_CONFIRMED' }), 'CLOSED'); // another shop chosen
  assert.equal(B.requestBucket({}, { quotationStatus: 'ACCEPTED' }), 'ACCEPTED');
  assert.equal(B.requestBucket({}, { quotationStatus: 'REJECTED' }), 'CLOSED');
  assert.equal(B.requestBucket({}, null, { status: 'PICKUP_SCHEDULED' }), 'ACCEPTED');
  assert.equal(B.requestBucket({}, null, { status: 'COMPLETED' }), 'CLOSED');
});

test('quotation status mapping (BuyLeadQuoteScreen.stateOf) and quoting window', () => {
  assert.equal(B.quoteState(null), 'NONE');
  assert.equal(B.quoteState({ status: 'PROPOSED' }, 'AWAITING_QUOTATION'), 'WAITING');
  assert.equal(B.quoteState({ status: 'ACCEPTED' }, 'SELL_CONFIRMED'), 'ACCEPTED');
  assert.equal(B.quoteState({ status: 'REJECTED' }, 'SELL_CONFIRMED'), 'LOST');
  assert.equal(B.quoteState({ status: 'PROPOSED' }, 'SELL_CONFIRMED'), 'LOST');
  assert.equal(B.quoteState({ status: 'PROPOSED' }, 'CANCELLED'), 'CANCELLED');
  assert.ok(B.canQuote('NONE') && B.canQuote('WAITING'));
  assert.ok(!B.canQuote('ACCEPTED') && !B.canQuote('LOST') && !B.canQuote('CANCELLED'));
});

test('quote amount validation (server messages)', () => {
  assert.equal(B.quoteError('18,500'), null);
  assert.equal(B.quoteError('0'), 'Enter a quote above ₹0');
  assert.equal(B.quoteError(''), 'Enter a quote above ₹0');
  assert.equal(B.quoteError('abc'), 'Enter a quote above ₹0');
  assert.equal(B.quoteError('10000001'), 'That quote looks too high');
  assert.equal(B.quoteError('10.555'), 'Use at most 2 decimal places');
});

test('fulfilment decoded from the server note', () => {
  assert.equal(B.fulfilmentFromNote('Visit the shop to sell · bring the box'), 'SHOP_VISIT');
  assert.equal(B.fulfilmentFromNote('Free pickup from your location'), 'PICKUP');
  assert.equal(B.fulfilmentFromNote(null), 'PICKUP');
  assert.equal(B.noteText('Visit the shop to sell · bring the box'), 'bring the box');
  assert.equal(B.noteText('Free pickup from your location'), '');
});

test('saved leads: toggle, cap, survives bad storage', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.deepEqual(B.readLeadCart(storage), []);
  B.toggleLead(storage, { id: 'a', productName: 'iPhone' });
  B.toggleLead(storage, { id: 'b' });
  assert.deepEqual(B.readLeadCart(storage).map((x) => x.id), ['b', 'a']);
  B.toggleLead(storage, { id: 'a' });
  assert.deepEqual(B.readLeadCart(storage).map((x) => x.id), ['b']);
  mem.set(B.LEAD_CART_KEY, '{broken');
  assert.deepEqual(B.readLeadCart(storage), []);
  assert.deepEqual(B.readLeadCart(null), []);
});

test('purchase tabs/counts and Buy Home stats', () => {
  const ps = [{ status: 'SELL_CONFIRMED', listingId: 'l1' }, { status: 'OUT_FOR_PICKUP' }, { status: 'COMPLETED', updatedAt: '2026-11-30T05:00:00Z' }, { status: 'COMPLETED', updatedAt: '2026-11-01T05:00:00Z' }, { status: 'CANCELLED' }];
  assert.deepEqual(B.purchaseCounts(ps), { NEW: 1, PROGRESS: 1, DONE: 2, CLOSED: 1 });
  const leads = [{ id: 'l1', sellerType: 'CUSTOMER' }, { id: 'l2', sellerType: 'CUSTOMER' }, { id: 'l3', sellerType: 'CUSTOMER' }, { id: 's', sellerType: 'SHOP' }];
  const s = B.buyStats({ leads, quotes: [{ listingId: 'l2' }], purchases: ps }, new Date('2026-11-30T12:00:00Z'));
  assert.deepEqual(s, { newRequests: 1, activeOrders: 2, completedToday: 1 });
});

test('scheduling: date/slot validation like the server', () => {
  const now = new Date('2026-11-30T06:30:00Z'); // 12:00 IST
  assert.equal(B.scheduleError({ date: '2026-12-01', slotStart: '10:00' }, now), null);
  assert.equal(B.scheduleError({ date: '2026-11-30', slotStart: '09:00' }, now), 'Pick a time in the future');
  assert.equal(B.scheduleError({ date: '2027-03-01', slotStart: '10:00' }, now), 'Pick a date within the next 60 days');
  assert.equal(B.scheduleError({ date: '', slotStart: '10:00' }, now), 'Pick a date and time slot');
  assert.equal(B.scheduleError({ date: '2026-12-01', slotStart: '10' }, now), 'Pick a date and time slot');
  const slots = B.timeSlots('2026-11-30', now);
  assert.equal(slots.length, 11);
  assert.deepEqual(slots.filter((x) => x.disabled).map((x) => x.start), ['09:00', '10:00', '11:00', '12:00']);
  assert.equal(slots[0].label, '9 AM – 10 AM');
  assert.ok(B.timeSlots('2026-12-01', now).every((x) => !x.disabled));
  assert.equal(B.nextDays(14, now).length, 14);
  assert.equal(B.nextDays(14, now)[0], '2026-11-30');
});

test('P4 actions: only schedule / fulfilment / assign / cancel, server-driven', () => {
  const p = { allowedActions: ['SCHEDULE', 'ASSIGN', 'CANCEL', 'RECORD_PAYOUT', 'INSPECT'], fulfilment: 'PICKUP' };
  assert.deepEqual(B.purchaseActionsP4(p), { schedule: true, assign: true, cancel: true, fulfilment: true });
  assert.equal(B.purchaseActionsP4({ ...p, fulfilment: 'SHOP_VISIT' }).assign, false);
  assert.deepEqual(B.purchaseActionsP4({ allowedActions: ['RECORD_PAYOUT', 'COMPLETE'] }), { schedule: false, assign: false, cancel: false, fulfilment: false });
  assert.deepEqual(B.purchaseActionsP4({}), { schedule: false, assign: false, cancel: false, fulfilment: false });
});

test('cancel needs a 5+ character reason', () => {
  assert.match(B.cancelError('no'), /at least 5/);
  assert.match(B.cancelError('    '), /at least 5/);
  assert.equal(B.cancelError('Customer sold it'), null);
});

test('pickup employee eligibility and on-job load', () => {
  const staff = B.pickupStaff(
    [{ id: 1, name: 'Ravi', userId: 'u1', checkedIn: true }, { id: 2, name: 'NoLogin' }, { id: 3, userId: 'u3', isActive: false }, { id: 4, userId: 'u4', checkedIn: false }, { id: 5, userId: 'u5' }],
    [{ pickupPersonId: 5, status: 'OUT_FOR_PICKUP' }, { pickupPersonId: 1, status: 'COMPLETED' }],
    1,
  );
  assert.deepEqual(staff.map((s) => [s.id, s.state, s.selectable, s.current]), [
    ['1', 'AVAILABLE', true, true], ['2', 'NO_LOGIN', false, false], ['3', 'INACTIVE', false, false], ['4', 'NOT_CHECKED_IN', false, false], ['5', 'ON_JOB', true, false],
  ]);
});

test('pickup tracking steps from timestamps', () => {
  const s = B.pickupSteps({ assignedAt: 't1', acceptedAt: 't2', otpVerifiedAt: 't5' });
  assert.deepEqual(s.map((x) => x.done), [true, true, false, true, true, false, false]);
  assert.equal(B.pickupSteps(null).every((x) => !x.done), true);
});

test('quote submit / purchase steps hit the right endpoints; unknown steps refused', async () => {
  const calls = installFetch(() => ({ status: 200, body: { revised: false } }));
  const api = await fresh('../src/lib/buySellApi.js');
  await api.buyApi.submitQuotation({ listingId: 'L', quotationPrice: 18500, note: null, fulfilment: 'SHOP_VISIT' });
  await api.buyApi.purchaseStep('P', 'schedule', { pickupDate: '2026-12-01', slotStart: '10:00', slotEnd: '11:00' });
  await api.buyApi.purchaseStep('P', 'fulfilment', { fulfilment: 'PICKUP' });
  await api.buyApi.purchaseStep('P', 'assign', { technicianId: '7' });
  await api.buyApi.purchaseStep('P', 'cancel', { reason: 'Customer sold it' });
  await assert.rejects(api.buyApi.purchaseStep('P', 'force-complete', {}));
  const O = 'https://api.test/order';
  assert.deepEqual(calls.map((c) => [c.method, c.url.replace(O, '')]), [
    ['POST', '/sell-orders/listing-quotations'],
    ['POST', '/sell-orders/shop-purchases/P/schedule'],
    ['POST', '/sell-orders/shop-purchases/P/fulfilment'],
    ['POST', '/sell-orders/shop-purchases/P/assign'],
    ['POST', '/sell-orders/shop-purchases/P/cancel'],
  ]);
  assert.equal(calls[0].body.fulfilment, 'SHOP_VISIT');
});

test('duplicate / closed quotation and unauthorized responses surface the server message', async () => {
  installFetch(() => ({ status: 409, body: { message: 'The customer has already chosen a quote for this device' } }));
  let api = await fresh('../src/lib/buySellApi.js');
  await assert.rejects(api.buyApi.submitQuotation({ listingId: 'L', quotationPrice: 1 }), (e) => e.status === 409 && /already chosen/.test(e.message));
  installFetch(() => ({ status: 403, body: { message: 'Only shop owners can send quotes' } }));
  api = await fresh('../src/lib/buySellApi.js');
  await assert.rejects(api.buyApi.myQuotations(), (e) => e.status === 403);
  assert.equal(api.buySellErrorMessage({ status: 403, message: 'Only shop owners can send quotes' }), 'Only shop owners can send quotes');
  installFetch(() => ({ status: 409, body: { message: "This employee hasn't checked in today (or has checked out). Ask them to check in from the Employee App." } }));
  api = await fresh('../src/lib/buySellApi.js');
  await assert.rejects(api.buyApi.purchaseStep('P', 'assign', { technicianId: '9' }), (e) => /checked in today/.test(e.message));
});

test('purchase "Active" view = New + In Progress; request tabs include All and Cart', () => {
  assert.ok(B.inPurchaseTab({ status: 'SELL_CONFIRMED' }, 'ACTIVE'));
  assert.ok(B.inPurchaseTab({ status: 'PAYMENT_PENDING' }, 'ACTIVE'));
  assert.ok(!B.inPurchaseTab({ status: 'COMPLETED' }, 'ACTIVE'));
  assert.ok(B.inPurchaseTab({ status: 'COMPLETED' }, 'DONE'));
  assert.deepEqual(B.REQUEST_TABS.map((t) => t.label), ['All', 'New', 'Quoted', 'Accepted', 'Closed', 'Cart']);
});
