'use client';

/**
 * Update Service Status — Partner App ShopServiceStatusScreen. One card per service booking
 * (ref, SERVICE tag, issue, time, current status); "Change Status" opens the status grid.
 * GET {ORDER}/repair-bookings/shop · POST {ORDER}/repair-bookings/{id}/shop-status { status, note }
 * (same keys the app posts, so the customer's status steps light up).
 */
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from '@/lib/portalNavigation';
import { ArrowLeft, Loader2 } from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { ORDER_BASE } from '@/lib/api';
import { shopRequest } from '@/lib/shopApi';
import { fetchShopBookings } from '@/lib/shopDashboard';
import { notifyError, notifySuccess } from '@/lib/toast';

const SERVICE_OPTIONS = [
  ['ASSIGN_TECHNICIAN', 'Assign to Technician'], ['ASSIGN_NOT_ACCEPTED', 'Technician Not Accepted'],
  ['REASSIGN_TECHNICIAN', 'Re-Assign Technician'], ['TECHNICIAN_ACCEPTED', 'Technician Accepted'],
  ['TECH_WORK_STARTED', 'Technician Work Started'], ['TECH_UPLOADED_IMAGES', 'Uploaded Device Images'],
  ['TECH_COMPLIANCE', 'Compliance Verified'], ['ISSUE_IDENTIFIED', 'Issue Identified'],
  ['WAITING_APPROVAL', 'Waiting Customer Approval'], ['REBOOKING_PLACED', 'Re-Booking Placed'],
  ['TECH_WORK_RESTARTED', 'Work Restarted'], ['WAITING_SPARE', 'Waiting for Spare Part'],
  ['SPARE_ORDERED', 'Spare Part Ordered'], ['TECH_WORK_STARTED_2', 'Work Started (Resume)'],
  ['TECH_WORK_COMPLETED', 'Work Completed'], ['READY', 'Ready for Delivery'],
  ['INVOICE_GENERATED', 'Invoice Generated'], ['INVOICE_READY', 'Invoice Ready'],
  ['DELIVERED_PROCESSING', 'Delivered to Customer Processing'], ['DELIVERED', 'Delivered to Customer'],
];
const LABEL = { ...Object.fromEntries(SERVICE_OPTIONS), CREATED: 'Order Placed', ORDER_PLACED: 'Order Placed', CONFIRMED: 'Order Placed' };
const isPickup = (b) => b.serviceMode === 'PICKUP' || !!b.pickupDate || !!b.pickupSlotStart;
const hashed = (n) => (n ? (String(n).startsWith('#') ? n : `#${n}`) : '');

export default function UpdateServiceStatusPage() {
  const router = useRouter();
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const [saving, setSaving] = useState(null);

  const load = useCallback(async () => {
    try { setList(await fetchShopBookings()); setError(''); } catch (e) { setError(e?.message || 'Could not load bookings.'); setList((l) => l || []); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function apply(b, [key, label]) {
    setSaving(b.id + key);
    try {
      await shopRequest(ORDER_BASE(), `/repair-bookings/${encodeURIComponent(b.id)}/shop-status`, { method: 'POST', body: JSON.stringify({ status: key, note: label }) });
      notifySuccess(`${hashed(b.bookingNumber)} → ${label}`);
      setOpenId(null);
      await load();
    } catch (e) {
      notifyError(e, 'Could not update status');
    } finally {
      setSaving(null);
    }
  }

  const services = (list || []).filter((b) => !isPickup(b)).sort((x, y) => new Date(y.createdAt || 0) - new Date(x.createdAt || 0));

  return (
    <div className="-mx-4 -my-5 min-h-[calc(100vh-4rem)] bg-[#F3F4F6] sm:-mx-6 sm:-my-6">
      <div className="flex items-center border-b border-[#E5E7EB] bg-white px-4 py-3">
        <button type="button" onClick={() => router.back()} aria-label="Back" className="flex h-11 w-11 items-center justify-center rounded-full bg-[#F3F4F6]"><ArrowLeft className="h-5 w-5" /></button>
        <h1 className="flex-1 text-center text-[22px] font-extrabold text-[#111111]">Update Service Status</h1>
        <span className="w-11" />
      </div>
      <div className="mx-auto max-w-[860px] space-y-3 px-4 py-4">
        {error ? <ErrorBanner message={error} onRetry={load} /> : null}
        {list === null ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-[#035C6C]" /></div>
          : services.length === 0 ? <p className="rounded-2xl bg-white py-12 text-center text-[14px] text-[#6B7280]">No service bookings — customer repair bookings for your shop will appear here.</p>
          : services.map((b) => {
            const st = String(b.status || '').toUpperCase();
            const isOpen = openId === b.id;
            const issue = (b.services || []).map((s) => s.serviceName).filter(Boolean).join(', ');
            return (
              <div key={b.id} className="rounded-2xl border border-[#E5E7EB] bg-white px-4 pt-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2"><span className="text-[17px] font-extrabold text-[#111111]">{hashed(b.bookingNumber)}</span><span className="rounded-full bg-[#FFF6DB] px-2.5 py-0.5 text-[11px] font-extrabold text-[#E5A100]">SERVICE</span></p>
                    {issue ? <p className="mt-0.5 text-[15px] text-[#6B7280]">{issue}</p> : null}
                    <p className="text-[13.5px] text-[#6B7280]">{new Date(b.updatedAt || b.createdAt).toLocaleString()}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#E5F3F5] px-3.5 py-1.5 text-[14px] font-bold text-[#035C6C]">{LABEL[st] || st.replace(/_/g, ' ')}</span>
                </div>
                <button type="button" onClick={() => setOpenId(isOpen ? null : b.id)} className="mt-3 w-full border-t border-[#E5E7EB] py-3 text-[16px] font-extrabold text-[#035C6C]">{isOpen ? 'Close' : 'Change Status'}</button>
                {isOpen ? (
                  <div className="grid grid-cols-2 gap-2.5 pb-4">
                    {SERVICE_OPTIONS.map((opt) => {
                      const active = st === opt[0];
                      const busy = saving === b.id + opt[0];
                      return (
                        <button key={opt[0]} type="button" disabled={!!saving} onClick={() => apply(b, opt)}
                          className={cx('min-h-[48px] rounded-full border px-3 py-2 text-[14.5px] font-bold transition', active ? 'border-[#035C6C] bg-[#035C6C] text-white' : 'border-[#E5E7EB] bg-[#F3F4F6] text-[#111111] hover:border-[#035C6C]', saving && !busy && 'opacity-50')}>
                          {busy ? 'Saving...' : opt[1]}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
      </div>
    </div>
  );
}
