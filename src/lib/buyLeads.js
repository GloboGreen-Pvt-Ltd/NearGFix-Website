/**
 * buyLeads.js — pure rules for the Buy side (shop buys used devices from customers).
 *
 * Backend (order-service ListingQuotationController / ShopPurchaseController),
 * mirrored from the Partner app (BuyLeadsScreen, BuyLeadDetailScreen,
 * BuyLeadQuoteScreen, BuyOrdersScreen, ScheduleSheet, BuyAssignPickupScreen,
 * purchaseKit.js, OwnerBuyHomeScreen):
 *
 *   customer requests  = GET /marketplace/buy/nearby rows with sellerType CUSTOMER
 *   my quotes          = GET /sell-orders/listing-quotations/mine  {listingId, quotationStatus, quotationPrice, orderStatus, updatedAt}
 *   quote one          = POST /sell-orders/listing-quotations {listingId, quotationPrice, note, fulfilment PICKUP|SHOP_VISIT}
 *   purchases          = GET /sell-orders/shop-purchases (+ /{id} with allowedActions)
 *
 * Quote statuses on the server: PROPOSED, ACCEPTED, REJECTED (EXPIRED / WITHDRAWN
 * do not exist there). Fulfilment of a quote is encoded in its note ("Visit the shop…").
 * P4 stops before inspection / price / payout / handover (P5).
 * No imports — unit-testable.
 */

const up = (v) => String(v ?? '').trim().toUpperCase();

export const MAX_QUOTE = 10_000_000; // server: "That quote looks too high"
export const OPEN_ORDER = ['PENDING', 'AWAITING_QUOTATION', 'DRAFT'];

/* --------------------------------------------------------------- requests */

export const isCustomerRequest = (row) => up(row?.sellerType) === 'CUSTOMER' && (row?.source ? row.source === 'listing' : true);

/** listingId → my quote row (from /mine). */
export const indexBy = (rows, key = 'listingId') => new Map((Array.isArray(rows) ? rows : []).filter((r) => r?.[key]).map((r) => [String(r[key]), r]));

/** Partner app requestBucket: NEW · QUOTED · ACCEPTED · CLOSED. */
export function requestBucket(lead, quote, purchase) {
  if (purchase) return ['COMPLETED', 'CANCELLED'].includes(up(purchase.status)) ? 'CLOSED' : 'ACCEPTED';
  const q = up(quote?.quotationStatus || quote?.status);
  if (q === 'ACCEPTED') return 'ACCEPTED';
  if (q === 'PROPOSED') return OPEN_ORDER.includes(up(quote?.orderStatus)) || !quote?.orderStatus ? 'QUOTED' : 'CLOSED';
  if (q) return 'CLOSED';
  return 'NEW';
}

export const REQUEST_TABS = [
  { key: 'ALL', label: 'All' },
  { key: 'NEW', label: 'New' },
  { key: 'QUOTED', label: 'Quoted' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'CLOSED', label: 'Closed' },
  { key: 'SAVED', label: 'Cart' }, // app label "Cart": leads saved on this device
];

/** Partner app BuyLeadQuoteScreen.stateOf → NONE | WAITING | ACCEPTED | LOST | CANCELLED. */
export function quoteState(quote, orderStatus) {
  const q = up(quote?.status || quote?.quotationStatus);
  const o = up(orderStatus ?? quote?.orderStatus);
  if (!q) return 'NONE';
  if (q === 'ACCEPTED') return 'ACCEPTED';
  if (q === 'REJECTED') return 'LOST';
  if (o === 'CANCELLED') return 'CANCELLED';
  if (o && !OPEN_ORDER.includes(o)) return 'LOST';
  return 'WAITING';
}

export const QUOTE_STATE = {
  NONE: { label: 'Awaiting Quotation', tone: 'pending' },
  WAITING: { label: 'Quote Sent · Waiting', tone: 'info' },
  ACCEPTED: { label: 'Accepted', tone: 'success' },
  LOST: { label: 'Customer chose another shop', tone: 'danger' },
  CANCELLED: { label: 'Request cancelled', tone: 'neutral' },
};

/** Quote can be sent / revised only while NONE or WAITING (server re-checks under a row lock). */
export const canQuote = (state) => state === 'NONE' || state === 'WAITING';

/** Quote amount check, same messages as the server. */
export function quoteError(v) {
  const s = String(v ?? '').replace(/[,\s₹]/g, '');
  const n = Number(s);
  if (!s || !Number.isFinite(n) || n <= 0) return 'Enter a quote above ₹0';
  if (n > MAX_QUOTE) return 'That quote looks too high';
  if (!Number.isInteger(n * 100)) return 'Use at most 2 decimal places';
  return null;
}

/** Fulfilment is stored in the quote note by the server (noteFor). */
export const fulfilmentFromNote = (note) => (/visit the shop/i.test(String(note || '')) ? 'SHOP_VISIT' : 'PICKUP');
/** The shop's own note without the server's fulfilment prefix. */
export const noteText = (note) => String(note || '').replace(/^(Free pickup from your location|Visit the shop to sell)(\s·\s)?/i, '').trim();

export const FULFILMENT = {
  PICKUP: { label: 'Pickup from Customer', short: 'Doorstep Pickup' },
  SHOP_VISIT: { label: 'Customer will visit my shop', short: 'Shop Visit' },
};

export function searchLeads(leads, q) {
  const n = String(q || '').trim().toLowerCase();
  if (!n) return leads;
  return leads.filter((l) => [l.productName, l.city, l.description, l.condition, l.address].some((v) => String(v || '').toLowerCase().includes(n)));
}

/* -------------------------------------------------------------- saved leads */

export const LEAD_CART_KEY = 'buy:leadCart:v1'; // same key and shape as the app (stored per device)
export const LEAD_CART_MAX = 200;

export function readLeadCart(storage) {
  try {
    const v = JSON.parse(storage?.getItem(LEAD_CART_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
export function toggleLead(storage, lead) {
  const list = readLeadCart(storage);
  const has = list.some((x) => String(x.id) === String(lead.id));
  const next = has ? list.filter((x) => String(x.id) !== String(lead.id)) : [{ ...lead, savedAt: new Date().toISOString() }, ...list].slice(0, LEAD_CART_MAX);
  try {
    storage?.setItem(LEAD_CART_KEY, JSON.stringify(next));
  } catch {
    /* storage blocked: nothing saved */
  }
  return next;
}

/* --------------------------------------------------------------- purchases */

export const PURCHASE_TABS = [
  { key: 'NEW', label: 'New', statuses: ['SELL_CONFIRMED', 'PICKUP_SCHEDULED'] },
  { key: 'PROGRESS', label: 'In Progress', statuses: ['PICKUP_ASSIGNED', 'OUT_FOR_PICKUP', 'PICKED_UP', 'DEVICE_RECEIVED', 'INSPECTED', 'PRICE_REVISION_PENDING', 'REVISION_REJECTED', 'PRICE_CONFIRMED', 'PAYMENT_PENDING', 'PAID'] },
  { key: 'DONE', label: 'Completed', statuses: ['COMPLETED'] },
  { key: 'CLOSED', label: 'Cancelled', statuses: ['CANCELLED'] },
];
/** Tab bar incl. "Active" (New + In Progress) — a view, not a status bucket. */
export const PURCHASE_TAB_BAR = [{ key: 'ACTIVE', label: 'Active', statuses: [] }, ...PURCHASE_TABS];
export const inPurchaseTab = (p, tab) => (tab === 'ACTIVE' ? !['COMPLETED', 'CANCELLED'].includes(up(p?.status)) : purchaseTab(p?.status) === tab);
export const purchaseTab = (status) => PURCHASE_TABS.find((t) => t.statuses.includes(up(status)))?.key || 'PROGRESS';
export function purchaseCounts(list) {
  const c = Object.fromEntries(PURCHASE_TABS.map((t) => [t.key, 0]));
  for (const p of list || []) c[purchaseTab(p.status)] += 1;
  return c;
}
export function searchPurchases(list, q) {
  const n = String(q || '').trim().toLowerCase();
  if (!n) return list;
  return list.filter((p) => [p.orderNumber, p.productName, p.modelName, p.pickupPersonName, p.id].some((v) => String(v || '').toLowerCase().includes(n)));
}

const sameDay = (iso, now) => {
  const t = new Date(iso || '');
  return !Number.isNaN(t.getTime()) && t.toDateString() === now.toDateString();
};

/** Buy Home cards (OwnerBuyHomeScreen): New Requests · Active Orders · Completed Today. */
export function buyStats({ leads = [], quotes = [], purchases = [] }, now = new Date()) {
  const quoted = new Set(quotes.map((q) => String(q.listingId)));
  const bought = new Set(purchases.map((p) => String(p.listingId || '')));
  return {
    newRequests: leads.filter((l) => isCustomerRequest(l) && !quoted.has(String(l.id)) && !bought.has(String(l.id))).length,
    activeOrders: purchases.filter((p) => !['COMPLETED', 'CANCELLED'].includes(up(p.status))).length,
    // The list summary has no completedAt; like the app, updatedAt stands in.
    completedToday: purchases.filter((p) => up(p.status) === 'COMPLETED' && sameDay(p.completedAt || p.updatedAt, now)).length,
  };
}

/* ------------------------------------------------------------ P4 actions */

/** Actions exposed in P4; everything else (inspection, price, payout, handover, completion) is P5. */
export const P4_ACTIONS = ['SCHEDULE', 'ASSIGN', 'CANCEL'];
export function purchaseActionsP4(p) {
  const allowed = new Set((Array.isArray(p?.allowedActions) ? p.allowedActions : []).map(up));
  const a = Object.fromEntries(P4_ACTIONS.map((k) => [k.toLowerCase(), allowed.has(k)]));
  // Switching Pickup ↔ Shop Visit is allowed before the journey — the same window as SCHEDULE.
  a.fulfilment = allowed.has('SCHEDULE');
  if (up(p?.fulfilment) === 'SHOP_VISIT') a.assign = false;
  return a;
}

/** Schedule validation mirroring ShopPurchaseController.schedule (IST, future, ≤ 60 days). */
export function scheduleError({ date, slotStart }, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) || !/^\d{2}:\d{2}$/.test(String(slotStart || ''))) return 'Pick a date and time slot';
  const start = new Date(`${date}T${slotStart}:00+05:30`);
  if (Number.isNaN(start.getTime())) return 'Pick a valid date and time';
  if (start.getTime() < now.getTime() - 5 * 60 * 1000) return 'Pick a time in the future';
  if (start.getTime() > now.getTime() + 60 * 24 * 3600 * 1000) return 'Pick a date within the next 60 days';
  return null;
}

/** Hourly slots 9 AM – 8 PM (app ScheduleSheet); today's past slots are disabled. */
export function timeSlots(date, now = new Date()) {
  const todayIst = new Date(now.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
  const nowHourIst = new Date(now.getTime() + 5.5 * 3600 * 1000).getUTCHours();
  return Array.from({ length: 11 }, (_, i) => 9 + i).map((h) => {
    const pad = (n) => String(n).padStart(2, '0');
    const label = (x) => `${((x + 11) % 12) + 1} ${x < 12 ? 'AM' : 'PM'}`;
    return { start: `${pad(h)}:00`, end: `${pad(h + 1)}:00`, label: `${label(h)} – ${label(h + 1)}`, disabled: date === todayIst && h <= nowHourIst };
  });
}

/** Next N days as YYYY-MM-DD in IST. */
export function nextDays(n = 14, now = new Date()) {
  return Array.from({ length: n }, (_, i) => new Date(now.getTime() + 5.5 * 3600 * 1000 + i * 864e5).toISOString().slice(0, 10));
}

export const cancelError = (reason) => (String(reason || '').trim().length < 5 ? 'Give a reason for cancelling (at least 5 characters)' : null);

/** Pickup staff (app BuyAssignPickupScreen): eligibility shown before the server re-checks attendance. */
export function pickupStaff(technicians, purchases = [], currentId = null) {
  const ON_JOB = ['PICKUP_ASSIGNED', 'OUT_FOR_PICKUP', 'PICKED_UP'];
  const busy = new Map();
  for (const p of purchases) if (p.pickupPersonId && ON_JOB.includes(up(p.status))) busy.set(String(p.pickupPersonId), (busy.get(String(p.pickupPersonId)) || 0) + 1);
  return (Array.isArray(technicians) ? technicians : []).map((t) => {
    const id = String(t.id ?? t.technicianId ?? '');
    let state = 'AVAILABLE';
    if (!t.userId) state = 'NO_LOGIN';
    else if (t.isActive === false || t.active === false) state = 'INACTIVE';
    else if (t.checkedIn === false) state = 'NOT_CHECKED_IN';
    else if (busy.get(id)) state = 'ON_JOB';
    return { id, name: t.name || 'Employee', role: t.roleLabel || null, state, current: currentId != null && id === String(currentId), selectable: !['NO_LOGIN', 'INACTIVE', 'NOT_CHECKED_IN'].includes(state) };
  });
}
export const STAFF_STATE = {
  AVAILABLE: 'Available',
  ON_JOB: 'On Job',
  NO_LOGIN: 'No app login',
  INACTIVE: 'Inactive',
  NOT_CHECKED_IN: 'Not checked in',
};

/** Pickup tracking steps from pickup timestamps (purchaseKit.pickupSteps). */
export function pickupSteps(pickup) {
  const p = pickup || {};
  return [
    { key: 'assigned', label: 'Pickup Assigned', at: p.assignedAt },
    { key: 'accepted', label: 'Employee Accepted', at: p.acceptedAt },
    { key: 'started', label: 'Journey Started', at: p.startedAt },
    { key: 'arrived', label: 'Arrived at Customer', at: p.arrivedAt || p.otpVerifiedAt },
    { key: 'otp', label: 'OTP Verified', at: p.otpVerifiedAt },
    { key: 'inspection', label: 'Inspection Started', at: p.inspectionStartedAt || p.inspectedAt },
    { key: 'inspected', label: 'Inspection Submitted', at: p.inspectedAt },
  ].map((s) => ({ ...s, done: Boolean(s.at) }));
}
