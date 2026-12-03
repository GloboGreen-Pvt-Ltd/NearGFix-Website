/**
 * customerLookup.js — the Partner App's booking customer search (src/api/ownerCustomers.js):
 *   GET {TICKET}/customers/search?query=   (fallback GET /customers?q= on 404)
 *   GET {TICKET}/customers/lookup?mobile=  (exact 10-digit number; 404 → not registered)
 * Same endpoints, same shop-scoped access checks on the server.
 */
import { shopRequest } from '@/lib/shopApi';
import { TICKET_BASE } from '@/lib/api';

export const MIN_SEARCH_LENGTH = 2;
const qs = (o) => `?${new URLSearchParams(o)}`;
const ten = (v) => String(v || '').replace(/\D/g, '').slice(-10);

/** API customer → the shape the Customer Details step uses. */
export function toCustomer(c) {
  const line = [c.addressLine || c.address, c.area || c.locality].filter(Boolean).join(', ');
  return {
    key: c.id || ten(c.mobile || c.phone),
    id: c.id || null,
    name: c.name || '',
    phone: ten(c.mobile || c.phone),
    altPhone: ten(c.alternatePhone),
    email: c.email || '',
    totalBookings: Number(c.bookingCount) || 0,
    address: line || c.city || c.pincode
      ? { addressLine: line, landmark: '', pincode: c.pincode || '', city: c.city || '', district: c.district || '', state: c.state || '' }
      : null,
    existing: true,
    // Registered on the NearGFix customer app (platform account).
    appUser: Boolean(c.platformUserId) || c.source === 'platform',
  };
}

export async function searchCustomers(value) {
  const query = String(value || '').trim().replace(/\s+/g, ' ');
  if (query.length < MIN_SEARCH_LENGTH) return [];
  let data;
  try {
    data = await shopRequest(TICKET_BASE(), `/customers/search${qs({ query })}`);
  } catch (err) {
    if (err?.status !== 404) throw err;
    data = await shopRequest(TICKET_BASE(), `/customers${qs({ q: query })}`);
  }
  return (Array.isArray(data) ? data : []).map(toCustomer).filter((c) => c.phone || c.name);
}

export async function lookupCustomer(mobile) {
  const m = ten(mobile);
  if (m.length !== 10) return null;
  try {
    const c = await shopRequest(TICKET_BASE(), `/customers/lookup${qs({ mobile: m })}`);
    return c && (c.id || c.mobile || c.phone) ? toCustomer(c) : null;
  } catch (err) {
    if (err?.status === 404) return null;
    throw err;
  }
}

/** Merge server results with the shop's booking directory; one row per mobile number (no duplicates). */
export function mergeCustomers(server, local, limit = 6) {
  const seen = new Set();
  const out = [];
  for (const c of [...server, ...local]) {
    const k = ten(c.phone) || String(c.name || '').toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(c);
    if (out.length >= limit) break;
  }
  return out;
}
