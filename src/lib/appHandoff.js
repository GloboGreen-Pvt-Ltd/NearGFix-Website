/**
 * appHandoff.js — "Continue in Partner App" links for physical purchase steps that belong
 * to the mobile apps (inspection, device received, shop handover/TPIN, re-inspection).
 *
 * The link carries ONLY the order id and the action — no phone numbers, tokens or TPIN.
 * The app loads the order itself with the signed-in user's session, so the backend's
 * shop-ownership / employee checks decide access (a leaked link opens nothing for anyone else).
 *
 *   https://<site>/app/open/?app=partner&to=buy-order&id=<orderId>&action=<action>
 *     → tries  neargfix-partner://buy-order/<orderId>?action=<action>   (needs the app's
 *       `scheme` + linking config — see the report; until then the page offers install)
 *     → else   the store page (NEXT_PUBLIC_PARTNER_APP_URL / NEXT_PUBLIC_EMPLOYEE_APP_URL)
 */

export const APPS = {
  partner: {
    name: 'Partner App',
    scheme: 'neargfix-partner',
    store: process.env.NEXT_PUBLIC_PARTNER_APP_URL || 'https://play.google.com/store/apps/details?id=com.neargfix.partner',
  },
  employee: {
    name: 'Employee App',
    scheme: 'neargfix-employee',
    store: process.env.NEXT_PUBLIC_EMPLOYEE_APP_URL || 'https://play.google.com/store/apps/details?id=com.neargfix.employee',
  },
};

/** What each mobile-only action does, and which app runs it (Partner / Employee App responsibilities). */
export const MOBILE_ACTIONS = {
  inspect: { app: 'partner', title: 'Inspect the device', text: 'Device inspection uses the phone camera for IMEI, condition checks and 2–8 photos.' },
  receive: { app: 'partner', title: 'Mark device received', text: 'Confirm the device at your shop from the Partner App so its photos and IMEI are checked on the phone.' },
  handover: { app: 'partner', title: 'Verify shop handover', text: 'The pickup person hands the device over at your shop with a TPIN check in the Partner App.' },
  reinspect: { app: 'partner', title: 'Request a re-inspection', text: 'Re-inspection happens at the customer’s door; ask for it from the Partner App so the pickup person gets it on the Employee App.' },
  pickup: { app: 'employee', title: 'Doorstep pickup', text: 'The pickup person runs the GPS journey, OTP check, inspection and customer handover in the Employee App.' },
};

// Order ids are UUIDs — nothing else (e.g. a phone number) can ride in the link.
const SAFE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Website handoff URL (what the QR code holds). Returns null for an invalid id. */
export function handoffUrl(origin, { id, action, app = 'partner' }) {
  if (!SAFE_ID.test(String(id || '')) || !MOBILE_ACTIONS[action]) return null;
  const q = new URLSearchParams({ app, to: 'buy-order', id: String(id), action });
  return `${String(origin || '').replace(/\/$/, '')}/app/open/?${q}`;
}

/** App deep link for the handoff page (id/action re-validated). */
export function appLink({ app = 'partner', id, action }) {
  const a = APPS[app];
  if (!a || !SAFE_ID.test(String(id || '')) || !MOBILE_ACTIONS[action]) return null;
  return `${a.scheme}://buy-order/${encodeURIComponent(id)}?action=${encodeURIComponent(action)}`;
}
