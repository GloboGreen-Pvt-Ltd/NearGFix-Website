/**
 * sellOrders.js — pure rules for Buyer Orders and Buyer Enquiries (Sell side).
 *
 * Backend (marketplace-service FixedPriceOrderService / EnquiryService), mirrored
 * from the Partner app (SellBuyOrderDetailScreen, SellBuyAssignScreen,
 * SellEnquiryDetailScreen). Buy orders carry NO allowedActions, so the shop's
 * actions are derived from status exactly as the server gates them:
 *
 *   confirm          PLACED → CONFIRMED
 *   reject {reason?} PLACED | CONFIRMED → REJECTED (stock released)
 *   assign {staff}   HOME_DELIVERY, CONFIRMED | ASSIGNED | ACCEPTED | DELIVERY_FAILED → ASSIGNED (new pickup PIN)
 *   handover         VISIT_SHOP, CONFIRMED → COMPLETED (amountCollected == total, 4-digit customer OTP)
 *   return-received  DELIVERY_FAILED → RETURNED (stock released)
 *
 * Home delivery ends at DELIVERED (staff), visit-shop at COMPLETED (shop). There
 * is no DELIVERED → COMPLETED step. Enquiries DO carry allowedActions; confirming
 * one does not create a buy order (it takes stock off the listing directly).
 * No imports — unit-testable.
 */

const up = (v) => String(v ?? '').trim().toUpperCase();

/** "Nov 30, 2026 • 10:24 AM" */
export function fmtDateTime(iso) {
  const t = Date.parse(iso || '');
  if (!t) return '—';
  const d = new Date(t);
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} • ${d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;
}

/* ------------------------------------------------------------------ orders */

export const ORDER_TABS = [
  { key: 'NEW', label: 'New', statuses: ['PLACED'] },
  { key: 'PROGRESS', label: 'In Progress', statuses: ['CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED'] },
  { key: 'DONE', label: 'Completed', statuses: ['DELIVERED', 'COMPLETED'] },
  { key: 'CLOSED', label: 'Closed', statuses: ['RETURNED', 'REJECTED'] },
  { key: 'CANCELLED', label: 'Cancelled', statuses: ['CANCELLED'] },
];
/** Tab bar incl. "All" (app SellBuyOrdersScreen); ALL is a view, not a status bucket. */
export const ORDER_TAB_BAR = [{ key: 'ALL', label: 'All', statuses: [] }, ...ORDER_TABS];

export const orderTab = (status) => ORDER_TABS.find((t) => t.statuses.includes(up(status)))?.key || null;

export function orderCounts(orders) {
  const c = Object.fromEntries(ORDER_TABS.map((t) => [t.key, 0]));
  c.ALL = (orders || []).length;
  for (const o of orders || []) {
    const k = orderTab(o.status);
    if (k) c[k] += 1;
  }
  return c;
}

export const isHome = (o) => up(o?.fulfilmentType) === 'HOME_DELIVERY';
export const isVisit = (o) => up(o?.fulfilmentType) === 'VISIT_SHOP';
export const fulfilmentLabel = (o) => (isHome(o) ? 'Home Delivery' : isVisit(o) ? 'Visit Shop & Buy' : '—');

const CAN_ASSIGN = ['CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'DELIVERY_FAILED'];

/** Shop actions the server would accept for this order right now. */
export function orderActions(o) {
  const s = up(o?.status);
  return {
    confirm: s === 'PLACED',
    reject: s === 'PLACED' || s === 'CONFIRMED',
    assign: isHome(o) && CAN_ASSIGN.includes(s),
    reassign: isHome(o) && ['ASSIGNED', 'ACCEPTED', 'DELIVERY_FAILED'].includes(s) && Boolean(o?.assignedStaffUserId),
    handover: isVisit(o) && s === 'CONFIRMED',
    returnReceived: s === 'DELIVERY_FAILED',
  };
}

/** Pickup PIN (server sends it only while ASSIGNED / ACCEPTED and unexpired). */
export const pinVisible = (o) => isHome(o) && ['ASSIGNED', 'ACCEPTED'].includes(up(o?.status)) && Boolean(o?.pickupPin);

/** Browser receipt only after successful fulfilment and confirmed payment. */
export function receiptEligible(o) {
  if (up(o?.paymentStatus) !== 'PAID') return false;
  const s = up(o?.status);
  return (isHome(o) && s === 'DELIVERED') || (isVisit(o) && s === 'COMPLETED');
}

const money = (v) => Math.round(Number(v) * 100);

/** Shop handover (visit-shop) validation — Partner app messages. Returns { amount, otp } errors. */
export function handoverErrors({ amount, otp }, total) {
  const e = {};
  const a = String(amount ?? '').replace(/[,\s₹]/g, '');
  if (!a) e.amount = 'Enter the amount collected';
  else if (!Number.isFinite(Number(a)) || money(a) !== money(total)) e.amount = `Amount must be exactly ₹${Number(total).toLocaleString('en-IN')}`;
  if (!/^\d{4}$/.test(String(otp ?? '').trim())) e.otp = 'Enter the 4-digit customer OTP';
  return e;
}

/** Staff that can be assigned (Partner app api/buyOrders.js filter) + their active load. */
export function assignableStaff(technicians, orders = []) {
  const ACTIVE = ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY'];
  const load = new Map();
  for (const o of orders) if (o.assignedStaffUserId && ACTIVE.includes(up(o.status))) load.set(o.assignedStaffUserId, (load.get(o.assignedStaffUserId) || 0) + 1);
  return (Array.isArray(technicians) ? technicians : [])
    .filter((t) => t?.userId && t.isActive !== false && t.active !== false && t.checkedIn !== false)
    .map((t) => ({ userId: t.userId, name: t.name || t.fullName || 'Employee', phone: t.phone || null, role: t.roleLabel || null, active: load.get(t.userId) || 0 }));
}

export const HOME_FLOW = ['PLACED', 'CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED'];
export const VISIT_FLOW = ['PLACED', 'CONFIRMED', 'COMPLETED'];
export const STEP_LABEL = {
  PLACED: 'Order Placed',
  CONFIRMED: 'Shop Confirmed',
  ASSIGNED: 'Employee Assigned',
  ACCEPTED: 'Employee Accepted',
  PICKED_UP: 'Picked Up · Shop PIN Verified',
  OUT_FOR_DELIVERY: 'Out for Delivery',
  DELIVERED: 'Delivered · Cash Collected',
  COMPLETED: 'Handed Over · OTP & Payment Verified',
  DELIVERY_FAILED: 'Delivery Failed',
  RETURNED: 'Returned to Shop',
  REJECTED: 'Rejected by Shop',
  CANCELLED: 'Cancelled by Customer',
};
const EXITS = ['DELIVERY_FAILED', 'RETURNED', 'REJECTED', 'CANCELLED'];

/**
 * Timeline from the order's events[] ({status, at, role, note}).
 * Flow steps are done / current / pending; exit events are listed as `exit`.
 */
export function orderTimeline(o) {
  const events = (Array.isArray(o?.events) ? o.events : []).map((e) => ({ ...e, status: up(e.status) }));
  const last = (s) => [...events].reverse().find((e) => e.status === s);
  const flow = isVisit(o) ? VISIT_FLOW : HOME_FLOW;
  const cur = up(o?.status);
  const curIdx = flow.indexOf(cur);
  const reached = (i) => Boolean(last(flow[i])) || (curIdx >= 0 && i <= curIdx);
  const steps = flow.map((s, i) => {
    const ev = last(s);
    const state = reached(i) ? (i === curIdx && !EXITS.includes(cur) && i !== flow.length - 1 ? 'current' : 'done') : 'pending';
    return { status: s, label: STEP_LABEL[s], state, at: ev?.at || null, note: ev?.note || null, role: ev?.role || null };
  });
  const exits = events.filter((e) => EXITS.includes(e.status)).map((e) => ({ status: e.status, label: STEP_LABEL[e.status], at: e.at, note: e.note, role: e.role }));
  return { steps, exits };
}

export function searchOrders(orders, q) {
  const n = String(q || '').trim().toLowerCase();
  if (!n) return orders;
  return orders.filter((o) => [o.orderNumber, o.productTitle, o.customerName, o.customerPhone, o.id].some((v) => String(v || '').toLowerCase().includes(n)));
}

/* --------------------------------------------------------------- enquiries */

export const ENQUIRY_BUCKETS = [
  { key: 'ACTIVE', label: 'Active' },
  { key: 'HISTORY', label: 'History' },
  { key: 'ALL', label: 'All' },
];
export const ENQUIRY_KINDS = [
  { key: '', label: 'All' },
  { key: 'ENQUIRY', label: 'Enquiries' },
  { key: 'PURCHASE_REQUEST', label: 'Price Requests' },
];

/** Offer amount check (server: > 0, ≤ 9999999999.99; app: "Enter an amount greater than ₹0."). */
export function offerError(v) {
  const s = String(v ?? '').replace(/[,\s₹]/g, '');
  const n = Number(s);
  if (!s || !Number.isFinite(n) || n <= 0) return 'Enter an amount greater than ₹0.';
  if (n > 9999999999.99) return 'Amount is too large.';
  if (Math.round(n * 100) !== n * 100) return 'Use at most 2 decimal places.';
  return null;
}

/** The amount line shown on an enquiry (app: Agreed price / Your quote / Buyer offer). */
export function enquiryAmount(e) {
  if (e?.agreedAmount != null) return { label: 'Agreed price', amount: e.agreedAmount };
  if (e?.lastOfferAmount != null) return { label: up(e.lastOfferBy) === 'SHOP' ? 'Your quote' : 'Buyer offer', amount: e.lastOfferAmount };
  return null;
}

/** Offer button label by negotiation state. */
export function offerLabel(e) {
  if (up(e?.lastOfferBy) === 'BUYER') return 'Counter Offer';
  if (up(e?.lastOfferBy) === 'SHOP') return 'Update Quote';
  return 'Send Quote';
}

/** Fulfilment choices for confirming a deal: the listing's own options (default PICKUP). */
export function confirmChoices(e) {
  const opts = (Array.isArray(e?.product?.fulfilmentOptions) && e.product.fulfilmentOptions.length ? e.product.fulfilmentOptions : ['PICKUP']).map(up);
  return opts.filter((o) => o === 'PICKUP' || o === 'SHIPPING').map((o) => ({ key: o, label: o === 'PICKUP' ? 'Pickup from shop' : 'Shipping' }));
}

const ACTION_WORD = { ENQUIRY: 'sent an enquiry', OFFER: 'offered', COUNTER: 'countered with', ACCEPT: 'accepted', REJECT: 'rejected', CONFIRM: 'confirmed the deal', CANCEL: 'cancelled' };

/** One timeline line: "Buyer offered ₹24,000". */
export function historyLine(step) {
  const who = up(step?.author) === 'SHOP' ? 'You' : up(step?.author) === 'BUYER' ? 'Buyer' : 'System';
  const word = ACTION_WORD[up(step?.action)] || String(step?.action || '').toLowerCase();
  const amt = step?.amount != null ? ` ₹${Number(step.amount).toLocaleString('en-IN')}` : '';
  return `${who} ${word}${['OFFER', 'COUNTER', 'ACCEPT', 'CONFIRM', 'ENQUIRY'].includes(up(step?.action)) ? amt : ''}`.trim();
}

/* ------------------------------------------------------ delivery management */

/** Partner app SellBuyAssignListScreen tabs (home-delivery orders only). */
export const ASSIGN_TABS = [
  { key: 'ALL', label: 'All', statuses: ['CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED'] },
  { key: 'READY', label: 'Ready', statuses: ['CONFIRMED', 'DELIVERY_FAILED'] },
  { key: 'ASSIGNED', label: 'Assigned', statuses: ['ASSIGNED'] },
  { key: 'ACCEPTED', label: 'Accepted', statuses: ['ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY'] },
  { key: 'DELIVERED', label: 'Delivered', statuses: ['DELIVERED', 'COMPLETED'] },
];

export function assignCounts(orders) {
  const home = (orders || []).filter(isHome);
  return Object.fromEntries(ASSIGN_TABS.map((t) => [t.key, home.filter((o) => t.statuses.includes(up(o.status))).length]));
}

export const inAssignTab = (o, tab) => isHome(o) && (ASSIGN_TABS.find((t) => t.key === tab)?.statuses || []).includes(up(o.status));
