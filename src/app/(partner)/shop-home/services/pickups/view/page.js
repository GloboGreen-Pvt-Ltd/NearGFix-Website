'use client';

/**
 * Pickup Details — Partner App PickupDetailScreen: device header, Pickup Status (+ See All Updates),
 * Price Summary, Complaint Issue, Device Photos, Customer & Pickup, Shop & Pickup Schedule, Actions.
 * Data: GET {ORDER}/repair-bookings/shop/{id} and its repair ticket (when created).
 */
import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from '@/lib/portalNavigation';
import { ArrowLeft, CalendarClock, Camera, Check, ChevronDown, Clock, FileText, IndianRupee, MapPin, Phone, ShieldCheck, Smartphone, Store, User, UserCog, Wrench } from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import ImagePreviewModal from '@/components/shop-dashboard/ImagePreviewModal';
import AssignPickupPersonModal from '@/components/shop-dashboard/AssignPickupPersonModal';
import { withHash } from '@/components/shop-dashboard/OrdersList';
import { fetchShopBookingDetail, fetchTicket } from '@/lib/shopDashboard';
import { bookingEstimatedAmount, formatPickupAddress } from '@/lib/bookingFormat';
import { priceItemsFromTicket } from '@/lib/invoice';
import { bookingRef } from '@/lib/orderStages';
import { buildTimelineGroups } from '@/lib/serviceTimeline';
import { enrichWithCatalog, getDeviceImage, resolveMediaUrl } from '@/lib/deviceImage';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDT = (v) => (v ? new Date(v).toLocaleString('en-IN', { weekday: 'short', month: 'short', day: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—');
const fmtD = (v) => (v ? new Date(v).toLocaleDateString('en-GB') : '—');
const fmtShort = (v) => (v ? new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
const slotTime = (t) => { if (!t) return ''; const [h, m] = String(t).split(':').map(Number); const d = new Date(); d.setHours(h || 0, m || 0); return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }).toUpperCase(); };
const PICKUP_LABEL = {
  PICKUP_BOOKING_CREATED: 'Pickup Requested', PICKUP_REQUESTED: 'Pickup Requested', PICKUP_ACCEPTED: 'Pickup Accepted',
  PICKUP_PERSON_ASSIGNED: 'Pickup Person Assigned', PICKUP_ASSIGNED: 'Pickup Person Assigned', PICKUP_ON_THE_WAY: 'Pickup Person On The Way',
  REACHED_CUSTOMER_LOCATION: 'Reached Customer Location', REPAIR_ESTIMATE_PROCESSING: 'Repair Estimate Processing',
  DEVICE_PICKED_UP: 'Device Picked Up', PICKED_UP: 'Device Picked Up', REACHED_SHOP: 'Reached Shop', RECEIVED_AT_SHOP: 'Received at Shop',
};
const safe = (v) => { try { return v ? JSON.parse(v) : null; } catch { return null; } };

function Section({ icon: Icon, title, tone = '#035C6C', children }) {
  return (
    <section className="mt-5">
      <div className="mb-2 flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-full text-white" style={{ background: tone }}><Icon className="h-4 w-4" aria-hidden="true" /></span>
        <h2 className="text-[13px] font-extrabold tracking-[0.08em] text-[#111111]">{title}</h2>
        <span className="h-px flex-1 bg-[#E5E7EB]" />
      </div>
      {children}
    </section>
  );
}
function Row({ icon: Icon, tone, label, children }) {
  return (
    <div className="flex items-start gap-3 border-b border-[#F1F2F4] py-2.5 last:border-b-0">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: tone }}><Icon className="h-4 w-4" aria-hidden="true" /></span>
      <span className="w-36 shrink-0 pt-1 text-[13px] text-[#6B7280]">{label}</span>
      <span className="min-w-0 flex-1 pt-1 text-[13.5px] font-bold text-[#111111]">{children}</span>
    </div>
  );
}

export default function PickupDetailsPage() {
  const id = useSearchParams().get('id');
  const router = useRouter();
  const [booking, setBooking] = useState(null);
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState('');
  const [allUpdates, setAllUpdates] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [assigning, setAssigning] = useState(false);

  const load = useCallback(async () => {
    if (!id) { setError('No pickup selected.'); return; }
    setError('');
    try {
      const data = await fetchShopBookingDetail(id);
      const [b] = await enrichWithCatalog([data]).catch(() => [data]);
      setBooking(b || data);
      if (data?.ticketId) fetchTicket(data.ticketId).then(setTicket).catch(() => {});
    } catch (e) {
      setError(e?.message || 'Could not load this pickup.');
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  // Live sync: updates from the Customer, Partner and Employee apps show up on their own
  // (every 10 s while visible, and at once when the tab comes back into focus).
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') load(); };
    const t = setInterval(tick, 10000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, [load]);

  const ref = booking ? withHash(bookingRef({ trackingId: ticket?.trackingId, bookingNumber: booking.bookingNumber, id: booking.id })) : '';
  const status = String(ticket?.status || booking?.status || '').toUpperCase();
  // Pickup tracking = the booking's own pickup events, oldest first, in the Partner App's words.
  const steps = booking ? (Array.isArray(booking.events) ? booking.events : [])
    .filter((e) => PICKUP_LABEL[String(e?.status || '').toUpperCase()])
    .sort((x, y) => new Date(x.createdAt || 0) - new Date(y.createdAt || 0))
    .map((e, i) => ({ key: `${e.status}-${i}`, label: PICKUP_LABEL[String(e.status).toUpperCase()], event: e })) : [];
  const first = steps[0];
  const last = steps[steps.length - 1];
  const items = ticket ? priceItemsFromTicket(ticket) : (booking?.services || []).map((s) => ({ label: s.serviceName || s.serviceCode, amount: s.price ?? 0 }));
  const total = ticket?.estimatedPrice ?? bookingEstimatedAmount(booking || {}) ?? 0;
  const photosJson = safe(ticket?.devicePhotosJson) || {};
  const photos = [
    ['Front Side', resolveMediaUrl(photosJson.front || booking?.frontImageUrl)],
    ['Back Side', resolveMediaUrl(photosJson.back || booking?.backImageUrl)],
  ].filter(([, u]) => u);
  const image = resolveMediaUrl(booking?.deviceImageUrl) || resolveMediaUrl(booking?.frontImageUrl) || (booking ? getDeviceImage(booking) : null);
  const phone = booking?.customerMobile || ticket?.customerPhone || '';
  const person = booking?.assignedPickupPersonName || booking?.pickupPersonName || ticket?.assignedTechnicianName || (booking?.assignedPickupPersonId ? 'Assigned' : '');
  const slot = booking?.pickupSlotStart ? `${slotTime(booking.pickupSlotStart)}${booking.pickupSlotEnd ? ` – ${slotTime(booking.pickupSlotEnd)}` : ''}` : '—';
  const complaint = (booking?.services || []).map((s) => s.serviceName).filter(Boolean).join(', ') || booking?.issueDescription || '—';
  const ticketId = ticket?.id || booking?.ticketId || null;

  return (
    <div className="-mx-4 -my-5 min-h-[calc(100vh-4rem)] bg-[#F3F4F6] pb-10 sm:-mx-6 sm:-my-6">
      <div className="flex items-center border-b border-[#E5E7EB] bg-white px-4 py-2.5">
        <button type="button" onClick={() => router.back()} aria-label="Back" className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F3F4F6]"><ArrowLeft className="h-[18px] w-[18px]" /></button>
        <div className="flex-1 text-center">
          <h1 className="text-[17px] font-extrabold text-[#111111]">Pickup Details</h1>
          {ref ? <span className="mt-0.5 inline-block rounded-full bg-[#E5F3F5] px-2.5 py-0.5 text-[11.5px] font-extrabold text-[#035C6C]">{ref}</span> : null}
        </div>
        <span className="w-9" />
      </div>

      <div className="mx-auto max-w-[760px] px-4 pt-3">
        {error ? <ErrorBanner message={error} onRetry={load} /> : !booking ? <div className="h-96 animate-pulse rounded-2xl bg-white" /> : (
          <div className="rounded-2xl bg-white p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-16 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F3F4F6]">
                {/* eslint-disable-next-line @next/next/no-img-element -- device image */}
                {image ? <img src={image} alt="" className="h-full w-full object-contain" /> : <Smartphone className="h-6 w-6 text-[#6B7280]" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[16px] font-extrabold text-[#111111]">{booking.deviceDisplayName || booking.modelName || 'Device'}</p>
                <p className="text-[12.5px] text-[#475467]">{[booking.brandName, booking.ramLabel, booking.storageLabel].filter(Boolean).join(' · ')}</p>
                {booking.color ? <p className="text-[12.5px] text-[#475467]">Color: {booking.color}</p> : null}
              </div>
              <div className="text-right"><p className="text-[11px] text-[#6B7280]">Pickup Date</p><p className="text-[13px] font-extrabold text-[#111111]">{fmtD(booking.pickupDate || booking.createdAt)}</p></div>
            </div>
            <span className="mt-2 inline-block rounded-md bg-[#F3F4F6] px-2 py-1 text-[11px] font-extrabold uppercase text-[#111111]">{status.replace(/_/g, ' ') || '—'}</span>

            {/* Pickup Status */}
            <div className="mt-3 rounded-2xl border border-[#E5E7EB] p-3">
              <div className="flex items-center justify-between">
                <div><p className="text-[15px] font-extrabold text-[#111111]">Pickup Status</p><p className="text-[11.5px] text-[#6B7280]">Pickup {ref}</p></div>
                <span className="rounded-full bg-[#E6F7F0] px-3 py-1 text-[11px] font-extrabold uppercase text-[#047857]">{status.replace(/_/g, ' ') || '—'}</span>
              </div>
              {first ? (
                <div className="mt-3 flex items-start">
                  {[first, ...(last && last !== first ? [last] : [])].map((s, i, arr) => (
                    <div key={s.key} className="relative flex flex-1 flex-col items-center text-center">
                      {i < arr.length - 1 ? <span className="absolute left-1/2 top-3.5 h-0.5 w-full bg-[#035C6C]" /> : null}
                      <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-[#035C6C] text-white"><Check className="h-4 w-4" strokeWidth={3} /></span>
                      <span className="mt-1 text-[12px] font-extrabold text-[#111111]">{s.label}</span>
                      <span className="text-[10.5px] text-[#6B7280]">{fmtShort(s.event?.createdAt)}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="mt-2 text-[12.5px] text-[#6B7280]">No updates yet.</p>}
              {allUpdates ? (
                <ol className="mt-3 border-t border-[#F1F2F4] pt-3">
                  {steps.map((s, i) => {
                    const current = i === steps.length - 1;
                    const at = s.event?.createdAt ? new Date(s.event.createdAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + new Date(s.event.createdAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toLowerCase() : '';
                    const note = s.event?.note && s.event.note.trim().toLowerCase() !== String(s.label).trim().toLowerCase() ? s.event.note : '';
                    return (
                      <li key={s.key} className="relative flex gap-3 pb-4 last:pb-1">
                        {i < steps.length - 1 ? <span className="absolute left-[13px] top-7 h-[calc(100%-1.75rem)] w-0.5 bg-[#609138]" aria-hidden="true" /> : null}
                        {current
                          ? <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[3px] border-[#035C6C] bg-[#E5F3F5]"><span className="h-2.5 w-2.5 rounded-full bg-[#035C6C]" /></span>
                          : <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#609138] text-white"><Check className="h-4 w-4" strokeWidth={3} /></span>}
                        <span className="min-w-0 flex-1">
                          <span className={cx('block text-[15px] font-extrabold', current ? 'text-[#035C6C]' : 'text-[#111111]')}>{s.label}</span>
                          {at ? <span className="block text-[13px] text-[#6B7280]">{at}</span> : null}
                          {note ? <span className="mt-0.5 block text-[13.5px] text-[#111111]">{note}</span> : null}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              ) : null}
              <button type="button" onClick={() => setAllUpdates((x) => !x)} className="mt-3 flex w-full items-center border-t border-[#F1F2F4] pt-2 text-left">
                <span className="flex-1">{allUpdates ? <span className="block text-[14px] font-extrabold text-[#111111]">Show Less</span> : <><span className="block text-[13px] font-extrabold text-[#111111]">See All Updates</span><span className="block text-[11px] text-[#6B7280]">View full pickup tracking</span></>}</span>
                <ChevronDown className={cx('h-5 w-5 transition', allUpdates && 'rotate-180')} />
              </button>
            </div>

            <Section icon={IndianRupee} title="PRICE SUMMARY" tone="#FAA700">
              {items.length ? items.map((it, i) => (
                <div key={`${it.label}-${i}`} className="flex items-center gap-2 py-1 text-[13.5px]">
                  <span className="flex h-6 w-6 items-center justify-center rounded bg-[#E5F3F5] text-[11px] font-extrabold text-[#035C6C]">{i + 1}</span>
                  <span className="flex-1">{it.label}</span><span className="font-bold">{inr(it.amount)}</span>
                </div>
              )) : <p className="text-[13px] text-[#6B7280]">No services listed</p>}
              <p className="mt-1 flex justify-between border-t border-[#E5E7EB] pt-2 text-[14px] font-extrabold"><span>Estimated Total</span><span className="text-[#047857]">{inr(total)}</span></p>
            </Section>

            <Section icon={FileText} title="COMPLAINT ISSUE" tone="#0788C9">
              <Row icon={FileText} tone="#0788C9" label="Issue">{complaint}</Row>
              <Row icon={Clock} tone="#FAA700" label="Booking Date & Time">{fmtDT(booking.createdAt)}</Row>
            </Section>

            {photos.length ? (
              <Section icon={Camera} title="DEVICE PHOTOS" tone="#609138">
                <div className="grid grid-cols-2 gap-3">
                  {photos.map(([l, u]) => (
                    <button key={l} type="button" onClick={() => setPhoto(u)} className="text-center">
                      {/* eslint-disable-next-line @next/next/no-img-element -- device photo */}
                      <img src={u} alt="" className="h-36 w-full rounded-xl object-cover" />
                      <span className="mt-1 block text-[12px] text-[#475467]">{l}</span>
                    </button>
                  ))}
                </div>
              </Section>
            ) : null}

            <Section icon={User} title="CUSTOMER & PICKUP">
              <Row icon={User} tone="#035C6C" label="Name">{booking.customerName || '—'}</Row>
              <Row icon={Phone} tone="#0788C9" label="Mobile">{phone || '—'}</Row>
              <Row icon={CalendarClock} tone="#609138" label="Pickup Date">{fmtD(booking.pickupDate)}</Row>
              <Row icon={Clock} tone="#FAA700" label="Pickup Slot">{slot}</Row>
              <Row icon={MapPin} tone="#475467" label="Address">{formatPickupAddress(booking) || '—'}</Row>
            </Section>

            <Section icon={Store} title="SHOP & PICKUP SCHEDULE">
              <Row icon={UserCog} tone="#035C6C" label="Pickup Person">{person || 'Not assigned'}</Row>
              <Row icon={Clock} tone="#609138" label="Est. Ready Date & Time">{fmtDT(ticket?.estimatedReadyAt)}</Row>
              <Row icon={CalendarClock} tone="#0788C9" label="Est. Delivery Date & Time">{fmtDT(ticket?.estimatedDeliveryAt)}</Row>
              <Row icon={ShieldCheck} tone="#035C6C" label="Approval">{ticket?.customerApproval || ticket?.customerApproved ? 'Done' : 'Pending'}</Row>
              <Row icon={Phone} tone="#0788C9" label="Mobile">{booking.assignedPickupPersonPhone || booking.pickupPersonPhone || phone || '—'}</Row>
            </Section>

            <Section icon={Wrench} title="ACTIONS">
              <div className="flex gap-6">
                <button type="button" disabled={!booking} onClick={() => setAssigning(true)} className="flex flex-col items-center gap-1 disabled:opacity-50">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#035C6C] text-white"><UserCog className="h-5 w-5" /></span><span className="text-[12px] font-bold">{person ? 'Reassign' : 'Assign'}</span>
                </button>
                {phone ? (
                  <a href={`tel:${phone}`} className="flex flex-col items-center gap-1">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0788C9] text-white"><Phone className="h-5 w-5" /></span><span className="text-[12px] font-bold">Call</span>
                  </a>
                ) : null}
              </div>
            </Section>
          </div>
        )}
      </div>

      <ImagePreviewModal open={Boolean(photo)} src={photo} title="Device photo" onClose={() => setPhoto(null)} />
      <AssignPickupPersonModal
        open={assigning}
        bookingId={booking?.id}
        currentId={booking?.assignedPickupPersonId}
        bookingLabel={ref}
        onClose={() => setAssigning(false)}
        onAssigned={() => load()}
      />
    </div>
  );
}
