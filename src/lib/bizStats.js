/**
 * bizStats.js — Buy & Sell dashboard counts and the Sales report, computed from
 * real API lists only (no hardcoded numbers):
 *   Buy   nearby feed (CUSTOMER rows) · /sell-orders/listing-quotations/mine ·
 *         /sell-orders/shop-purchases · /sell-orders/shop-purchases/inventory
 *   Sell  /shop/marketplace/summary · /shop/buy-orders
 * Each card carries the page + filter it opens. No imports — unit-testable.
 */

const up = (v) => String(v ?? '').trim().toUpperCase();

export const PENDING_INSPECTION_PAYMENT = ['DEVICE_RECEIVED', 'INSPECTED', 'PRICE_REVISION_PENDING', 'REVISION_REJECTED', 'PRICE_CONFIRMED', 'PAYMENT_PENDING', 'PAID'];
export const DELIVERY_PENDING = ['CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED'];
const isHome = (o) => up(o?.fulfilmentType) === 'HOME_DELIVERY';

/** A buyer order counts as a completed sale only when fulfilled AND paid. */
export const isCompletedSale = (o) => up(o?.paymentStatus) === 'PAID' && ((isHome(o) && up(o.status) === 'DELIVERED') || (!isHome(o) && up(o?.status) === 'COMPLETED'));

/**
 * Card values; a source that failed to load is `null` (card shows "—"), never a guess.
 * input: { leads, quotes, purchases, inventory, summary, orders } — each an array/object or null.
 */
export function dashboardStats({ leads = null, quotes = null, purchases = null, inventory = null, summary = null, orders = null } = {}) {
  const has = (x) => x !== null && x !== undefined;
  const quoted = new Set((quotes || []).map((q) => String(q.listingId)));
  const bought = new Set((purchases || []).map((p) => String(p.listingId || '')));
  return {
    newRequests: has(leads) && has(quotes) ? leads.filter((l) => up(l.sellerType) === 'CUSTOMER' && !quoted.has(String(l.id)) && !bought.has(String(l.id))).length : null,
    quotationsSent: has(quotes) ? quotes.filter((q) => up(q.quotationStatus) === 'PROPOSED' && ['PENDING', 'AWAITING_QUOTATION', 'DRAFT', ''].includes(up(q.orderStatus))).length : null,
    activePurchases: has(purchases) ? purchases.filter((p) => !['COMPLETED', 'CANCELLED'].includes(up(p.status))).length : null,
    completedPurchases: has(purchases) ? purchases.filter((p) => up(p.status) === 'COMPLETED').length : null,
    pendingInspectionPayment: has(purchases) ? purchases.filter((p) => PENDING_INSPECTION_PAYMENT.includes(up(p.status))).length : null,
    inventory: has(inventory) ? inventory.reduce((s, r) => s + (Number(r.quantity) || 0), 0) : null,
    activeListings: has(summary) && summary.active != null ? Number(summary.active) : null,
    buyerEnquiries: has(summary) && summary.enquiriesOpen != null ? Number(summary.enquiriesOpen) + Number(summary.purchaseRequestsOpen || 0) : null,
    newOrders: has(orders) ? orders.filter((o) => up(o.status) === 'PLACED').length : null,
    pendingDeliveries: has(orders) ? orders.filter((o) => isHome(o) && DELIVERY_PENDING.includes(up(o.status))).length : null,
    completedSales: has(orders) ? orders.filter(isCompletedSale).length : null,
  };
}

/** Cards in display order, each with the page + filter it opens. */
export const DASHBOARD_CARDS = {
  buy: [
    { key: 'newRequests', label: 'New Customer Requests', href: '/shop-home/buy/requests?tab=NEW' },
    { key: 'quotationsSent', label: 'Quotations Sent', href: '/shop-home/buy/quotations?tab=WAITING' },
    { key: 'activePurchases', label: 'Active Purchase Orders', href: '/shop-home/buy/orders?tab=ACTIVE' },
    { key: 'pendingInspectionPayment', label: 'Pending Inspection & Payment', href: '/shop-home/buy/orders?tab=PROGRESS&stage=SHOP' },
    { key: 'completedPurchases', label: 'Completed Purchases', href: '/shop-home/buy/orders?tab=DONE' },
    { key: 'inventory', label: 'Purchased Inventory', href: '/shop-home/buy/inventory' },
  ],
  sell: [
    { key: 'activeListings', label: 'Active Listings', href: '/shop-home/sell/my-listings?tab=ACTIVE' },
    { key: 'buyerEnquiries', label: 'Buyer Enquiries', href: '/shop-home/sell/enquiries' },
    { key: 'newOrders', label: 'New Buyer Orders', href: '/shop-home/sell/orders?tab=NEW' },
    { key: 'pendingDeliveries', label: 'Pending Deliveries', href: '/shop-home/sell/orders?tab=PROGRESS&fulfilment=HOME_DELIVERY' },
    { key: 'completedSales', label: 'Completed Sales', href: '/shop-home/sell/orders?tab=DONE' },
  ],
};

/* ------------------------------------------------------------ sales report */

const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Preset ranges in local time: [from, toExclusive]. */
export function presetRange(key, now = new Date()) {
  const today = dayStart(now);
  const add = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  switch (key) {
    case 'TODAY': return [today, add(today, 1)];
    case '7D': return [add(today, -6), add(today, 1)];
    case '30D': return [add(today, -29), add(today, 1)];
    case 'MONTH': return [new Date(now.getFullYear(), now.getMonth(), 1), new Date(now.getFullYear(), now.getMonth() + 1, 1)];
    case 'LAST_MONTH': return [new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth(), 1)];
    default: return [null, null];
  }
}

const inRange = (iso, [from, to]) => {
  const t = Date.parse(iso || '');
  if (!t) return false;
  return (!from || t >= from.getTime()) && (!to || t < to.getTime());
};

/**
 * Sales (completed + paid buyer orders) and purchases (completed shop purchases) in a range.
 * The list APIs carry no completion timestamp, so `updatedAt` (the last change — the
 * completing step for a finished order) dates each row; the report says so.
 */
export function salesReport({ orders = [], purchases = [] }, range = [null, null]) {
  const sales = orders
    .filter(isCompletedSale)
    .map((o) => ({ kind: 'SALE', id: o.id, ref: String(o.orderNumber || String(o.id).slice(0, 8)).replace(/^#+/, ''), date: o.updatedAt || o.createdAt, item: o.productTitle || 'Product', qty: Number(o.quantity) || 1, amount: Number(o.totalAmount) || 0, channel: isHome(o) ? 'Home Delivery' : 'Visit Shop', payment: o.paymentMethod === 'COD' ? 'Cash on delivery' : o.paymentMethod === 'PAY_AT_SHOP' ? 'Paid at shop' : o.paymentMethod || '—' }))
    .filter((r) => inRange(r.date, range));
  const buys = purchases
    .filter((p) => up(p.status) === 'COMPLETED')
    .map((p) => ({ kind: 'PURCHASE', id: p.id, ref: String(p.orderNumber || String(p.id).slice(0, 8)).replace(/^#+/, ''), date: p.completedAt || p.updatedAt, item: p.productName || p.modelName || 'Device', qty: 1, amount: Number(p.amount) || 0, channel: up(p.fulfilment) === 'SHOP_VISIT' ? 'Shop Visit' : 'Doorstep Pickup', payment: '—' }))
    .filter((r) => inRange(r.date, range));
  const sum = (rows) => rows.reduce((s, r) => s + r.amount, 0);
  const byDate = (a, b) => String(b.date).localeCompare(String(a.date));
  return {
    sales: sales.sort(byDate),
    purchases: buys.sort(byDate),
    totals: {
      salesCount: sales.length,
      salesUnits: sales.reduce((s, r) => s + r.qty, 0),
      salesAmount: sum(sales),
      purchaseCount: buys.length,
      purchaseAmount: sum(buys),
      net: sum(sales) - sum(buys),
    },
  };
}

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const REPORT_COLUMNS = ['Type', 'Reference', 'Date', 'Item', 'Qty', 'Amount (INR)', 'Channel', 'Payment'];
export const reportRows = (r) => [...r.sales, ...r.purchases].map((x) => [x.kind === 'SALE' ? 'Sale' : 'Purchase', x.ref, String(x.date || '').slice(0, 10), x.item, x.qty, x.amount, x.channel, x.payment]);
export const reportCsv = (r) => `﻿${[REPORT_COLUMNS, ...reportRows(r)].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;

/**
 * Sidebar badges for Buy & Sell (counts that need the shop's attention), from the same
 * real lists as the dashboard. Missing sources simply give no badge.
 */
export function navBadges({ leads = null, quotes = null, purchases = null, summary = null, orders = null } = {}) {
  const s = dashboardStats({ leads, quotes, purchases, summary, orders });
  const ready = (orders || []).filter((o) => isHome(o) && ['CONFIRMED', 'DELIVERY_FAILED'].includes(up(o.status))).length;
  return {
    'buy-requests': s.newRequests || 0,
    'buy-orders': s.pendingInspectionPayment || 0,
    'sell-enquiries': s.buyerEnquiries || 0,
    'sell-orders': s.newOrders || 0,
    'sell-assign': orders ? ready : 0,
  };
}
