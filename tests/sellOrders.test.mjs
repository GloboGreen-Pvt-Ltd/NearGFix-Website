import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as O from '../src/lib/sellOrders.js';
import { installFetch, fresh } from './helpers.mjs';

const home = (status, extra = {}) => ({ id: 'o1', status, fulfilmentType: 'HOME_DELIVERY', paymentStatus: 'PENDING', totalAmount: 24999, ...extra });
const visit = (status, extra = {}) => ({ id: 'o2', status, fulfilmentType: 'VISIT_SHOP', paymentStatus: 'PENDING', totalAmount: 39999, ...extra });

test('tabs map every backend status exactly once', () => {
  const all = O.ORDER_TABS.flatMap((t) => t.statuses);
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(all.sort(), ['ACCEPTED', 'ASSIGNED', 'CANCELLED', 'COMPLETED', 'CONFIRMED', 'DELIVERED', 'DELIVERY_FAILED', 'OUT_FOR_DELIVERY', 'PICKED_UP', 'PLACED', 'REJECTED', 'RETURNED']);
  assert.deepEqual(O.orderCounts([home('PLACED'), home('DELIVERED'), visit('COMPLETED'), home('RETURNED'), home('OUT_FOR_DELIVERY'), { status: 'WEIRD' }]), { NEW: 1, PROGRESS: 1, DONE: 2, CLOSED: 1, CANCELLED: 0, ALL: 6 });
});

test('order actions follow the server gates', () => {
  assert.deepEqual(O.orderActions(home('PLACED')), { confirm: true, reject: true, assign: false, reassign: false, handover: false, returnReceived: false });
  assert.equal(O.orderActions(home('CONFIRMED')).assign, true);
  assert.equal(O.orderActions(home('CONFIRMED')).handover, false);
  assert.equal(O.orderActions(visit('CONFIRMED')).assign, false); // visit-shop has no delivery employee
  assert.equal(O.orderActions(visit('CONFIRMED')).handover, true);
  assert.equal(O.orderActions(home('ACCEPTED', { assignedStaffUserId: 'u' })).reassign, true);
  assert.equal(O.orderActions(home('PICKED_UP')).assign, false);
  assert.equal(O.orderActions(home('DELIVERY_FAILED')).returnReceived, true);
  assert.equal(O.orderActions(home('DELIVERY_FAILED')).assign, true);
  for (const s of ['DELIVERED', 'COMPLETED', 'RETURNED', 'REJECTED', 'CANCELLED', 'OUT_FOR_DELIVERY']) {
    assert.ok(Object.values(O.orderActions(home(s))).every((v) => !v), s);
  }
  // No DELIVERED → COMPLETED transition exists
  assert.equal(Object.values(O.orderActions(home('DELIVERED', { paymentStatus: 'PAID' }))).some(Boolean), false);
});

test('pickup PIN only while ASSIGNED / ACCEPTED with a PIN', () => {
  assert.ok(O.pinVisible(home('ASSIGNED', { pickupPin: '1234' })));
  assert.ok(!O.pinVisible(home('ASSIGNED')));
  assert.ok(!O.pinVisible(home('PICKED_UP', { pickupPin: '1234' })));
  assert.ok(!O.pinVisible(visit('CONFIRMED', { pickupPin: '1234' })));
});

test('receipt eligibility: paid + DELIVERED (home) / COMPLETED (visit) only', () => {
  assert.ok(O.receiptEligible(home('DELIVERED', { paymentStatus: 'PAID' })));
  assert.ok(O.receiptEligible(visit('COMPLETED', { paymentStatus: 'PAID' })));
  assert.ok(!O.receiptEligible(home('DELIVERED')));
  assert.ok(!O.receiptEligible(home('COMPLETED', { paymentStatus: 'PAID' })));
  assert.ok(!O.receiptEligible(visit('CONFIRMED', { paymentStatus: 'PAID' })));
});

test('handover validation: exact amount and 4-digit OTP', () => {
  assert.deepEqual(O.handoverErrors({ amount: '39,999', otp: '1234' }, 39999), {});
  assert.deepEqual(O.handoverErrors({ amount: '39999.00', otp: '0007' }, 39999), {});
  assert.equal(O.handoverErrors({ amount: '', otp: '1234' }, 39999).amount, 'Enter the amount collected');
  assert.match(O.handoverErrors({ amount: '39998', otp: '1234' }, 39999).amount, /exactly ₹39,999/);
  assert.equal(O.handoverErrors({ amount: '39999', otp: '123' }, 39999).otp, 'Enter the 4-digit customer OTP');
  assert.equal(O.handoverErrors({ amount: '39999', otp: '12a4' }, 39999).otp, 'Enter the 4-digit customer OTP');
});

test('employee eligibility: active + checked in, with active load', () => {
  const staff = O.assignableStaff(
    [{ userId: 'a', name: 'Ravi', checkedIn: true }, { userId: 'b', name: 'Off', checkedIn: false }, { userId: 'c', isActive: false }, { name: 'no id' }, { userId: 'd', name: 'Mani' }],
    [{ assignedStaffUserId: 'a', status: 'ACCEPTED' }, { assignedStaffUserId: 'a', status: 'DELIVERED' }],
  );
  assert.deepEqual(staff.map((s) => [s.userId, s.active]), [['a', 1], ['d', 0]]);
});

test('timeline: home flow with events, exits shown separately', () => {
  const o = home('DELIVERY_FAILED', { events: [
    { status: 'PLACED', at: '2026-11-30T04:00:00Z', role: 'CUSTOMER' },
    { status: 'CONFIRMED', at: '2026-11-30T04:10:00Z', role: 'SHOP' },
    { status: 'ASSIGNED', at: '2026-11-30T04:20:00Z', role: 'SHOP' },
    { status: 'DELIVERY_FAILED', at: '2026-11-30T06:00:00Z', role: 'STAFF', note: 'Customer not home' },
  ] });
  const t = O.orderTimeline(o);
  assert.deepEqual(t.steps.slice(0, 4).map((s) => s.state), ['done', 'done', 'done', 'pending']);
  assert.equal(t.steps.length, O.HOME_FLOW.length);
  assert.deepEqual(t.exits.map((e) => [e.status, e.note]), [['DELIVERY_FAILED', 'Customer not home']]);
  const v = O.orderTimeline(visit('COMPLETED', { events: [{ status: 'PLACED' }, { status: 'CONFIRMED' }, { status: 'COMPLETED' }] }));
  assert.deepEqual(v.steps.map((s) => [s.status, s.state]), [['PLACED', 'done'], ['CONFIRMED', 'done'], ['COMPLETED', 'done']]);
  assert.equal(O.orderTimeline(home('CONFIRMED')).steps[1].state, 'current');
});

test('order search', () => {
  const list = [home('PLACED', { orderNumber: 'NGF-BUY-000123', productTitle: 'iPhone 11', customerName: 'Arun' }), visit('PLACED', { productTitle: 'Galaxy S24' })];
  assert.equal(O.searchOrders(list, '000123').length, 1);
  assert.equal(O.searchOrders(list, 'arun').length, 1);
  assert.equal(O.searchOrders(list, 'galaxy').length, 1);
  assert.equal(O.searchOrders(list, '').length, 2);
});

test('enquiry offer validation, labels and confirm choices', () => {
  assert.equal(O.offerError('24000'), null);
  assert.equal(O.offerError('0'), 'Enter an amount greater than ₹0.');
  assert.equal(O.offerError(''), 'Enter an amount greater than ₹0.');
  assert.equal(O.offerError('-5'), 'Enter an amount greater than ₹0.');
  assert.equal(O.offerError('99999999999'), 'Amount is too large.');
  assert.equal(O.offerLabel({ lastOfferBy: 'BUYER' }), 'Counter Offer');
  assert.equal(O.offerLabel({ lastOfferBy: 'SHOP' }), 'Update Quote');
  assert.equal(O.offerLabel({}), 'Send Quote');
  assert.deepEqual(O.enquiryAmount({ agreedAmount: 5, lastOfferAmount: 6 }), { label: 'Agreed price', amount: 5 });
  assert.deepEqual(O.enquiryAmount({ lastOfferAmount: 6, lastOfferBy: 'BUYER' }), { label: 'Buyer offer', amount: 6 });
  assert.equal(O.enquiryAmount({}), null);
  assert.deepEqual(O.confirmChoices({ product: { fulfilmentOptions: ['SHIPPING', 'PICKUP', 'DRONE'] } }).map((c) => c.key), ['SHIPPING', 'PICKUP']);
  assert.deepEqual(O.confirmChoices({ product: {} }).map((c) => c.key), ['PICKUP']);
  assert.equal(O.historyLine({ author: 'BUYER', action: 'COUNTER', amount: 24000 }), 'Buyer countered with ₹24,000');
  assert.equal(O.historyLine({ author: 'SYSTEM', action: 'CANCEL', note: 'Sold out' }), 'System cancelled');
});

test('enquiry and order API calls hit the right endpoints with the right bodies', async () => {
  const calls = installFetch(() => ({ status: 200, body: { id: 'x' } }));
  const api = await fresh('../src/lib/buySellApi.js');
  await api.sellApi.listEnquiries({ status: 'HISTORY', kind: 'PURCHASE_REQUEST', page: 1, size: 20 });
  await api.sellApi.sendOffer('e1', { amount: 100, note: null });
  await api.sellApi.rejectEnquiry('e1', { reason: 'Sold elsewhere' });
  await api.sellApi.confirmEnquiry('e1', { fulfilment: 'PICKUP' });
  await api.sellApi.orderAction('o1', 'handover', { amountCollected: 100, otp: '1234', paymentRef: 'CASH' });
  await api.sellApi.orderAction('o1', 'return-received', {});
  const MP = 'https://api.test/marketplace';
  assert.deepEqual(calls.map((c) => [c.method, c.url.replace(MP, ''), c.body]), [
    ['GET', '/shop/marketplace/enquiries?status=HISTORY&kind=PURCHASE_REQUEST&page=1&size=20', undefined],
    ['POST', '/shop/marketplace/enquiries/e1/offers', { amount: 100, note: null }],
    ['POST', '/shop/marketplace/enquiries/e1/reject', { reason: 'Sold elsewhere' }],
    ['POST', '/shop/marketplace/enquiries/e1/confirm', { fulfilment: 'PICKUP' }],
    ['POST', '/shop/buy-orders/o1/handover', { amountCollected: 100, otp: '1234', paymentRef: 'CASH' }],
    ['POST', '/shop/buy-orders/o1/return-received', {}],
  ]);
});

test('invalid / unauthorized order actions surface server errors; unknown actions never sent', async () => {
  installFetch(() => ({ status: 409, body: { message: 'Not allowed while order is DELIVERED' } }));
  let api = await fresh('../src/lib/buySellApi.js');
  await assert.rejects(api.sellApi.orderAction('o1', 'confirm', {}), (e) => e.status === 409 && /Not allowed/.test(e.message));
  installFetch(() => ({ status: 400, body: { message: 'Invalid customer OTP' } }));
  api = await fresh('../src/lib/buySellApi.js');
  await assert.rejects(api.sellApi.orderAction('o1', 'handover', { otp: '0000' }), (e) => e.message === 'Invalid customer OTP');
  const calls = installFetch(() => ({ status: 403 }));
  api = await fresh('../src/lib/buySellApi.js');
  await assert.rejects(api.sellApi.orderAction('o1', 'complete', {}));
  assert.equal(calls.length, 0);
  await assert.rejects(api.sellApi.getOrder('o1'), (e) => e.status === 403);
});

test('delivery management tabs (app Assign Pickup): home-delivery orders only', () => {
  const list = [home('CONFIRMED'), home('DELIVERY_FAILED'), home('ASSIGNED'), home('OUT_FOR_DELIVERY'), home('DELIVERED'), visit('CONFIRMED'), home('PLACED')];
  assert.deepEqual(O.assignCounts(list), { ALL: 4, READY: 2, ASSIGNED: 1, ACCEPTED: 1, DELIVERED: 1 });
  assert.ok(!O.inAssignTab(visit('CONFIRMED'), 'READY'));
  assert.deepEqual(O.ORDER_TAB_BAR.map((t) => t.key), ['ALL', 'NEW', 'PROGRESS', 'DONE', 'CLOSED', 'CANCELLED']);
});
