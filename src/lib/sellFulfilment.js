/**
 * sellFulfilment.js — "who can buy and how" for a listing (Partner app SellStepPriceScreen FULFIL).
 * The server stores only fulfilmentOptions (PICKUP / SHIPPING); the buyer type, the chosen
 * option keys and the delivery radius travel in assessmentJson.sellFulfilment, exactly as the app
 * writes them. The marketplace is fixed-price: negotiable is always false. No imports.
 */

export const FULFIL = {
  CUSTOMER: [
    { key: 'HOME', value: 'SHIPPING', title: 'Delivery to Home', sub: 'Your employee delivers · cash on delivery' },
    { key: 'VISIT', value: 'PICKUP', title: 'Direct Visit to Shop', sub: 'Customer buys at your shop' },
  ],
  SHOP: [
    { key: 'SHOP', value: 'PICKUP', title: 'Direct to Shop', sub: 'Buyer shop collects from you' },
    { key: 'COURIER', value: 'SHIPPING', title: 'Shipping by Courier', sub: 'Ship to the buyer shop' },
  ],
};

const ALL = [...FULFIL.CUSTOMER, ...FULFIL.SHOP];
export const buyerTypeOf = (aud) => (aud.length === 2 ? 'BOTH' : aud[0] || null);

/** Same messages as the app. Returns an error string or null. */
export function fulfilmentError({ audiences = [], picked = [], radius = '', quantity = '1' }) {
  if (!(Number(quantity) >= 1) || !Number.isInteger(Number(quantity))) return 'Quantity must be at least 1';
  if (!audiences.length) return 'Choose who can buy: Customer, Shop or both';
  const usable = picked.filter((k) => audiences.some((a) => FULFIL[a].some((f) => f.key === k)));
  if (!usable.length) return 'Choose at least one option';
  if (usable.includes('HOME') && !(Number(radius) > 0)) return 'Enter the delivery radius in KM';
  return null;
}

/** Listing fields + the assessment block, from the picker state. */
export function fulfilmentFields({ audiences = [], picked = [], radius = '' }) {
  const keys = picked.filter((k) => audiences.some((a) => FULFIL[a].some((f) => f.key === k)));
  const values = [...new Set(keys.map((k) => ALL.find((f) => f.key === k)?.value).filter(Boolean))];
  return {
    fulfilmentOptions: values.length ? values : ['PICKUP'],
    negotiable: false,
    sellFulfilment: { buyerType: buyerTypeOf(audiences), options: keys, deliveryRadiusKm: keys.includes('HOME') ? Number(radius) || null : null },
  };
}

/** Merge sellFulfilment into an assessmentJson string. */
export function withSellFulfilment(assessmentJson, sellFulfilment) {
  let a = {};
  try { a = JSON.parse(assessmentJson || '{}') || {}; } catch { a = {}; }
  return JSON.stringify({ ...a, sellFulfilment });
}
