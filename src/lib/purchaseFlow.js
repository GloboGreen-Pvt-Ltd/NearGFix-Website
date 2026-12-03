/**
 * purchaseFlow.js — P5 rules for a shop purchase (customer → shop) after pickup assignment.
 *
 * Mirrors order-service ShopPurchaseController (allowedActions, validation messages)
 * and the Partner app (BuyInspectionReview, BuyInspection, BuyFinalPrice,
 * BuyCustomerDecision, BuyPayment, BuyHandover, BuyPurchaseDone, BuyReceipt,
 * PurchaseWorkflow). Two paths, exactly as the server runs them:
 *
 *   Doorstep pickup  OUT_FOR_PICKUP: employee inspects → owner approves / revises /
 *                    re-inspects (pickup-*) → customer accepts → employee pays (UPI/cash
 *                    + proof) → PICKED_UP → owner `receive` (IMEI check) → PAYMENT_PENDING
 *                    → customer confirms → PAID → `complete` → COMPLETED
 *   Shop visit       `receive` → DEVICE_RECEIVED → `inspection` → INSPECTED →
 *                    price/confirm | price/revise (customer decides) → PRICE_CONFIRMED →
 *                    `payout` (UPI/BANK/CASH) → PAYMENT_PENDING → customer confirms → PAID → `complete`
 *
 * Every button is gated by the server's allowedActions. No imports — unit-testable.
 */

const up = (v) => String(v ?? '').trim().toUpperCase();
const digits = (v) => String(v ?? '').replace(/\D/g, '');
const num = (v) => Number(String(v ?? '').replace(/[,\s₹]/g, ''));

export const MAX_PRICE = 10_000_000;
export const CONDITIONS = ['Like New', 'Excellent', 'Good', 'Fair', 'Poor'];
export const INSPECTION_CHECKS = [
  { key: 'display', label: 'Display', required: true },
  { key: 'touch', label: 'Touch' },
  { key: 'cameras', label: 'Cameras' },
  { key: 'speakerMic', label: 'Speaker & Mic' },
  { key: 'charging', label: 'Charging' },
  { key: 'buttons', label: 'Buttons' },
  { key: 'connectivity', label: 'Wi-Fi / Bluetooth / SIM' },
  { key: 'biometrics', label: 'Face / Fingerprint' },
];
export const ACCESSORIES = ['Charger', 'Cable', 'Box', 'Bill / Invoice', 'Earphones', 'Case'];

/* ------------------------------------------------------------ actions */

const P5_KEYS = {
  APPROVE_PICKUP_REVISION: 'approvePickupRevision',
  REJECT_PICKUP_REVISION: 'rejectPickupRevision',
  CONFIRM_PICKUP_QUOTE: 'confirmPickupQuote',
  REVISE_PICKUP_PRICE: 'revisePickupPrice',
  REQUEST_REINSPECTION: 'requestReinspection',
  RECEIVE: 'receive',
  INSPECT: 'inspect',
  CONFIRM_PRICE: 'confirmPrice',
  REVISE_PRICE: 'revisePrice',
  RECORD_PAYOUT: 'recordPayout',
  COMPLETE: 'complete',
};

/** P5 action flags straight from the server's allowedActions. */
export function purchaseActionsP5(p) {
  const allowed = new Set((Array.isArray(p?.allowedActions) ? p.allowedActions : []).map(up));
  return Object.fromEntries(Object.entries(P5_KEYS).map(([k, v]) => [v, allowed.has(k)]));
}

export const isVisit = (p) => up(p?.fulfilment) === 'SHOP_VISIT';

export const REVISION_LABEL = {
  SHOP_PENDING: 'Employee suggested a new price — waiting for your approval',
  SHOP_APPROVED: 'Sent to the customer to accept',
  SHOP_REJECTED: 'You sent it back to the employee',
  SHOP_CONFIRMED: 'You kept the quoted price',
  REINSPECT: 'Re-check requested',
  PENDING: 'Revised price sent — waiting for the customer',
  APPROVED: 'Customer accepted',
  REJECTED: 'Customer declined',
  NEGOTIATION: 'Customer wants to negotiate',
};

export const PAYMENT_LABEL = {
  PAID: 'Verified by customer',
  AWAITING_CONFIRMATION: 'Awaiting customer confirmation',
  PENDING: 'Not paid yet',
  CANCELLED: 'Cancelled',
};

/* --------------------------------------------------- inspection review */

/** Customer listing vs employee doorstep inspection (BuyInspectionReviewScreen). */
export function compareRows(p) {
  const pin = p?.pickupInspection || {};
  const rows = (Array.isArray(pin.compare) ? pin.compare : []).map((c) => ({
    key: c.key,
    label: c.label || c.key,
    customer: c.listing ?? '—',
    employee: c.actual ?? '—',
    mismatch: c.match === false,
  }));
  const checkImei = (Array.isArray(pin.checks) ? pin.checks : []).find((c) => c?.key === 'imei')?.value;
  const empImei = pin.imei || checkImei || null;
  if (empImei || p?.imei) {
    rows.push({
      key: 'imei',
      label: 'IMEI',
      customer: p?.imei || 'Not provided',
      employee: empImei || 'Not recorded',
      mismatch: Boolean(p?.imei && empImei && String(p.imei).trim() !== String(empImei).trim()),
    });
  }
  return rows;
}

/** Failed checks from the employee inspection. */
export function failedChecks(p) {
  const checks = Array.isArray(p?.pickupInspection?.checks) ? p.pickupInspection.checks : [];
  return checks.filter((c) => up(c?.result) === 'FAIL' || c?.ok === false).map((c) => ({ label: c.label || c.key, note: c.note || c.value || '' }));
}

/** "{label}: listed X, found Y" / "{label} failed — note" (BuyFinalPriceScreen.inspectionReasons). */
export function inspectionReasons(p) {
  return [
    ...compareRows(p).filter((r) => r.mismatch).map((r) => `${r.label}: listed ${r.customer}, found ${r.employee}`),
    ...failedChecks(p).map((c) => `${c.label} failed${c.note && c.note !== c.label ? ` — ${c.note}` : ''}`),
  ];
}

/* ------------------------------------------------------- validations */

export function luhnOk(imei) {
  const d = digits(imei);
  if (d.length !== 15) return false;
  let sum = 0;
  for (let i = 0; i < 15; i += 1) {
    let n = Number(d[14 - i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}

const baseAmount = (v, quote, { empty, same }) => {
  const n = num(v);
  if (!String(v ?? '').trim() || !Number.isFinite(n) || n <= 0) return empty;
  if (n > MAX_PRICE) return 'That price looks too high';
  if (quote != null && Math.round(n * 100) === Math.round(Number(quote) * 100)) return same;
  return null;
};

/** Doorstep price revision (pickup-price/revise): reason ≥ 5. */
export function pickupReviseErrors({ amount, reason }, quote) {
  const e = {};
  const a = baseAmount(amount, quote, { empty: 'Enter the final price', same: 'That’s the accepted quote — approve the quote instead' });
  if (a) e.amount = a;
  if (String(reason || '').trim().length < 5) e.reason = 'Explain the price (at least 5 characters)';
  return e;
}

/** Shop-flow price revision (price/revise): reason ≥ 10. */
export function shopReviseErrors({ amount, reason }, quote) {
  const e = {};
  const a = baseAmount(amount, quote, { empty: 'Enter the revised price', same: 'The revised price is the same as the quote — confirm the quote instead' });
  if (a) e.amount = a;
  if (String(reason || '').trim().length < 10) e.reason = 'Explain the revision (at least 10 characters)';
  return e;
}

export const reinspectError = (r) => (String(r || '').trim().length < 3 ? 'Tell the pickup person what to re-check' : null);
export const rejectRevisionError = (r) => (String(r || '').trim().length < 3 ? 'Tell the pickup person why' : null);

const UPI_RE = /^[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}$/;
const BANK_RE = /^\d{6,18}(\/[A-Z]{4}0[A-Z0-9]{6})?$/i;
const UTR_RE = /^[A-Za-z0-9]{6,30}$/;

/** Owner payout (payout): UPI / BANK need a UTR; account optional but validated; CASH reference optional. */
export function payoutErrors({ method, account, reference }) {
  const e = {};
  const m = up(method);
  if (!['UPI', 'BANK', 'CASH'].includes(m)) e.method = 'Choose UPI, bank transfer or cash';
  const acc = String(account || '').replace(/\s+/g, '');
  if (m === 'UPI' && acc && !UPI_RE.test(acc)) e.account = 'Enter a valid UPI ID (name@bank)';
  if (m === 'BANK' && acc && !BANK_RE.test(acc)) e.account = 'Enter the account number (optionally /IFSC)';
  const ref = String(reference || '').trim();
  if ((m === 'UPI' || m === 'BANK') && !UTR_RE.test(ref)) e.reference = 'Enter the transaction reference (UTR, 6–30 letters/digits)';
  if (m === 'CASH' && ref && !UTR_RE.test(ref)) e.reference = 'The reference must be 6–30 letters/digits';
  return e;
}

/** The IMEI the handover must match (doorstep inspection IMEI, else the order IMEI). */
export const expectedImei = (p) => digits(p?.pickupInspection?.imei) || digits(p?.imei) || '';

/** Doorstep handover (receive): order + condition verified; IMEI must match when one is expected. */
export function receiveErrors({ imei, orderVerified, conditionVerified }, p) {
  const e = {};
  if (!orderVerified || !conditionVerified) e.verify = 'Verify the order ID and the device condition first';
  const exp = expectedImei(p);
  if (exp) {
    if (!digits(imei)) e.imei = 'Enter the IMEI on the device to verify the handover';
    else if (digits(imei) !== exp) e.imei = 'Does not match the inspected IMEI';
  }
  return e;
}

/** Shop inspection (inspection). */
export function inspectionErrors(f) {
  const e = {};
  const imei = digits(f?.imei);
  if (String(f?.imei || '').trim()) {
    if (!luhnOk(imei)) e.imei = 'Enter a valid 15-digit IMEI';
  } else if (String(f?.serial || '').trim().length < 5) e.imei = 'Enter the IMEI (or the serial number for devices without one)';
  if (f?.modelVerified !== true && f?.modelVerified !== false) e.modelVerified = 'Confirm whether the model matches';
  else if (f.modelVerified === false && !String(f.notes || '').trim()) e.notes = 'Describe the model mismatch in the notes';
  if (!CONDITIONS.includes(f?.condition)) e.condition = 'Choose the device condition';
  if (f?.checks?.display !== true && f?.checks?.display !== false) e.display = 'Check the display';
  if (String(f?.batteryHealth ?? '').trim() !== '') {
    const b = Number(f.batteryHealth);
    if (!Number.isInteger(b) || b < 1 || b > 100) e.batteryHealth = 'Battery health must be 1–100%';
  }
  const photos = [...new Set((f?.photos || []).filter((u) => /^https?:/i.test(String(u))))];
  if (photos.length < 2) e.photos = 'Add at least 2 device photos';
  else if (photos.length > 8) e.photos = 'Add up to 8 photos';
  return e;
}

/** Inspection request body (only the check keys that were answered). */
export function inspectionBody(f) {
  const checks = Object.fromEntries(INSPECTION_CHECKS.filter((c) => typeof f.checks?.[c.key] === 'boolean').map((c) => [c.key, f.checks[c.key]]));
  return {
    imei: digits(f.imei) || null,
    serial: digits(f.imei) ? null : String(f.serial || '').trim() || null,
    modelVerified: f.modelVerified,
    condition: f.condition,
    checks,
    batteryHealth: String(f.batteryHealth ?? '').trim() === '' ? null : Number(f.batteryHealth),
    accessories: [...new Set((f.accessories || []).map((a) => String(a).trim().slice(0, 40)).filter(Boolean))].slice(0, 10),
    photos: [...new Set(f.photos || [])],
    notes: String(f.notes || '').trim().slice(0, 1000) || null,
  };
}

/* ------------------------------------------------------------ timeline */

/** Full purchase timeline from the timestamps the API returns (no events array exists). */
export function purchaseTimeline(p) {
  const pk = p?.pickup || {};
  const visit = isVisit(p);
  const steps = [
    { label: 'Quote accepted', at: p?.createdAt },
    { label: visit ? 'Visit scheduled' : 'Pickup scheduled', at: null, done: Boolean(p?.pickupDate), detail: p?.pickupDate ? `${p.pickupDate} ${String(p.pickupSlotStart || '').slice(0, 5)}` : null },
    ...(visit
      ? []
      : [
          { label: 'Pickup assigned', at: pk.assignedAt },
          { label: 'Employee accepted', at: pk.acceptedAt },
          { label: 'Journey started', at: pk.startedAt },
          { label: 'Arrived at customer', at: pk.arrivedAt || pk.otpVerifiedAt },
          { label: 'OTP verified', at: pk.otpVerifiedAt },
          { label: 'Inspection started', at: pk.inspectionStartedAt || pk.inspectedAt },
          { label: 'Inspection submitted', at: pk.inspectedAt },
          { label: 'Customer paid at the door', at: visit ? null : p?.payment?.recordedAt },
          { label: 'Picked up', at: pk.pickedUpAt },
          { label: 'Handed over at shop', at: pk.handedOverAt || pk.receivedAt },
        ]),
    { label: visit ? 'Device received at shop' : 'Receipt confirmed', at: pk.receivedAt || p?.handover?.verifiedAt },
    ...(visit ? [{ label: 'Shop inspection', at: p?.inspectedAt }, { label: 'Payment recorded', at: p?.payment?.recordedAt }] : []),
    { label: 'Customer confirmed payment', at: p?.payment?.paidAt },
    { label: 'Purchase completed', at: p?.completedAt },
  ];
  return steps.map((s) => ({ ...s, done: s.done ?? Boolean(s.at) }));
}

/** Receipt only for a completed purchase with a confirmed payment. */
export const receiptEligible = (p) => up(p?.status) === 'COMPLETED' && up(p?.payment?.status) === 'PAID';

/** Receipt number (app BuyReceiptScreen): orderNumber, else first 8 of the id. */
export const receiptNo = (p) => String(p?.orderNumber || String(p?.id || '').slice(0, 8).toUpperCase()).replace(/^#+/, '');
