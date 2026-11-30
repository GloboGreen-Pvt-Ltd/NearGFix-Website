/**
 * buySellStatus.js — status labels, badge tones, tab groups and
 * allowedActions helpers for the Buy and Sell modules.
 *
 * Status strings are the backend's exact values (ShopPurchaseController,
 * ListingQuotationController, SellRules, EnquiryService,
 * FixedPriceOrderService), mirrored from the Partner app. Display only —
 * transitions are decided by the server; the UI offers only what the server
 * lists in `allowedActions`.
 */

/* Badge tones — same palette as the existing workflow badges (lib/pickupWorkflow.js). */
export const TONE = {
  neutral: 'bg-[#F3F3F3] text-[#666666]',
  pending: 'bg-amber-100 text-amber-700',
  info: 'bg-sky-100 text-sky-700',
  assigned: 'bg-orange-100 text-orange-700',
  progress: 'bg-blue-100 text-blue-700',
  review: 'bg-violet-100 text-violet-700',
  success: 'bg-[#E5F3F5] text-[#024A57]',
  done: 'bg-[#F3F3F3] text-[#111111]',
  danger: 'bg-red-100 text-red-700',
};

const def = (label, tone) => ({ label, tone });

/* ---------------------------------------------------------------- BUY */

export const PURCHASE_STATUS = {
  SELL_CONFIRMED: def('New Order', 'pending'),
  PICKUP_SCHEDULED: def('Scheduled', 'info'),
  PICKUP_ASSIGNED: def('Pickup Assigned', 'assigned'),
  OUT_FOR_PICKUP: def('Out for Pickup', 'progress'),
  PICKED_UP: def('Picked Up', 'review'),
  DEVICE_RECEIVED: def('Device Received', 'review'),
  INSPECTED: def('Inspected', 'review'),
  PRICE_REVISION_PENDING: def('Price Revision Pending', 'pending'),
  REVISION_REJECTED: def('Revision Rejected', 'danger'),
  PRICE_CONFIRMED: def('Price Confirmed', 'info'),
  PAYMENT_PENDING: def('Awaiting Customer Confirmation', 'pending'),
  PAID: def('Paid', 'success'),
  COMPLETED: def('Completed', 'done'),
  CANCELLED: def('Cancelled', 'danger'),
};

export const QUOTATION_STATUS = {
  PROPOSED: def('Quote Sent', 'pending'),
  ACCEPTED: def('Accepted', 'success'),
  REJECTED: def('Not Selected', 'danger'),
  EXPIRED: def('Expired', 'neutral'),
  WITHDRAWN: def('Withdrawn', 'neutral'),
};

/** Doorstep price revision (purchase.revision.status). */
export const REVISION_STATUS = {
  SHOP_PENDING: def('Awaiting Shop Approval', 'pending'),
  SHOP_APPROVED: def('Sent to Customer', 'info'),
  SHOP_REJECTED: def('Rejected by Shop', 'danger'),
  SHOP_CONFIRMED: def('Confirmed', 'success'),
  APPROVED: def('Customer Approved', 'success'),
  REJECTED: def('Customer Rejected', 'danger'),
  NEGOTIATION: def('Customer Negotiating', 'pending'),
  REINSPECT: def('Reinspection Requested', 'review'),
};

export const PAYMENT_STATUS = {
  PENDING: def('Pending', 'pending'),
  AWAITING_CONFIRMATION: def('Awaiting Confirmation', 'pending'),
  PAID: def('Paid', 'success'),
  CANCELLED: def('Cancelled', 'danger'),
};

export const PURCHASE_TABS = [
  { key: 'NEW', label: 'New', statuses: ['SELL_CONFIRMED', 'PICKUP_SCHEDULED'] },
  { key: 'ACTIVE', label: 'In Progress', statuses: ['PICKUP_ASSIGNED', 'OUT_FOR_PICKUP', 'PICKED_UP', 'DEVICE_RECEIVED', 'INSPECTED', 'PRICE_REVISION_PENDING', 'REVISION_REJECTED', 'PRICE_CONFIRMED', 'PAYMENT_PENDING', 'PAID'] },
  { key: 'DONE', label: 'Completed', statuses: ['COMPLETED'] },
  { key: 'CLOSED', label: 'Cancelled', statuses: ['CANCELLED'] },
];

/** Server allowedActions keys for a shop purchase (ShopPurchaseController). */
export const PURCHASE_ACTIONS = {
  SCHEDULE: { label: 'Schedule', step: 'schedule' },
  ASSIGN: { label: 'Assign Pickup', step: 'assign' },
  RECEIVE: { label: 'Device Received at Shop', step: 'receive' },
  INSPECT: { label: 'Inspect Device', step: 'inspection' },
  CONFIRM_PRICE: { label: 'Confirm Price', step: 'price/confirm' },
  REVISE_PRICE: { label: 'Revise Price', step: 'price/revise' },
  CONFIRM_PICKUP_QUOTE: { label: 'Confirm Quote', step: 'pickup-price/confirm' },
  REVISE_PICKUP_PRICE: { label: 'Revise Price', step: 'pickup-price/revise' },
  APPROVE_PICKUP_REVISION: { label: 'Approve Revision', step: 'pickup-revision/approve' },
  REQUEST_REINSPECTION: { label: 'Request Reinspection', step: 'pickup-reinspect' },
  RECORD_PAYOUT: { label: 'Record Payment', step: 'payout' },
  COMPLETE: { label: 'Complete Purchase', step: 'complete' },
};

/* --------------------------------------------------------------- SELL */

export const LISTING_STATUS = {
  DRAFT: def('Draft', 'neutral'),
  ACTIVE: def('Active', 'success'),
  INACTIVE: def('Paused', 'pending'),
  RESERVED: def('Reserved', 'info'),
  SOLD: def('Sold', 'done'),
  DELETED: def('Deleted', 'danger'),
};

/** Listing status changes the server allows (SellRules.TRANSITIONS) — used only to hide impossible buttons. */
export const LISTING_TRANSITIONS = {
  DRAFT: ['ACTIVE'],
  ACTIVE: ['INACTIVE', 'DRAFT', 'SOLD'],
  INACTIVE: ['ACTIVE', 'DRAFT', 'SOLD'],
};

export const ENQUIRY_STATUS = {
  OPEN: def('New', 'pending'),
  QUOTED: def('Offer Sent', 'info'),
  COUNTERED: def('Buyer Countered', 'pending'),
  ACCEPTED: def('Accepted', 'success'),
  CONFIRMED: def('Confirmed', 'done'),
  REJECTED: def('Rejected', 'danger'),
  CANCELLED: def('Cancelled', 'neutral'),
};

export const ENQUIRY_ACTIONS = {
  SEND_OFFER: { label: 'Send Offer' },
  ACCEPT: { label: 'Accept' },
  REJECT: { label: 'Reject' },
  CONFIRM: { label: 'Confirm Sale' },
};

export const SELL_ORDER_STATUS = {
  PLACED: def('New Order', 'pending'),
  CONFIRMED: def('Confirmed', 'info'),
  ASSIGNED: def('Assigned', 'assigned'),
  ACCEPTED: def('Accepted by Staff', 'assigned'),
  PICKED_UP: def('Picked Up', 'review'),
  OUT_FOR_DELIVERY: def('Out for Delivery', 'progress'),
  DELIVERED: def('Delivered', 'success'),
  COMPLETED: def('Completed', 'done'),
  DELIVERY_FAILED: def('Delivery Failed', 'danger'),
  RETURNED: def('Returned to Shop', 'neutral'),
  REJECTED: def('Rejected', 'danger'),
  CANCELLED: def('Cancelled', 'neutral'),
};

export const SELL_ORDER_TABS = [
  { key: 'NEW', label: 'New', statuses: ['PLACED'] },
  { key: 'ACTIVE', label: 'Active', statuses: ['CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED'] },
  { key: 'DONE', label: 'Done', statuses: ['DELIVERED', 'COMPLETED'] },
  { key: 'CLOSED', label: 'Closed', statuses: ['RETURNED', 'REJECTED', 'CANCELLED'] },
];

/* ------------------------------------------------------------- helpers */

const norm = (v) => String(v || '').trim().toUpperCase();

/** { label, cls } for a status in one of the maps above; unknown values are shown title-cased, neutral. */
export function statusInfo(map, status) {
  const s = norm(status);
  const hit = map?.[s];
  if (hit) return { label: hit.label, cls: TONE[hit.tone] || TONE.neutral };
  const label = s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ') : '—';
  return { label, cls: TONE.neutral };
}

/** Normalised Set of the server's allowedActions for a record (missing → empty: offer nothing). */
export function allowedSet(record) {
  const list = Array.isArray(record?.allowedActions) ? record.allowedActions : [];
  return new Set(list.map(norm));
}

/** Action definitions from `catalogue` that the server currently allows, in catalogue order. */
export function allowedActions(record, catalogue) {
  const allowed = allowedSet(record);
  return Object.entries(catalogue)
    .filter(([key]) => allowed.has(key))
    .map(([key, cfg]) => ({ key, ...cfg }));
}

/** The tab key a status belongs to, or null. */
export function tabFor(tabs, status) {
  const s = norm(status);
  return tabs.find((t) => t.statuses.includes(s))?.key || null;
}
