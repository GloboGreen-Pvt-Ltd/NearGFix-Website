'use client';

/**
 * /shop-home/buy/orders/view/?id=<purchaseId> — purchase order detail, full lifecycle.
 * GET /sell-orders/shop-purchases/{id} (owner roles). Every action is gated by the
 * server's allowedActions:
 *   P4  SCHEDULE, fulfilment switch, ASSIGN (server enforces attendance), CANCEL
 *   P5  doorstep inspection review + price (pickup-*), RECEIVE (IMEI check), shop
 *       INSPECT, CONFIRM/REVISE_PRICE, RECORD_PAYOUT, COMPLETE, receipt, inventory
 *       (components/shop-dashboard/purchase/PurchaseLifecycle.js)
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { useSearchParams } from '@/lib/portalNavigation';
import { ArrowLeft, CalendarClock, Check, CheckCircle2, ClipboardCheck, CreditCard, FileText, Handshake, IndianRupee, User, Loader2, Lock, MapPin, Navigation, Package, Phone, Smartphone, Store, Truck, UserCheck } from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import StatusBadge from '@/components/shop-dashboard/StatusBadge';
import { BTN_DANGER, BTN_OUTLINE, BTN_PRIMARY, ConfirmDialog, Modal, rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { buyApi, buySellErrorMessage, listShopStaff } from '@/lib/buySellApi';
import ContinueInAppModal from '@/components/shop-dashboard/purchase/ContinueInAppModal';
import { PURCHASE_STATUS } from '@/lib/buySellStatus';
import { FULFILMENT, STAFF_STATE, cancelError, nextDays, pickupStaff, pickupSteps, purchaseActionsP4, scheduleError, timeSlots } from '@/lib/buyLeads';
import PurchaseLifecycle, { InspectionReview } from '@/components/shop-dashboard/purchase/PurchaseLifecycle';
import { notifyError, notifySuccess } from '@/lib/toast';

const CARD = 'rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-5';
const INPUT = 'w-full rounded-xl border border-[#ECECEC] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#035C6C] focus:ring-4 focus:ring-[#035C6C]/10';
const dayLabel = (d) => new Date(`${d}T00:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

function Row({ label, children }) {
  if (children == null || children === '') return null;
  return <div className="flex justify-between gap-4 py-2 text-[14px]"><span className="text-[#666666]">{label}</span><span className="text-right font-semibold text-[#111111]">{children}</span></div>;
}

const LOCK_ICON = { 'Doorstep Inspection': ClipboardCheck, 'Shop Inspection': ClipboardCheck, 'Final Price': IndianRupee, 'Payment Details': CreditCard, 'Shop Handover': Handshake, Receipt: FileText };
function Locked({ title, text }) {
  const I = LOCK_ICON[title] || Lock;
  return (
    <section>
      <h2 className="mb-2 flex items-center gap-2 text-[16px] font-extrabold text-[#111111]"><I className="h-[18px] w-[18px] text-[#035C6C]" />{title}</h2>
      <div className="flex items-center gap-3 min-h-[64px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EEF0F3]"><Lock className="h-4 w-4 text-[#98A2B3]" /></span>
        <p className="text-[13.5px] text-[#667085]">{text}</p>
      </div>
    </section>
  );
}

/** App PickupStatus card: first + latest done steps, "See All Updates" expands the full track. */
function PickupStatus({ p }) {
  const [all, setAll] = useState(false);
  const pk = p.pickup || {};
  const steps = [...pickupSteps(pk), { key: 'picked', label: 'Picked up', at: pk.pickedUpAt }, { key: 'handover', label: 'Handed over at shop', at: pk.handedOverAt }, { key: 'receipt', label: 'Receipt confirmed', at: p.receivedAt }].map((s) => ({ ...s, done: Boolean(s.at) }));
  const done = steps.filter((s) => s.done);
  if (!done.length) return null;
  const complete = Boolean(pk.handedOverAt || p.receivedAt) || String(p.status).toUpperCase() === 'COMPLETED';
  const shown = all ? steps : [...new Set([done[0], done[done.length - 1]])];
  return (
    <div className="rounded-2xl border border-[#ECECEC] p-3">
      <div className="mb-2 flex items-center justify-between"><span className="text-[14px] font-extrabold text-[#111111]">Pickup Status</span><span className={cx('rounded-full px-2 py-0.5 text-[11.5px] font-bold', complete ? 'bg-[#E6F7F0] text-[#01AC77]' : 'bg-[#E5F3F5] text-[#035C6C]')}>{complete ? 'Completed' : 'In Progress'}</span></div>
      <ol className="space-y-2">
        {shown.map((s) => (
          <li key={s.key} className="flex items-start gap-2 text-[13px]">
            {s.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#01AC77]" /> : <span className="mt-1 h-3 w-3 shrink-0 rounded-full border-2 border-[#D0D5DD]" />}
            <span className="min-w-0 flex-1"><span className={cx('block font-bold', s.done ? 'text-[#111111]' : 'text-[#98A2B3]')}>{s.label}</span>{s.at ? <span className="block text-[12px] text-[#6B7280]">{new Date(s.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span> : null}</span>
          </li>
        ))}
      </ol>
      <button type="button" className="mt-2 text-[13px] font-extrabold text-[#035C6C]" onClick={() => setAll((x) => !x)}>{all ? 'Show Less' : 'See All Updates'}</button>
    </div>
  );
}

function ScheduleDialog({ p, busy, onSave, onClose }) {
  const days = useMemo(() => nextDays(14), []);
  const [date, setDate] = useState(p.pickupDate && days.includes(p.pickupDate) ? p.pickupDate : days[0]);
  const [slot, setSlot] = useState(p.pickupSlotStart ? String(p.pickupSlotStart).slice(0, 5) : '');
  const slots = timeSlots(date);
  const chosen = slots.find((s) => s.start === slot && !s.disabled);
  const err = chosen ? scheduleError({ date, slotStart: chosen.start }) : 'Select a time slot';
  const visit = p.fulfilment === 'SHOP_VISIT';
  return (
    <Modal
      title={visit ? 'Schedule Shop Visit' : 'Schedule Doorstep Pickup'}
      onClose={onClose}
      busy={busy}
      width="max-w-lg"
      footer={
        <>
          <button type="button" className={BTN_OUTLINE} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={BTN_PRIMARY} disabled={busy || Boolean(err)} onClick={() => onSave({ pickupDate: date, slotStart: chosen.start, slotEnd: chosen.end })}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Save Schedule
          </button>
        </>
      }
    >
      <p className="mb-2 text-xs font-semibold text-[#475467]">Date</p>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {days.map((d) => (
          <button key={d} type="button" aria-pressed={d === date} onClick={() => { setDate(d); setSlot(''); }} className={cx('shrink-0 rounded-xl border-[1.5px] px-3 py-2 text-[13px] font-semibold', d === date ? 'border-[#035C6C] bg-[#E5F3F5] text-[#035C6C]' : 'border-[#ECECEC]')}>{dayLabel(d)}</button>
        ))}
      </div>
      <p className="mb-2 mt-4 text-xs font-semibold text-[#475467]">Time slot</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {slots.map((s) => (
          <button key={s.start} type="button" disabled={s.disabled} aria-pressed={slot === s.start} onClick={() => setSlot(s.start)} className={cx('rounded-xl border-[1.5px] px-2 py-2 text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-40', slot === s.start ? 'border-[#035C6C] bg-[#E5F3F5] text-[#035C6C]' : 'border-[#ECECEC]')}>{s.label}</button>
        ))}
      </div>
      {slot && err ? <p role="alert" className="mt-2 text-xs font-semibold text-[#B91C1C]">{err}</p> : null}
      <p className="mt-3 text-[12px] text-[#666666]">The customer is notified of the {visit ? 'visit' : 'pickup'} time.</p>
    </Modal>
  );
}

function AssignDialog({ p, busy, onSave, onClose }) {
  const [staff, setStaff] = useState(null);
  const [err, setErr] = useState('');
  const [pick, setPick] = useState('');
  useEffect(() => {
    Promise.all([listShopStaff(), buyApi.listPurchases().catch(() => [])])
      .then(([t, ps]) => setStaff(pickupStaff(Array.isArray(t) ? t : [], Array.isArray(ps) ? ps : [], p.pickup?.personId || p.pickupPersonId)))
      .catch((e) => setErr(buySellErrorMessage(e, 'Could not load employees.')));
  }, [p]);
  const sel = staff?.find((s) => s.id === pick);
  return (
    <Modal
      title={p.pickup?.personId || p.pickupPersonId ? 'Reassign Pickup Person' : 'Assign Pickup Person'}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className={BTN_OUTLINE} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={BTN_PRIMARY} disabled={busy || !sel || sel.current} onClick={() => onSave(pick)}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Assign
          </button>
        </>
      }
    >
      <p className="mb-3 text-[13px] text-[#666666]">Employees need an Employee App login and must be checked in today. The server re-checks attendance.</p>
      {err ? <ErrorBanner message={err} /> : staff === null ? <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#035C6C]" /> : !staff.length ? (
        <p className="rounded-xl bg-[#F8F8F8] px-3 py-6 text-center text-sm text-[#666666]">No pickup persons yet. Add employees in Employee → Team.</p>
      ) : (
        <ul className="space-y-2" role="radiogroup" aria-label="Pickup person">
          {staff.map((s) => (
            <li key={s.id}>
              <button type="button" role="radio" aria-checked={pick === s.id} disabled={!s.selectable} onClick={() => setPick(s.id)} className={cx('flex w-full items-center gap-3 rounded-2xl border-[1.5px] p-3 text-left disabled:cursor-not-allowed disabled:opacity-50', pick === s.id ? 'border-[#035C6C] bg-[#E5F3F5]' : 'border-[#ECECEC]')}>
                <UserCheck className="h-5 w-5 text-[#035C6C]" />
                <span className="min-w-0 flex-1"><span className="block font-bold text-[#111111]">{s.name}</span><span className="text-[12.5px] text-[#666666]">{s.current ? 'Currently assigned' : s.role || 'Employee'}</span></span>
                <span className={cx('rounded-full px-2 py-0.5 text-[11.5px] font-semibold', s.state === 'AVAILABLE' ? 'bg-[#E3F6EA] text-[#15803D]' : s.state === 'ON_JOB' ? 'bg-amber-50 text-amber-800' : 'bg-[#F3F3F3] text-[#666666]')}>{STAFF_STATE[s.state]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {sel?.current ? <p className="mt-2 text-xs font-semibold text-[#B91C1C]">This employee already has the pickup. Choose another one to reassign.</p> : null}
    </Modal>
  );
}

export default function PurchaseDetailPage() {
  const [mobile, setMobile] = useState(null); // 'inspect' | 'receive' | 'handover' | 'reinspect' → Continue in Partner App
  const id = useSearchParams()?.get('id');
  const [p, setP] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    if (!id) return setError('No purchase order selected.');
    setError('');
    try {
      setP(await buyApi.getPurchase(id));
    } catch (err) {
      setError(err?.status === 403 ? 'Only the shop owner account can open purchase orders (or this order belongs to another shop).' : buySellErrorMessage(err, 'Could not load this purchase order.'));
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  // Steps done in the mobile apps (inspection, handover, payment…) show up here on their own:
  // refresh every 20 s while the tab is visible (status, timeline and available actions follow).
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 20000);
    return () => clearInterval(t);
  }, [load]);

  /** Runs one server step; resolves true on success (dialogs close only then). */
  async function step(name, body, success) {
    if (busy) return false; // duplicate-click guard
    setBusy(true);
    try {
      const res = await buyApi.purchaseStep(id, name, body);
      notifySuccess(success);
      setDialog(null);
      if (res && res.id) setP(res);
      await load();
      return true;
    } catch (err) {
      notifyError(buySellErrorMessage(err, 'Action failed.'));
      if (err?.status === 409) load();
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (error && !p) return <div className="space-y-3"><Link href="/shop-home/buy/orders" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#035C6C]"><ArrowLeft className="h-4 w-4" />Purchase Orders</Link><ErrorBanner message={error} onRetry={id ? load : undefined} /></div>;
  if (!p) return <div className="h-64 animate-pulse rounded-3xl bg-[#F8F8F8]" />;

  const a = purchaseActionsP4(p);
  const visit = p.fulfilment === 'SHOP_VISIT';
  const slot = p.pickupDate ? `${dayLabel(p.pickupDate)} · ${String(p.pickupSlotStart || '').slice(0, 5)}${p.pickupSlotEnd ? `–${String(p.pickupSlotEnd).slice(0, 5)}` : ''}` : null;

  // App PurchaseWorkflow.purchaseHero: one status card per purchase state.
  const who = p.pickup?.personName || p.pickupPersonName;
  const rev = p.revision || {};
  const HERO = (() => {
    const st = String(p.status || '').toUpperCase();
    if (st === 'COMPLETED') return ['Purchase Completed', 'Device received & payment confirmed', '#E6F7F0', '#01AC77'];
    if (st === 'CANCELLED') return ['Purchase Cancelled', p.cancelledBy === 'SHOP' ? `You cancelled: ${p.cancelReason || ''}` : 'The customer cancelled this sale', '#FEF3F2', '#D92D20'];
    if (['PICKUP_ACCEPTED', 'PICKUP_STARTED', 'PICKUP_ARRIVED', 'PICKUP_IN_PROGRESS'].includes(st) || p.pickup?.acceptedAt && !p.pickup?.pickedUpAt && st !== 'PICKED_UP' && !['DEVICE_RECEIVED', 'INSPECTED', 'PRICE_CONFIRMED', 'PAYMENT_PENDING', 'PAID'].includes(st)) {
      if (rev.status === 'SHOP_PENDING') return ['Approve Revised Price', `${who || 'The employee'} asks ${rupees(rev.amount)} after the inspection`, '#FFF6E6', '#B54708'];
      if (p.payment?.recordedAt) return ['Customer Paid', `${who || 'The employee'} paid at the doorstep and is collecting the device`, '#E5F3F5', '#035C6C'];
      if (rev.status === 'SHOP_APPROVED') return ['Waiting for Customer', `Final offer ${rupees(rev.amount)} is with the customer`, '#FFF6E6', '#B54708'];
      if (rev.status === 'APPROVED' || rev.status === 'SHOP_CONFIRMED') return ['Price Approved', `${who || 'The employee'} pays ${rupees(p.amount)} next`, '#E6F7F0', '#01AC77'];
      if (rev.status === 'REJECTED') return ['Customer Rejected Offer', `Declined ${rupees(rev.amount)} — keep the quote or offer another price`, '#FEF3F2', '#D92D20'];
      if (rev.status === 'REINSPECT') return ['Re-check Requested', rev.shopNote || `${who || 'The employee'} inspects the device again`, '#FFF6E6', '#B54708'];
      if (p.pickup?.inspectedAt) return ['Approve Final Price', 'Review the doorstep inspection and approve the price', '#FFF6E6', '#B54708'];
      if (p.pickup?.otpVerifiedAt) return ['Inspecting at Customer', `${who || 'The employee'} verified the OTP`, '#E5F3F5', '#035C6C'];
      return ['Pickup On the Way', `${who || 'The employee'} is going to the customer`, '#E5F3F5', '#035C6C'];
    }
    if (st === 'PICKED_UP') return ['Device Picked Up', 'Verify the handover when it reaches the shop', '#E5F3F5', '#035C6C'];
    if (st === 'DEVICE_RECEIVED') return ['Device Received', 'Inspect the device next', '#FFF6E6', '#B54708'];
    if (st === 'INSPECTED') return ['Inspection Done', 'Confirm the quote or revise the price', '#FFF6E6', '#B54708'];
    if (st === 'PRICE_REVISION_PENDING') return ['Waiting for Customer', `Revised price ${rupees(rev.amount)} sent for approval`, '#FFF6E6', '#B54708'];
    if (st === 'REVISION_REJECTED') return ['Revised Price Rejected', 'Keep the quote, offer another price, or cancel', '#FEF3F2', '#D92D20'];
    if (st === 'PRICE_CONFIRMED') return ['Final Price Agreed', p.payment?.disputeNote ? 'Customer reported a payment problem' : 'Pay the customer and record it', '#FFF6E6', '#B54708'];
    if (st === 'PAYMENT_PENDING') return ['Payment Sent', 'Waiting for the customer to confirm receipt', '#FFF6E6', '#B54708'];
    if (st === 'PAID') return ['Payment Confirmed', 'Complete the purchase', '#E6F7F0', '#01AC77'];
    if (st === 'PICKUP_ASSIGNED') return ['Pickup Assigned', `${who || 'The employee'} will collect the device`, '#E5F3F5', '#035C6C'];
    return ['Quote Accepted', visit ? 'The customer will bring the device to the shop' : 'Assign an employee to pick up the device', '#FFF6E6', '#B54708'];
  })();
  const number = `#${String(p.orderNumber || String(p.id).slice(0, 8)).replace(/^#+/, '')}`;
  const H2 = 'mb-2 text-[16px] font-extrabold text-[#111111]';
  const hasGeo = p.address?.latitude != null && p.address?.longitude != null;
  const S = String(p.status || '').toUpperCase();
  const cancelled = S === 'CANCELLED';
  const inspected = Boolean(p.inspection || p.pickup?.inspectedAt);
  const priceSettled = ['PRICE_CONFIRMED', 'PAYMENT_PENDING', 'PAID', 'COMPLETED'].includes(S) || Boolean(p.payment?.recordedAt) || (!visit && S === 'OUT_FOR_PICKUP' && ['SHOP_CONFIRMED', 'APPROVED'].includes(rev.status));
  const tracking = !visit && Boolean(p.pickup?.assignedAt || p.pickup?.personId) && !cancelled && S !== 'COMPLETED';
  // Doorstep journey / OTP / inspection run in the Employee App once someone is assigned.
  const STEPS = ['Quote Accepted', visit ? 'Shop Visit Scheduled' : 'Pickup', 'Inspection', 'Final Price', 'Payment', ...(visit ? [] : ['Handover']), 'Completed'];
  const stage = S === 'COMPLETED' ? STEPS.length - 1
    : !visit && (p.pickup?.handedOverAt || S === 'PAID') ? STEPS.length - 2
    : priceSettled ? 4 : inspected ? 3 : (p.pickup?.otpVerifiedAt || p.receivedAt || S === 'DEVICE_RECEIVED') ? 2 : 1; // quote accepted is done; scheduling is the current step
  const pickupHandoff = tracking && !p.pickup?.inspectedAt && !p.pickup?.pickedUpAt;


  return (
    <div className="mx-auto max-w-[1280px] space-y-4">
      <div className="-mx-4 -mt-4 flex items-center gap-3 border-b border-[#E6EAEE] bg-white px-4 py-3 sm:-mx-6 sm:-mt-6 sm:px-6">
        <Link href="/shop-home/buy/orders" aria-label="Back to Purchase Orders" className="rounded-full p-1.5 hover:bg-[#F3F4F6]"><ArrowLeft className="h-5 w-5" /></Link>
        <div className="min-w-0 flex-1"><h1 className="text-[20px] font-extrabold text-[#111111] sm:text-[22px]">Order Details</h1><p className="text-[13px] text-[#6B7280]">{number}</p></div>
        {p.customer?.phone ? <a href={`tel:${p.customer.phone}`} className="hidden h-10 items-center gap-2 rounded-xl border border-[#E5E7EB] px-4 text-[14px] font-bold text-[#111111] hover:border-[#035C6C] sm:inline-flex"><Phone className="h-4 w-4 text-[#035C6C]" />Call Customer</a> : null}
      </div>
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <div className="flex items-center gap-3 rounded-[14px] p-3.5" style={{ background: HERO[2] }}>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px]" style={{ background: HERO[3] }}><Package className="h-5 w-5 text-white" /></span>
        <span className="min-w-0 flex-1"><span className="block text-[15.5px] font-extrabold text-[#111111]">{HERO[0]}</span>{HERO[1] ? <span className="block text-[13px] text-[#6B7280]">{HERO[1]}</span> : null}</span>
        {!cancelled ? (
          <ol className="hidden items-start lg:flex" aria-label="Order progress">
            {STEPS.map((s, i) => (
              <li key={s} className="flex w-[84px] flex-col items-center text-center">
                <span className="relative flex w-full justify-center">
                  {i ? <span className={cx('absolute right-1/2 top-1/2 h-0.5 w-full -translate-y-1/2', i <= stage ? 'bg-[#035C6C]' : 'bg-[#D0D5DD]')} /> : null}
                  <span className={cx('relative flex h-6 w-6 items-center justify-center rounded-full border-2', i < stage ? 'border-[#035C6C] bg-[#035C6C]' : i === stage ? 'border-[#035C6C] bg-white' : 'border-[#D0D5DD] bg-white')}>{i < stage ? <Check className="h-3.5 w-3.5 text-white" strokeWidth={3} /> : i === stage ? <span className="h-2 w-2 rounded-full bg-[#035C6C]" /> : null}</span>
                </span>
                <span className={cx('mt-1 text-[11.5px] leading-tight', i <= stage ? 'font-extrabold text-[#111111]' : 'text-[#6B7280]')}>{s}</span>
              </li>
            ))}
          </ol>
        ) : null}
        <span className={cx('hidden shrink-0 rounded-full bg-white px-3 sm:inline-block py-1 text-[12.5px] font-extrabold', cancelled ? 'bg-[#FEF3F2] text-[#D92D20]' : S === 'COMPLETED' ? 'bg-[#E6F7F0] text-[#01AC77]' : 'text-[#035C6C]')}>{cancelled ? 'Cancelled' : S === 'COMPLETED' ? 'Completed' : 'In Progress'}</span>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <section>
            <h2 className={cx(H2, 'flex items-center gap-2')}><FileText className="h-[18px] w-[18px] text-[#035C6C]" />Order Summary</h2>
            <div className={cx(CARD, 'flex items-center gap-3')}>
              <span className="flex h-[58px] w-[58px] shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-[#F3F4F6]">
                {/* eslint-disable-next-line @next/next/no-img-element -- device photo */}
                {p.imageUrl ? <img src={p.imageUrl} alt="" className="h-full w-full object-contain" /> : <Package className="h-6 w-6 text-[#035C6C]/50" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-start gap-2"><span className="min-w-0 flex-1 text-[14.5px] font-extrabold text-[#111111]">{p.productName || p.modelName || 'Device'}</span><span className="shrink-0 text-[15px] font-extrabold text-[#035C6C]">{rupees(p.amount ?? p.quotedPrice)}</span></span>
                <span className="mt-0.5 block text-[12.5px] text-[#6B7280]">{[p.condition ? `Condition: ${p.condition}` : null, p.color ? `Color: ${p.color}` : null].filter(Boolean).join('  •  ')}</span>
                {p.storage ? <span className="block text-[12.5px] text-[#6B7280]">Storage: {p.storage}</span> : null}
              </span>
            </div>
          </section>

          {p.customer?.name ? (
            <section>
              <h2 className={cx(H2, 'flex items-center gap-2')}><User className="h-[18px] w-[18px] text-[#035C6C]" />Customer Info</h2>
              <div className={cx(CARD, 'flex items-center gap-3')}>
                <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full bg-[#E6F7F0] text-[16px] font-extrabold text-[#035C6C]">{String(p.customer.name).trim().charAt(0).toUpperCase()}</span>
                <span className="min-w-0 flex-1"><span className="block text-[14.5px] font-extrabold text-[#111111]">{p.customer.name}</span>{p.customer.phone ? <span className="block text-[13px] text-[#6B7280]">{p.customer.phone}</span> : null}</span>
                {p.customer.phone ? <a href={`tel:${p.customer.phone}`} aria-label={`Call ${p.customer.name}`} className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E5F3F5]"><Phone className="h-[18px] w-[18px] text-[#035C6C]" /></a> : null}
              </div>
            </section>
          ) : null}

          <section>
            <h2 className={cx(H2, 'flex items-center gap-2')}><Truck className="h-[18px] w-[18px] text-[#035C6C]" />Fulfilment Details</h2>
            <div className={cx(CARD, 'divide-y divide-[#F1F2F4] py-1')}>
              <Row label="Method"><span className="inline-flex items-center gap-1">{visit ? <Store className="h-4 w-4" /> : <Truck className="h-4 w-4" />}{visit ? 'Customer will visit my shop' : 'Pickup from Customer'}</span></Row>
              <Row label="Sell Order ID">{number}</Row>
              <Row label={visit ? 'Visit Schedule' : 'Pickup Schedule'}>{slot || 'Not scheduled yet'}</Row>
              {!visit && p.address?.line ? (
                <Row label="Address">
                  <span className="block">{p.address.line}</span>
                  {hasGeo ? <a href={`https://www.google.com/maps/dir/?api=1&destination=${p.address.latitude},${p.address.longitude}`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-[12.5px] font-extrabold text-[#035C6C]"><MapPin className="h-3.5 w-3.5" />Directions</a> : null}
                </Row>
              ) : null}
              {visit && !cancelled ? <div className="my-2 flex items-center gap-3 rounded-xl bg-[#FFF6E6] p-3"><CalendarClock className="h-5 w-5 shrink-0 text-[#B54708]" /><span className="text-[13.5px]"><b className="block text-[#111111]">Visit Notes</b><span className="text-[#475467]">Customer will bring the device to the shop for inspection.</span></span></div> : null}
              {p.cancelReason ? <Row label="Cancelled">{`${p.cancelReason}${p.cancelledBy ? ` (by ${String(p.cancelledBy).toLowerCase()})` : ''}`}</Row> : null}
            </div>
          </section>

          <InspectionReview p={p} />
        </div>

        <div className="min-w-0 space-y-4">
          <section>
            <h2 className={cx(H2, 'flex items-center gap-2')}>{visit ? <Store className="h-[18px] w-[18px] text-[#035C6C]" /> : <Truck className="h-[18px] w-[18px] text-[#035C6C]" />}{visit ? 'Shop Visit' : 'Manage Pickup'}</h2>
            <div className={cx(CARD, 'space-y-3')}>
              {!visit ? (
                <div className="flex items-center gap-3">
                  <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full bg-[#E5F3F5] text-[16px] font-extrabold text-[#035C6C]">{who ? String(who).trim().charAt(0).toUpperCase() : <UserCheck className="h-5 w-5" />}</span>
                  <span className="min-w-0 flex-1"><span className="block text-[14.5px] font-extrabold text-[#111111]">{who || 'No employee assigned'}</span><span className="block text-[12.5px] text-[#6B7280]">{who ? (p.pickup?.acceptedAt ? 'Pickup employee · Accepted' : 'Pickup employee · Waiting to accept') : 'Assign an employee to collect the device'}</span></span>
                  {p.pickup?.personPhone ? <a href={`tel:${p.pickup.personPhone}`} aria-label={`Call ${who}`} className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E5F3F5]"><Phone className="h-[18px] w-[18px] text-[#035C6C]" /></a> : null}
                </div>
              ) : null}
              {!visit ? <PickupStatus p={p} /> : null}
              {a.fulfilment ? (
                <div role="radiogroup" aria-label="Collection method" className="grid gap-2 sm:grid-cols-2">
                  {['PICKUP', 'SHOP_VISIT'].map((k) => (
                    <button key={k} type="button" role="radio" aria-checked={(visit ? 'SHOP_VISIT' : 'PICKUP') === k} disabled={busy} onClick={() => (visit ? 'SHOP_VISIT' : 'PICKUP') !== k && setDialog(`switch:${k}`)} className={cx('flex items-center gap-2 rounded-xl border-[1.5px] p-3 text-left text-[13.5px] font-bold', (visit ? 'SHOP_VISIT' : 'PICKUP') === k ? 'border-[#035C6C] bg-[#E5F3F5]' : 'border-[#E6EAEE]')}>
                      {k === 'PICKUP' ? <Truck className="h-4 w-4 text-[#035C6C]" /> : <Store className="h-4 w-4 text-[#035C6C]" />}{FULFILMENT[k].label}
                    </button>
                  ))}
                </div>
              ) : null}
              {a.schedule || a.assign ? (
                <div className="grid grid-cols-3 gap-2">
                  {tracking && hasGeo ? <a className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#E6EAEE] py-2.5 text-[12.5px] font-bold text-[#111111] hover:bg-[#F5FAFB] disabled:opacity-50" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${p.address.latitude},${p.address.longitude}`}><Navigation className="h-4 w-4 text-[#035C6C]" />Track</a> : null}
                  {a.assign ? <button type="button" className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#E6EAEE] py-2.5 text-[12.5px] font-bold text-[#111111] hover:bg-[#F5FAFB] disabled:opacity-50" disabled={busy} onClick={() => setDialog('assign')}><UserCheck className="h-4 w-4 text-[#035C6C]" />{p.pickup?.personId || p.pickupPersonId ? 'Reassign' : 'Assign'}</button> : null}
                  {a.schedule ? <button type="button" className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#E6EAEE] py-2.5 text-[12.5px] font-bold text-[#111111] hover:bg-[#F5FAFB] disabled:opacity-50" disabled={busy} onClick={() => setDialog('schedule')}><CalendarClock className="h-4 w-4 text-[#035C6C]" />{p.pickupDate ? 'Reschedule' : visit ? 'Schedule Visit' : 'Schedule Pickup'}</button> : null}
                </div>
              ) : null}
              {visit && !cancelled ? (
                <div className="rounded-xl border border-[#E5E7EB] p-3">
                  <p className="mb-2 text-[14px] font-extrabold text-[#111111]">Visit Tracking</p>
                  <ol className="space-y-2.5">
                    {[
                      ['Visit Scheduled', slot || 'Not scheduled yet', Boolean(p.pickupDate)],
                      ['Awaiting Customer Visit', 'The customer brings the device to your shop.', Boolean(p.receivedAt || ['DEVICE_RECEIVED', 'INSPECTED'].includes(S) || inspected)],
                      ['Device Inspection', 'Start inspection after the device is received.', inspected],
                      ['Final Price', 'Decide the final price after inspection.', priceSettled],
                    ].map(([t, d, ok], i, arr) => {
                      const cur = !ok && (i === 0 || arr[i - 1][2]);
                      return (
                        <li key={t} className={cx('flex items-start gap-2.5 rounded-lg', cur && 'bg-[#E5F3F5] p-2')}>
                          {ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#035C6C]" /> : <span className={cx('mt-0.5 h-5 w-5 shrink-0 rounded-full border-2', cur ? 'border-[#035C6C]' : 'border-[#D0D5DD]')} />}
                          <span><span className={cx('block text-[13.5px] font-bold', ok || cur ? 'text-[#111111]' : 'text-[#98A2B3]')}>{t}</span><span className="block text-[12px] text-[#6B7280]">{d}</span></span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ) : null}
              {pickupHandoff ? <button type="button" className={cx(BTN_PRIMARY, 'w-full')} onClick={() => setMobile('pickup')}><Smartphone className="h-4 w-4" />Doorstep Pickup · Continue in Employee App</button> : null}
            </div>
          </section>
          {!visit && !p.pickup?.inspectedAt && !cancelled ? <Locked title="Doorstep Inspection" text="Available after employee verifies customer OTP." /> : null}
          <PurchaseLifecycle p={p} busy={busy} step={step} onMobile={setMobile} />
          <div className="grid gap-4 sm:grid-cols-2 [&>section>div]:min-h-[76px]">
          {visit && !a.receive && !a.inspect && !p.inspection && !cancelled ? <Locked title="Shop Inspection" text="Unlocks when the customer brings the device to your shop." /> : null}
          {!inspected && !cancelled ? <Locked title="Final Price" text="Available after device inspection." /> : null}
          {!priceSettled && !cancelled ? <Locked title="Payment Details" text="Available after final price approval." /> : null}
          {!visit && !cancelled && !p.pickup?.handedOverAt && !a.receive && S !== 'COMPLETED' ? <Locked title="Shop Handover" text="Available after payment is completed." /> : null}
          {!cancelled && S !== 'COMPLETED' ? <Locked title="Receipt" text="Receipt will be available after purchase is completed." /> : null}
          </div>
          {mobile ? <ContinueInAppModal action={mobile} order={p} onClose={() => setMobile(null)} /> : null}

        </div>
      </div>

      {a.cancel ? <button type="button" className={cx(BTN_DANGER, 'w-full')} disabled={busy} onClick={() => setDialog('cancel')}>Cancel Purchase</button> : null}

      {dialog === 'schedule' ? <ScheduleDialog p={p} busy={busy} onClose={() => !busy && setDialog(null)} onSave={(body) => step('schedule', body, 'Schedule saved · customer notified')} /> : null}
      {dialog === 'assign' ? <AssignDialog p={p} busy={busy} onClose={() => !busy && setDialog(null)} onSave={(technicianId) => step('assign', { technicianId }, 'Pickup assigned')} /> : null}
      {dialog?.startsWith('switch:') ? (
        <ConfirmDialog
          title="Change collection method?"
          message={dialog.endsWith('SHOP_VISIT') ? 'The customer will bring the device to your shop. Any assigned pickup person is removed.' : 'Your employee will collect the device from the customer. Assign a pickup person next.'}
          confirmLabel="Change"
          busy={busy}
          onClose={() => setDialog(null)}
          onConfirm={() => step('fulfilment', { fulfilment: dialog.split(':')[1] }, 'Collection method updated')}
        />
      ) : null}
      {dialog === 'cancel' ? (
        <Modal
          title="Cancel this purchase?"
          onClose={() => !busy && setDialog(null)}
          busy={busy}
          footer={
            <>
              <button type="button" className={BTN_OUTLINE} onClick={() => setDialog(null)} disabled={busy}>Keep</button>
              <button type="button" className={BTN_DANGER} disabled={busy || Boolean(cancelError(reason))} onClick={() => step('cancel', { reason: reason.trim() }, 'Purchase cancelled')}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Cancel Purchase
              </button>
            </>
          }
        >
          <p className="text-sm text-[#111111]">The customer is informed. This can’t be undone.</p>
          <label className="mt-3 block">
            <span className="mb-1 block text-xs font-semibold text-[#475467]">Reason (required)</span>
            <textarea rows={3} maxLength={500} className={INPUT} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          {reason && cancelError(reason) ? <p className="mt-1 text-xs font-semibold text-[#B91C1C]">{cancelError(reason)}</p> : null}
        </Modal>
      ) : null}
    </div>
  );
}
