/**
 * buySellApi.js — shop-side Buy and Sell API helpers for the Partner portal.
 *
 * Thin wrappers over the EXISTING backend endpoints used by the Partner app
 * (neargfix-partner-app-preview src/api/orders.js, sellListings.js,
 * buyOrders.js). No new endpoints, no client-side business rules: every
 * status change is validated by the server, and screens only offer the
 * actions the server lists in `allowedActions`.
 *
 * Naming note: the backend names are the reverse of the portal's.
 *   Buy  (shop buys a used device from a customer) = order-service `/sell-orders/...`
 *   Sell (shop sells its listing to a buyer)        = marketplace-service `/shop/...`
 *
 * All calls go through shopRequest (shop token, never the admin token).
 */

import { shopRequest } from '@/lib/shopApi';
import { MARKETPLACE_BASE, ORDER_BASE, TICKET_BASE } from '@/lib/api';

/* ------------------------------------------------------------------ errors */

/** A user-facing message for a failed Buy/Sell call (keeps the server's own text when it has one). */
export function buySellErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  const status = err?.status;
  if (err instanceof TypeError && !status) return 'Network error. Check your connection and try again.';
  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return err?.message && !/^Request failed/.test(err.message)
    ? err.message
    : 'Your account does not have permission for this action.';
  if (status === 404) return 'This record no longer exists or is not linked to your shop.';
  if (err?.message && !/^Request failed/.test(err.message)) return err.message;
  if (status >= 500) return 'The server could not complete this request. Please try again shortly.';
  return fallback;
}

const qs = (params = {}) => {
  const q = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return q ? `?${q}` : '';
};
const id$ = (id) => encodeURIComponent(String(id || ''));
const json = (body) => (body === undefined ? undefined : JSON.stringify(body));
const post = (base, path, body) => shopRequest(base, path, { method: 'POST', body: json(body ?? {}) });

/** Accepts a bare array or a Spring page ({content}) / {items} / {data} wrapper. */
export function asList(res) {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.content)) return res.content;
  if (Array.isArray(res?.items)) return res.items;
  if (Array.isArray(res?.data)) return res.data;
  return [];
}

/* ==================================================================== BUY */
// order-service: /sell-orders/listing-quotations, /sell-orders/shop-purchases

const PURCHASES = '/sell-orders/shop-purchases';
const QUOTES = '/sell-orders/listing-quotations';

/** Shop purchase step actions (ShopPurchaseController). Unknown steps are refused client-side. */
export const PURCHASE_STEPS = Object.freeze([
  'schedule', 'assign', 'fulfilment', 'receive', 'inspection',
  'price/confirm', 'price/revise',
  'pickup-price/confirm', 'pickup-price/revise', 'pickup-reinspect',
  'pickup-revision/approve', 'pickup-revision/reject',
  'payout', 'complete', 'cancel',
]);

export const buyApi = {
  // Customer requests are customer listings on the nearby feed (sellerType CUSTOMER) — see lib/buyFlow.js.
  myQuotations: () => shopRequest(ORDER_BASE(), `${QUOTES}/mine`),
  quotationForListing: (listingId) => shopRequest(ORDER_BASE(), `${QUOTES}/${id$(listingId)}`),
  /** body: { listingId, quotationPrice, note, fulfilment: 'PICKUP' | 'SHOP_VISIT' } */
  submitQuotation: (body) => post(ORDER_BASE(), QUOTES, body),

  listPurchases: () => shopRequest(ORDER_BASE(), PURCHASES),
  getPurchase: (id) => shopRequest(ORDER_BASE(), `${PURCHASES}/${id$(id)}`),
  inventory: () => shopRequest(ORDER_BASE(), `${PURCHASES}/inventory`),
  /** Runs one server-validated purchase step, e.g. purchaseStep(id, 'payout', {method, account, reference}). */
  purchaseStep: (id, step, body) => {
    if (!PURCHASE_STEPS.includes(step)) return Promise.reject(new Error(`Unknown purchase step: ${step}`));
    return post(ORDER_BASE(), `${PURCHASES}/${id$(id)}/${step}`, body);
  },
};

/* =================================================================== SELL */
// marketplace-service: /shop/marketplace/* (v2) with the legacy /marketplace/products fallback

let sellModePromise = null;

/**
 * 'v2' when the server has the shop marketplace API, else 'legacy' (same probe
 * as the Partner app: GET /shop/marketplace/summary). Cached per page load;
 * auth/permission errors are rethrown rather than mistaken for "legacy".
 */
export function detectSellApiMode() {
  if (!sellModePromise) {
    sellModePromise = shopRequest(MARKETPLACE_BASE(), '/shop/marketplace/summary')
      .then(() => 'v2')
      .catch((err) => {
        sellModePromise = null;
        // Only "route not there" means legacy; 401/403/5xx/network errors are rethrown, never read as legacy.
        if (err?.status === 404 || err?.status === 405) return 'legacy';
        if (err?.status === 500 && /no static resource/i.test(String(err?.message || ''))) return 'legacy';
        throw err;
      });
  }
  return sellModePromise;
}

const SHOP_MP = '/shop/marketplace';

export const sellApi = {
  // Listings (status filter: ALL | ACTIVE | DRAFT | SOLD | INACTIVE)
  listListings: (params = {}) => shopRequest(MARKETPLACE_BASE(), `${SHOP_MP}/products${qs(params)}`),
  summary: () => shopRequest(MARKETPLACE_BASE(), `${SHOP_MP}/summary`),
  getListing: (id) => shopRequest(MARKETPLACE_BASE(), `${SHOP_MP}/products/${id$(id)}`),
  // Replays are detected server-side from assessmentJson.sellMeta.clientRef (no idempotency header).
  createListing: (body) => post(MARKETPLACE_BASE(), `${SHOP_MP}/products`, body),
  updateListing: (id, body) => shopRequest(MARKETPLACE_BASE(), `${SHOP_MP}/products/${id$(id)}`, { method: 'PUT', body: json(body) }),
  /** body: { status, quantitySold? } — transitions enforced by the server (SellRules). */
  setListingStatus: (id, body) => shopRequest(MARKETPLACE_BASE(), `${SHOP_MP}/products/${id$(id)}/status`, { method: 'PATCH', body: json(body) }),
  deleteListing: (id) => shopRequest(MARKETPLACE_BASE(), `${SHOP_MP}/products/${id$(id)}`, { method: 'DELETE' }),
  /** body: { batchId, publish, items[] } */
  bulkCreate: (body) => post(MARKETPLACE_BASE(), `${SHOP_MP}/products/bulk`, body),

  // Buyer enquiries / negotiation
  listEnquiries: (params = {}) => shopRequest(MARKETPLACE_BASE(), `${SHOP_MP}/enquiries${qs(params)}`),
  getEnquiry: (id) => shopRequest(MARKETPLACE_BASE(), `${SHOP_MP}/enquiries/${id$(id)}`),
  sendOffer: (id, body) => post(MARKETPLACE_BASE(), `${SHOP_MP}/enquiries/${id$(id)}/offers`, body),
  acceptEnquiry: (id) => post(MARKETPLACE_BASE(), `${SHOP_MP}/enquiries/${id$(id)}/accept`),
  rejectEnquiry: (id, body) => post(MARKETPLACE_BASE(), `${SHOP_MP}/enquiries/${id$(id)}/reject`, body),
  confirmEnquiry: (id, body) => post(MARKETPLACE_BASE(), `${SHOP_MP}/enquiries/${id$(id)}/confirm`, body),

  // Buyer orders (FixedPriceOrderController)
  listOrders: (params = {}) => shopRequest(MARKETPLACE_BASE(), `/shop/buy-orders${qs(params)}`),
  getOrder: (id) => shopRequest(MARKETPLACE_BASE(), `/shop/buy-orders/${id$(id)}`),
  /** action: confirm | reject | assign | handover | return-received */
  orderAction: (id, action, body) => {
    if (!SELL_ORDER_ACTIONS.includes(action)) return Promise.reject(new Error(`Unknown order action: ${action}`));
    return post(MARKETPLACE_BASE(), `/shop/buy-orders/${id$(id)}/${action}`, body);
  },
};

export const SELL_ORDER_ACTIONS = Object.freeze(['confirm', 'reject', 'assign', 'handover', 'return-received']);

/* ======================================================= LISTINGS SERVICE */
// One interface for My Listings over v2 (/shop/marketplace) and legacy
// (/marketplace/products). Legacy supports only what that server really has:
// list (client-filtered), create, edit/price, full status changes, delete.
// Partial sales, Move to Draft and buyer orders need v2 and are refused here.

export const LEGACY_UNSUPPORTED = 'This action needs the latest NearGFix server update.';
const LEGACY_STATUSES = ['ACTIVE', 'DRAFT', 'INACTIVE', 'SOLD', 'COMPLETED', 'CANCELLED', 'RESERVED'];
const PAGE_SIZE = 100;
const MAX_PAGES = 20;

function legacyError() {
  const e = new Error(LEGACY_UNSUPPORTED);
  e.code = 'SERVER_UPDATE_REQUIRED';
  return e;
}

export const listingService = {
  /**
   * Every listing of this shop (newest first) plus server counts.
   * v2: pages through GET /shop/marketplace/products?status=ALL.
   * legacy: GET /marketplace/products per status, filtered to `sellerIds` ({shopId, userId}).
   */
  async fetchAll(mode, { q = '', sellerIds = {} } = {}) {
    if (mode === 'v2') {
      const rows = [];
      let counts = null;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const res = await sellApi.listListings({ status: 'ALL', q: q || undefined, page, size: PAGE_SIZE });
        if (!counts && res?.counts) counts = res.counts;
        const chunk = asList(res);
        rows.push(...chunk);
        const totalPages = Number(res?.totalPages);
        if (!chunk.length || (Number.isFinite(totalPages) ? page + 1 >= totalPages : chunk.length < PAGE_SIZE)) break;
      }
      return { rows, counts };
    }
    const lists = await Promise.all(
      LEGACY_STATUSES.map((s) => shopRequest(MARKETPLACE_BASE(), `/marketplace/products${qs({ type: 'SELL', status: s })}`).catch(() => [])),
    );
    const low = (v) => (v ? String(v).trim().toLowerCase() : null);
    const own = (p) =>
      (sellerIds.shopId && low(p.shopId) === low(sellerIds.shopId)) || (sellerIds.userId && low(p.sellerUserId) === low(sellerIds.userId));
    const seen = new Set();
    const rows = lists.flatMap(asList).filter((p) => {
      if (!p?.id || seen.has(p.id) || !own(p) || String(p.status).toUpperCase() === 'DELETED') return false;
      seen.add(p.id);
      return true;
    });
    rows.sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
    return { rows, counts: null };
  },

  get: (mode, id) => (mode === 'v2' ? sellApi.getListing(id) : shopRequest(MARKETPLACE_BASE(), `/marketplace/products/${id$(id)}`)),

  /** Create (clientRef in the body makes a repeat submit return the same listing on v2). */
  create: (mode, body) => (mode === 'v2' ? sellApi.createListing(body) : post(MARKETPLACE_BASE(), '/marketplace/products', body)),

  /** Partial update: send only changed fields. */
  update: (mode, id, body) =>
    mode === 'v2'
      ? sellApi.updateListing(id, body)
      : shopRequest(MARKETPLACE_BASE(), `/marketplace/products/${id$(id)}`, { method: 'PUT', body: json(body) }),

  /** status: ACTIVE | INACTIVE | DRAFT | SOLD; quantitySold only for a partial sale (v2). */
  setStatus(mode, id, status, quantitySold) {
    if (mode === 'v2') return sellApi.setListingStatus(id, quantitySold ? { status, quantitySold } : { status });
    if (quantitySold || status === 'DRAFT') return Promise.reject(legacyError());
    return this.update('legacy', id, { status });
  },

  remove: (mode, id) =>
    mode === 'v2' ? sellApi.deleteListing(id) : shopRequest(MARKETPLACE_BASE(), `/marketplace/products/${id$(id)}`, { method: 'DELETE' }),

  /** Open buyer orders (v2 only; legacy servers have none). Not-found → []. Auth errors are rethrown. */
  async openOrders(mode) {
    if (mode !== 'v2') return [];
    try {
      return asList(await sellApi.listOrders());
    } catch (err) {
      if (err?.status === 404) return [];
      throw err;
    }
  },
};

/* ================================================================== STAFF */

/** Shop employees for pickup / delivery assignment (same list the Partner app uses). */
export const listShopStaff = () => shopRequest(TICKET_BASE(), '/technicians');
