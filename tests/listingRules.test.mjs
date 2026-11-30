import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../src/lib/listingRules.js';

const L = (over = {}) => R.normalizeListing({ id: 'aaaaaaaa-1111-2222-3333-444444444444', title: 'iPhone 11', price: 24999, quantity: 3, status: 'ACTIVE', imageUrl: 'a', extraImageUrls: ['b', 'c'], ...over });

test('normalizeStatus folds legacy statuses', () => {
  assert.equal(R.normalizeStatus('completed'), 'SOLD');
  assert.equal(R.normalizeStatus('CANCELLED'), 'INACTIVE');
  assert.equal(R.normalizeStatus(''), 'ACTIVE');
  assert.equal(R.normalizeStatus('RESERVED'), 'RESERVED');
});

test('normalizeListing applies sellMeta fallbacks', () => {
  const l = R.normalizeListing({ id: 'x', status: 'ACTIVE', imageUrl: 'a', extraImageUrls: ['a', 'b'], assessmentJson: JSON.stringify({ sellMeta: { quantity: 4, listingType: 'spare_part', clientRef: 'r1' } }) });
  assert.equal(l.quantity, 4);
  assert.equal(l.listingType, 'SPARE_PART');
  assert.equal(l.clientRef, 'r1');
  assert.deepEqual(l.images, ['a', 'b']);
  assert.equal(R.normalizeListing({ descriptionType: 'SPARE_PARTS' }).listingType, 'SPARE_PART');
  assert.equal(R.normalizeListing({ assessmentJson: '{bad json' }).listingType, 'DEVICE');
});

test('listingRef shortens the real backend id without inventing a format', () => {
  assert.equal(R.listingRef('3fa81c2d-0000-0000-0000-000000000000'), '3fa81c2d');
  assert.equal(R.listingRef(null), '—');
});

test('transitions match the server (SellRules)', () => {
  assert.ok(R.canTransition('DRAFT', 'ACTIVE'));
  assert.ok(!R.canTransition('DRAFT', 'SOLD'));
  assert.ok(R.canTransition('ACTIVE', 'SOLD'));
  assert.ok(!R.canTransition('RESERVED', 'SOLD'));
  assert.ok(!R.canTransition('SOLD', 'ACTIVE'));
  assert.ok(!R.canTransition('ACTIVE', 'ACTIVE'));
});

test('open orders index ignores closed orders and keeps newest', () => {
  const idx = R.openOrderIndex([
    { productId: 'p1', status: 'COMPLETED', createdAt: '2026-11-30' },
    { productId: 'p1', status: 'PLACED', createdAt: '2026-11-01', orderNumber: 'A' },
    { productId: 'p1', status: 'CONFIRMED', createdAt: '2026-11-02', orderNumber: 'B' },
    { productId: 'p2', status: 'CANCELLED' },
  ]);
  assert.equal(idx.get('p1').orderNumber, 'B');
  assert.ok(!idx.has('p2'));
});

test('ACTIVE listing actions', () => {
  const a = R.listingActions(L());
  assert.equal(a.edit, true); assert.equal(a.price, true); assert.equal(a.pause, true);
  assert.equal(a.markSold, true); assert.equal(a.delete, true); assert.equal(a.partialSale, true);
  assert.equal(a.activate, false); assert.equal(a.publish, false);
});

test('listing held by an open order (even PLACED) or RESERVED is locked', () => {
  const l = L();
  const idx = R.openOrderIndex([{ productId: l.id, status: 'PLACED' }]);
  for (const a of [R.listingActions(l, { orderIdx: idx }), R.listingActions(L({ status: 'RESERVED' }))]) {
    assert.equal(a.locked, true);
    for (const k of ['edit', 'delete']) assert.match(String(a[k]), /open order/);
    assert.notEqual(a.markSold, true);
    assert.notEqual(a.price, true);
  }
});

test('SOLD listing: view only', () => {
  const a = R.listingActions(L({ status: 'SOLD' }));
  assert.equal(a.edit, false); assert.equal(a.price, false); assert.equal(a.markSold, false); assert.equal(a.pause, false);
});

test('DRAFT publish is blocked with the server reasons until publishable', () => {
  assert.equal(R.listingActions(L({ status: 'DRAFT' })).publish, true);
  const bad = R.listingActions(L({ status: 'DRAFT', price: 0, imageUrl: null, extraImageUrls: [] }));
  assert.match(bad.publish, /Price must be greater than 0/);
  assert.match(bad.publish, /3 to 10 photos \(has 0\)/);
  assert.deepEqual(R.publishProblems({ title: 'x', price: 5, quantity: 1, listingType: 'SPARE_PART', images: [] }), []);
});

test('legacy mode disables v2-only actions with a reason', () => {
  const a = R.listingActions(L(), { mode: 'legacy' });
  assert.match(a.partialSale, /server update/);
  assert.match(a.moveToDraft, /server update/);
  assert.equal(a.markSold, true);
  assert.equal(R.listingActions(L({ quantity: 1 }), { mode: 'v2' }).partialSale, false);
});

test('price, sold quantity and IMEI validation', () => {
  assert.equal(R.priceError('24999'), null);
  assert.equal(R.priceError('1,250.50'), null);
  assert.match(R.priceError('0'), /greater than/);
  assert.match(R.priceError(''), /greater than/);
  assert.match(R.priceError('abc'), /greater than/);
  assert.match(R.priceError('10000001'), /too high/);
  assert.match(R.priceError('10.555'), /decimal/);
  assert.equal(R.soldQtyError('2', 3), null);
  assert.match(R.soldQtyError('0', 3), /at least 1/);
  assert.match(R.soldQtyError('4', 3), /Only 3/);
  assert.match(R.soldQtyError('1.5', 3), /at least 1/);
  assert.equal(R.imeiError(''), null);
  assert.equal(R.imeiError('356938035643809'), null);
  assert.match(R.imeiError('12345'), /15 digits/);
  assert.equal(R.imeiError('C02XK1ABJG5H', { mobile: false }), null);
  assert.match(R.imeiError('ab', { mobile: false }), /4–30/);
});

test('clientRef is unique and within the server limit', () => {
  const a = R.newClientRef();
  const b = R.newClientRef();
  assert.notEqual(a, b);
  assert.ok(a.length <= R.MAX_CLIENT_REF);
});

test('tabs, counts, filters, sort and pagination', () => {
  const rows = [
    L({ id: '1', updatedAt: '2026-11-01' }),
    L({ id: '2', status: 'RESERVED', price: 100, updatedAt: '2026-11-03' }),
    L({ id: '3', status: 'SOLD', updatedAt: '2026-11-02' }),
    L({ id: '4', status: 'DRAFT', title: 'Galaxy S21' }),
    L({ id: '5', status: 'ACTIVE', listingType: 'SPARE_PART', brandName: 'Apple' }),
  ];
  const idx = R.openOrderIndex([{ productId: '5', status: 'ASSIGNED' }]);
  const c = R.tabCounts(rows, idx);
  assert.deepEqual(c, { ALL: 5, ACTIVE: 1, ORDER: 2, SOLD: 1, DRAFT: 1, INACTIVE: 0 });
  assert.deepEqual(R.visibleTabs(c).map((t) => t.key), ['ALL', 'ACTIVE', 'ORDER', 'SOLD', 'DRAFT']);
  assert.deepEqual(R.filterListings(rows, { tab: 'ALL', q: 'galaxy' }).map((l) => l.id), ['4']);
  assert.deepEqual(R.filterListings(rows, { category: 'SPARE_PART' }).map((l) => l.id), ['5']);
  assert.deepEqual(R.filterListings(rows, { brand: 'Apple' }).map((l) => l.id), ['5']);
  assert.deepEqual(R.filterListings(rows, { q: 'aaaaaaaa-1111' }).length, 0);
  assert.deepEqual(R.filterListings([L()], { q: 'aaaaaaaa-1111' }).length, 1);
  assert.deepEqual(R.sortListings(rows.slice(0, 3), 'LATEST').map((l) => l.id), ['2', '3', '1']);
  assert.equal(R.sortListings(rows, 'PRICE_ASC')[0].id, '2');
  const p = R.paginate(Array.from({ length: 25 }, (_, i) => i), 3, 12);
  assert.deepEqual([p.page, p.totalPages, p.from, p.to, p.rows.length], [3, 3, 25, 25, 1]);
  assert.equal(R.paginate([], 5, 12).from, 0);
});

test('available stock: server availableQuantity, else quantity − soldQuantity (never negative)', () => {
  assert.equal(R.availableOf({ quantity: 5, soldQuantity: 2 }), 3);
  assert.equal(R.availableOf({ quantity: 5, soldQuantity: 2, availableQuantity: 1 }), 1);
  assert.equal(R.availableOf({ quantity: 2, soldQuantity: 4 }), 0);
  assert.equal(L({ quantity: 4, soldQuantity: 4 }).available, 0);
  assert.match(R.publishProblems(L({ status: 'DRAFT', quantity: 3, soldQuantity: 3 })).join(), /available/);
  assert.equal(R.listingActions(L({ quantity: 5, soldQuantity: 4 })).partialSale, false); // only 1 left
  assert.equal(R.listingActions(L({ quantity: 5, soldQuantity: 2 })).partialSale, true);
});

test('sell fulfilment (app SellStepPriceScreen rules and payload)', async () => {
  const F = await import('../src/lib/sellFulfilment.js');
  assert.equal(F.fulfilmentError({ audiences: [], picked: [] }), 'Choose who can buy: Customer, Shop or both');
  assert.equal(F.fulfilmentError({ audiences: ['CUSTOMER'], picked: [] }), 'Choose at least one option');
  assert.equal(F.fulfilmentError({ audiences: ['CUSTOMER'], picked: ['HOME'] }), 'Enter the delivery radius in KM');
  assert.equal(F.fulfilmentError({ audiences: ['CUSTOMER'], picked: ['HOME'], radius: '5' }), null);
  assert.equal(F.fulfilmentError({ audiences: ['SHOP'], picked: ['HOME'] }), 'Choose at least one option'); // HOME belongs to customers
  assert.equal(F.fulfilmentError({ audiences: ['SHOP'], picked: ['SHOP'], quantity: '0' }), 'Quantity must be at least 1');
  const f = F.fulfilmentFields({ audiences: ['CUSTOMER', 'SHOP'], picked: ['HOME', 'VISIT', 'COURIER'], radius: '8' });
  assert.deepEqual(f.fulfilmentOptions, ['SHIPPING', 'PICKUP']);
  assert.equal(f.negotiable, false);
  assert.deepEqual(f.sellFulfilment, { buyerType: 'BOTH', options: ['HOME', 'VISIT', 'COURIER'], deliveryRadiusKm: 8 });
  assert.deepEqual(JSON.parse(F.withSellFulfilment('{"conditions":[1]}', f.sellFulfilment)).conditions, [1]);
});
