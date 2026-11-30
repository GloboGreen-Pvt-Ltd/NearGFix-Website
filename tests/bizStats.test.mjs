import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/lib/bizStats.js';

const orders = [
  { id: 'a', status: 'PLACED', fulfilmentType: 'HOME_DELIVERY' },
  { id: 'b', status: 'OUT_FOR_DELIVERY', fulfilmentType: 'HOME_DELIVERY' },
  { id: 'c', status: 'CONFIRMED', fulfilmentType: 'VISIT_SHOP' },
  { id: 'd', status: 'DELIVERED', fulfilmentType: 'HOME_DELIVERY', paymentStatus: 'PAID', totalAmount: 1000, quantity: 1, updatedAt: '2026-11-29T10:00:00Z', orderNumber: 'NGF-BUY-1' },
  { id: 'e', status: 'COMPLETED', fulfilmentType: 'VISIT_SHOP', paymentStatus: 'PAID', totalAmount: 500, quantity: 2, updatedAt: '2026-10-01T10:00:00Z' },
  { id: 'f', status: 'DELIVERED', fulfilmentType: 'HOME_DELIVERY', paymentStatus: 'PENDING', totalAmount: 9 },
];
const purchases = [
  { id: 'p1', status: 'PICKUP_ASSIGNED', listingId: 'l1' },
  { id: 'p2', status: 'INSPECTED' },
  { id: 'p3', status: 'COMPLETED', amount: 300, updatedAt: '2026-11-30T05:00:00Z', fulfilment: 'SHOP_VISIT' },
  { id: 'p4', status: 'CANCELLED' },
];

test('dashboard counts come only from data; failed sources are null', () => {
  const s = S.dashboardStats({
    leads: [{ id: 'l1', sellerType: 'CUSTOMER' }, { id: 'l2', sellerType: 'CUSTOMER' }, { id: 'l3', sellerType: 'CUSTOMER' }, { id: 'x', sellerType: 'SHOP' }],
    quotes: [{ listingId: 'l2', quotationStatus: 'PROPOSED', orderStatus: 'AWAITING_QUOTATION' }, { listingId: 'l9', quotationStatus: 'PROPOSED', orderStatus: 'SELL_CONFIRMED' }],
    purchases, inventory: [{ quantity: 1 }, { quantity: 2 }], summary: { active: 7, enquiriesOpen: 3, purchaseRequestsOpen: 1 }, orders,
  });
  assert.deepEqual(s, { newRequests: 1, quotationsSent: 1, activePurchases: 2, completedPurchases: 1, pendingInspectionPayment: 1, inventory: 3, activeListings: 7, buyerEnquiries: 4, newOrders: 1, pendingDeliveries: 1, completedSales: 2 });
  const empty = S.dashboardStats({});
  assert.ok(Object.values(empty).every((v) => v === null));
});

test('every dashboard card links to a real page with its filter', () => {
  const all = [...S.DASHBOARD_CARDS.buy, ...S.DASHBOARD_CARDS.sell];
  assert.equal(all.length, 11);
  for (const c of all) assert.match(c.href, /^\/shop-home\/(buy|sell)\//);
  assert.ok(all.find((c) => c.key === 'pendingDeliveries').href.includes('fulfilment=HOME_DELIVERY'));
});

test('completed sale = fulfilled AND paid', () => {
  assert.ok(S.isCompletedSale(orders[3]));
  assert.ok(S.isCompletedSale(orders[4]));
  assert.ok(!S.isCompletedSale(orders[5]));
  assert.ok(!S.isCompletedSale({ status: 'COMPLETED', fulfilmentType: 'HOME_DELIVERY', paymentStatus: 'PAID' }));
});

test('sales report: ranges, totals, export', () => {
  const now = new Date('2026-11-30T12:00:00');
  const all = S.salesReport({ orders, purchases }, [null, null]);
  assert.deepEqual(all.totals, { salesCount: 2, salesUnits: 3, salesAmount: 1500, purchaseCount: 1, purchaseAmount: 300, net: 1200 });
  const week = S.salesReport({ orders, purchases }, S.presetRange('7D', now));
  assert.deepEqual([week.totals.salesCount, week.totals.purchaseCount], [1, 1]);
  const lastMonth = S.salesReport({ orders, purchases }, S.presetRange('LAST_MONTH', now));
  assert.deepEqual([lastMonth.totals.salesCount, lastMonth.totals.salesAmount], [1, 500]);
  assert.equal(S.salesReport({ orders, purchases }, S.presetRange('TODAY', now)).totals.purchaseCount, 1);
  const csv = S.reportCsv(all);
  assert.ok(csv.startsWith('﻿Type,Reference,Date,Item,Qty,Amount (INR),Channel,Payment'));
  assert.equal(csv.trim().split('\r\n').length, 4);
  assert.match(csv, /Sale,NGF-BUY-1,2026-11-29/);
});

test('references never show a doubled # (backend numbers may already carry one)', async () => {
  const r = S.salesReport({ purchases: [{ id: 'x', status: 'COMPLETED', orderNumber: '#CSPQX1', amount: 1, updatedAt: '2026-11-30T00:00:00Z' }] }, [null, null]);
  assert.equal(r.purchases[0].ref, 'CSPQX1');
  const { receiptNo } = await import('../src/lib/purchaseFlow.js');
  assert.equal(receiptNo({ orderNumber: '#CSPQX1' }), 'CSPQX1');
});

test('sidebar badges come from real lists', () => {
  const b = S.navBadges({ leads: [{ id: 'l', sellerType: 'CUSTOMER' }], quotes: [], purchases: [{ status: 'INSPECTED' }], summary: { enquiriesOpen: 2 }, orders: [{ status: 'PLACED', fulfilmentType: 'VISIT_SHOP' }, { status: 'CONFIRMED', fulfilmentType: 'HOME_DELIVERY' }] });
  assert.deepEqual(b, { 'buy-requests': 1, 'buy-orders': 1, 'sell-enquiries': 2, 'sell-orders': 1, 'sell-assign': 1 });
  assert.deepEqual(S.navBadges({}), { 'buy-requests': 0, 'buy-orders': 0, 'sell-enquiries': 0, 'sell-orders': 0, 'sell-assign': 0 });
});
