/**
 * listingRules.js — pure rules for the Partner portal's My Listings page.
 *
 * Mirrors the Partner app (screens/owner/sell/SellMyListingsScreen.js,
 * api/sellListings.js) and the marketplace-service rules (SellRules,
 * SellListingService, FixedPriceOrderService). The server stays the authority;
 * these rules only hide actions it would refuse and give clear reasons.
 * No imports, so it is unit-testable as-is.
 */

export const MAX_PRICE = 10_000_000; // Partner app cap ("That price looks too high")
export const MIN_DEVICE_PHOTOS = 3;
export const MAX_PHOTOS = 10;
export const MAX_CLIENT_REF = 64;

/** Buy-order statuses that hold a listing (Partner app SellMyListingsScreen.js:381-389). */
export const OPEN_ORDER_STATUSES = Object.freeze([
  'PLACED', 'CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED',
]);

/** Server listing transitions (SellRules.TRANSITIONS). RESERVED / SOLD have none. */
export const TRANSITIONS = Object.freeze({
  DRAFT: ['ACTIVE'],
  ACTIVE: ['INACTIVE', 'DRAFT', 'SOLD'],
  INACTIVE: ['ACTIVE', 'DRAFT', 'SOLD'],
});

const up = (v) => String(v ?? '').trim().toUpperCase();

function parseJson(s) {
  if (!s) return {};
  if (typeof s === 'object') return s;
  try { return JSON.parse(s) || {}; } catch { return {}; }
}

/** Raw server status → the status the UI works with (legacy COMPLETED/CANCELLED folded in). */
export function normalizeStatus(s) {
  const v = up(s);
  if (v === 'COMPLETED') return 'SOLD';
  if (v === 'CANCELLED' || v === 'CANCELED') return 'INACTIVE';
  return v || 'ACTIVE';
}

/** Units still for sale: the server's availableQuantity, else quantity − soldQuantity (never negative). */
export function availableOf(p, meta = {}) {
  if (p?.availableQuantity != null && Number.isFinite(Number(p.availableQuantity))) return Math.max(0, Number(p.availableQuantity));
  const q = Number(p?.quantity ?? meta.quantity ?? 1) || 0;
  const s = Number(p?.soldQuantity ?? meta.soldQuantity ?? 0) || 0;
  return Math.max(0, q - s);
}

/** A listing row with sellMeta fallbacks applied (same as the app's normaliser). */
export function normalizeListing(p) {
  if (!p) return null;
  const assessment = parseJson(p.assessmentJson);
  const meta = assessment.sellMeta || {};
  const pick = (k, d) => (p[k] ?? meta[k] ?? d);
  const listingType = up(pick('listingType', p.descriptionType === 'SPARE_PARTS' ? 'SPARE_PART' : 'DEVICE'));
  const images = [p.imageUrl, ...(Array.isArray(p.extraImageUrls) ? p.extraImageUrls : [])].filter(Boolean);
  return {
    ...p,
    _status: normalizeStatus(p.status),
    _assessment: assessment,
    listingType,
    itemCondition: pick('itemCondition', null),
    quantity: Number(pick('quantity', 1)) || 0,
    soldQuantity: Number(pick('soldQuantity', 0)) || 0,
    // quantity is the listed total; units still for sale = availableQuantity (server) or quantity − soldQuantity.
    available: availableOf(p, meta),
    negotiable: Boolean(pick('negotiable', false)),
    fulfilmentOptions: pick('fulfilmentOptions', ['PICKUP']),
    clientRef: pick('clientRef', null),
    images: [...new Set(images)],
  };
}

/**
 * Shortened display of the REAL backend listing id (its first 8 characters).
 * The backend has no human listing number, so nothing is invented; the full id
 * is shown on hover / in details and can be copied.
 */
export const listingRef = (id) => (id ? String(id).slice(0, 8) : '—');

export const canTransition = (from, to) => (TRANSITIONS[normalizeStatus(from)] || []).includes(up(to));

/** Map productId → the newest open buy order for it. */
export function openOrderIndex(orders) {
  const map = new Map();
  for (const o of Array.isArray(orders) ? orders : []) {
    if (!OPEN_ORDER_STATUSES.includes(up(o?.status))) continue;
    const pid = o.productId || o.product?.id || o.listingId;
    if (!pid) continue;
    const prev = map.get(pid);
    if (!prev || String(o.createdAt || '') > String(prev.createdAt || '')) map.set(pid, o);
  }
  return map;
}

/** Listing is in the "Order" tab: reserved by the server or held by an open buy order. */
export const isOnOrder = (listing, orderIdx) =>
  normalizeStatus(listing?.status) === 'RESERVED' || Boolean(orderIdx?.has?.(listing?.id));

/** Server publish rules (SellRules.publishProblems). Empty array = publishable. */
export function publishProblems(l) {
  const out = [];
  const images = l?.images || [l?.imageUrl, ...(l?.extraImageUrls || [])].filter(Boolean);
  if (!String(l?.title || '').trim()) out.push('Title is required');
  if (!(Number(l?.price) > 0)) out.push('Price must be greater than 0');
  if (!((l?.available ?? availableOf(l || {})) >= 1)) out.push('At least 1 unit must be available');
  if (up(l?.listingType || 'DEVICE') === 'DEVICE') {
    if (images.length < MIN_DEVICE_PHOTOS || images.length > MAX_PHOTOS) out.push(`A device listing needs ${MIN_DEVICE_PHOTOS} to ${MAX_PHOTOS} photos (has ${images.length})`);
  } else if (images.length > MAX_PHOTOS) out.push(`At most ${MAX_PHOTOS} photos`);
  return out;
}

/**
 * What the shop may do with a listing right now.
 * mode: 'v2' | 'legacy'. Returns { [action]: true | 'reason it is disabled' }
 * plus `locked` (open order / reserved). Any value other than `true` is a
 * disabled-with-reason (string) or hidden (false).
 */
export function listingActions(listing, { mode = 'v2', orderIdx } = {}) {
  const s = normalizeStatus(listing?.status);
  const onOrder = isOnOrder(listing, orderIdx);
  const LOCK = 'This listing has an open order. Complete or cancel the order first.';
  const LEGACY = 'Needs the latest NearGFix server update.';
  const a = { locked: onOrder, view: true };

  a.edit = s === 'SOLD' || s === 'DELETED' ? false : onOrder ? LOCK : true;
  a.price = s === 'ACTIVE' || s === 'INACTIVE' ? (onOrder ? LOCK : true) : false;
  a.pause = s === 'ACTIVE' ? (onOrder ? LOCK : true) : false;
  a.activate = s === 'INACTIVE' ? (onOrder ? LOCK : true) : false;
  a.publish = s === 'DRAFT' ? (publishProblems(normalizeListing(listing)).length ? publishProblems(normalizeListing(listing)).join('; ') : true) : false;
  a.markSold = canTransition(s, 'SOLD') ? (onOrder ? LOCK : true) : false;
  a.moveToDraft = canTransition(s, 'DRAFT') ? (onOrder ? LOCK : mode === 'legacy' ? LEGACY : true) : false;
  // Server allows DELETE on held listings; the portal refuses it so a buyer's order is never orphaned.
  a.delete = s === 'DELETED' ? false : onOrder ? LOCK : true;
  // Partial sale (quantitySold < quantity) is a v2 PATCH feature.
  a.partialSale = a.markSold === true && availableOf(listing || {}) > 1 ? (mode === 'legacy' ? LEGACY : true) : false;
  return a;
}

/** Price input check (client side, same messages as the app). Returns an error string or null. */
export function priceError(value) {
  const n = Number(String(value ?? '').replace(/[,\s₹]/g, ''));
  if (!String(value ?? '').trim() || !Number.isFinite(n) || n <= 0) return 'Enter a price greater than ₹0.';
  if (n > MAX_PRICE) return 'That price looks too high.';
  if (Math.round(n * 100) !== n * 100) return 'Use at most 2 decimal places.';
  return null;
}

/** Units-sold check for a partial sale. Returns an error string or null. */
export function soldQtyError(value, quantity) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) return 'Enter at least 1.';
  if (n > Number(quantity)) return `Only ${quantity} in stock.`;
  return null;
}

/**
 * Optional IMEI (Partner app: idRequired=false, format checked when entered).
 * Mobile: exactly 15 digits. Other categories: 4–30 letters, digits or dashes.
 */
export function imeiError(value, { mobile = true } = {}) {
  const v = String(value ?? '').trim();
  if (!v) return null;
  if (mobile) return /^\d{15}$/.test(v) ? null : 'IMEI must be 15 digits.';
  return /^[A-Za-z0-9-]{4,30}$/.test(v) ? null : 'Serial number must be 4–30 letters, digits or dashes.';
}

/** New idempotency key (≤ 64 chars) for one listing creation. */
export function newClientRef() {
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/* ------------------------------------------------------------ list views */

export const LISTING_TABS = [
  { key: 'ALL', label: 'All' },
  { key: 'ACTIVE', label: 'Active' },
  { key: 'ORDER', label: 'Order' },
  { key: 'SOLD', label: 'Sold' },
  { key: 'DRAFT', label: 'Draft', optional: true },
  { key: 'INACTIVE', label: 'Inactive', optional: true },
];

/** Tabs to show: Draft / Inactive only when they hold records. */
export const visibleTabs = (counts) => LISTING_TABS.filter((t) => !t.optional || Number(counts?.[t.key]) > 0);

/** Does a listing belong in a tab? (ACTIVE excludes on-order rows; they live under Order.) */
export function inTab(listing, tab, orderIdx) {
  const s = normalizeStatus(listing?.status);
  const order = isOnOrder(listing, orderIdx);
  switch (tab) {
    case 'ALL': return s !== 'DELETED';
    case 'ACTIVE': return s === 'ACTIVE' && !order;
    case 'ORDER': return order && s !== 'SOLD';
    case 'SOLD': return s === 'SOLD';
    case 'DRAFT': return s === 'DRAFT';
    case 'INACTIVE': return s === 'INACTIVE';
    default: return true;
  }
}

export function tabCounts(listings, orderIdx) {
  const out = {};
  for (const t of LISTING_TABS) out[t.key] = listings.filter((l) => inTab(l, t.key, orderIdx)).length;
  return out;
}

export const SORTS = [
  { key: 'LATEST', label: 'Latest' },
  { key: 'OLDEST', label: 'Oldest' },
  { key: 'PRICE_ASC', label: 'Price: Low to High' },
  { key: 'PRICE_DESC', label: 'Price: High to Low' },
];

const time = (l) => Date.parse(l?.updatedAt || l?.createdAt || '') || 0;

export function sortListings(list, sort) {
  const arr = [...list];
  switch (sort) {
    case 'OLDEST': return arr.sort((a, b) => time(a) - time(b));
    case 'PRICE_ASC': return arr.sort((a, b) => Number(a.price) - Number(b.price));
    case 'PRICE_DESC': return arr.sort((a, b) => Number(b.price) - Number(a.price));
    default: return arr.sort((a, b) => time(b) - time(a));
  }
}

/** Brand shown on a card / used by the Brand filter. */
export function listingBrand(l) {
  const lst = l?._assessment?.listing || {};
  return String(lst.brandName || lst.brand || l?.brandName || '').trim() || null;
}

/** Client-side filter over already-fetched rows. */
export function filterListings(list, { tab = 'ALL', orderIdx, category = 'ALL', brand = 'ALL', q = '' } = {}) {
  const needle = String(q).trim().toLowerCase();
  return list.filter((l) => {
    if (!inTab(l, tab, orderIdx)) return false;
    if (category !== 'ALL' && l.listingType !== category) return false;
    if (brand !== 'ALL' && listingBrand(l) !== brand) return false;
    if (!needle) return true;
    return [l.title, l.description, l.imei, l.color, l.storageLabel, l.ramLabel, listingRef(l.id), l.id]
      .some((v) => String(v || '').toLowerCase().includes(needle));
  });
}

export function paginate(list, page, size) {
  const totalPages = Math.max(1, Math.ceil(list.length / size));
  const p = Math.min(Math.max(1, page), totalPages);
  return { rows: list.slice((p - 1) * size, p * size), page: p, totalPages, total: list.length, from: list.length ? (p - 1) * size + 1 : 0, to: Math.min(p * size, list.length) };
}
