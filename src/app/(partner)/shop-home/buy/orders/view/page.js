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
import { ArrowLeft, CalendarClock, Loader2, MapPin, Package, Phone, Store, Truck, UserCheck } from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import StatusBadge from '@/components/shop-dashboard/StatusBadge';
import { BTN_DANGER, BTN_OUTLINE, BTN_PRIMARY, ConfirmDialog, Modal, rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { buyApi, buySellErrorMessage, listShopStaff } from '@/lib/buySellApi';
import { PURCHASE_STATUS } from '@/lib/buySellStatus';
import { FULFILMENT, STAFF_STATE, cancelError, nextDays, pickupStaff, purchaseActionsP4, scheduleError, timeSlots } from '@/lib/buyLeads';
import PurchaseLifecycle, { PurchaseTimeline } from '@/components/shop-dashboard/purchase/PurchaseLifecycle';
import { notifyError, notifySuccess } from '@/lib/toast';

const CARD = 'rounded-3xl border border-[#ECECEC] bg-white p-4 sm:p-5';
const INPUT = 'w-full rounded-xl border border-[#ECECEC] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#035C6C] focus:ring-4 focus:ring-[#035C6C]/10';
const dayLabel = (d) => new Date(`${d}T00:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

function Row({ label, children }) {
  if (children == null || children === '') return null;
  return <div className="flex justify-between gap-4 py-2 text-[14px]"><span className="text-[#666666]">{label}</span><span className="text-right font-semibold text-[#111111]">{children}</span></div>;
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
  const ans = p.customerAnswers || {};
  const slot = p.pickupDate ? `${dayLabel(p.pickupDate)} · ${String(p.pickupSlotStart || '').slice(0, 5)}${p.pickupSlotEnd ? `–${String(p.pickupSlotEnd).slice(0, 5)}` : ''}` : null;

  return (
    <div className="space-y-4">
      <Link href="/shop-home/buy/orders" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#035C6C]"><ArrowLeft className="h-4 w-4" />Purchase Orders</Link>
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <section className={cx(CARD, 'flex flex-col gap-4 sm:flex-row sm:items-center')}>
        <span className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#ECECEC] bg-[#F8F8F8]">
          {p.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- device photo
            <img src={p.imageUrl} alt="" className="h-full w-full object-contain p-1" />
          ) : <Package className="h-8 w-8 text-[#035C6C]/50" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-extrabold text-[#035C6C]">#{String(p.orderNumber || String(p.id).slice(0, 8)).replace(/^#+/, '')}</p>
          <h1 className="text-[20px] font-extrabold text-[#111111]">{p.productName || p.modelName || 'Device'}</h1>
          <p className="text-[13.5px] text-[#475467]">{[p.storage, p.color, p.condition].filter(Boolean).join(' • ')}</p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-[13px] text-[#666666]">Accepted quote</p>
          <p className="text-[24px] font-extrabold text-[#111111]">{rupees(p.quotedPrice ?? p.amount)}</p>
          <StatusBadge map={PURCHASE_STATUS} status={p.status} />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-4">
          <section className={CARD}>
            <h2 className="mb-1 text-[16px] font-extrabold text-[#111111]">Customer &amp; Collection</h2>
            <div className="divide-y divide-[#ECECEC]">
              <Row label="Customer">{p.customer?.name}</Row>
              <Row label="Phone">{p.customer?.phone ? <a href={`tel:${p.customer.phone}`} className="inline-flex items-center gap-1 text-[#035C6C]"><Phone className="h-3.5 w-3.5" />{p.customer.phone}</a> : null}</Row>
              <Row label="Collection"><span className="inline-flex items-center gap-1">{visit ? <Store className="h-4 w-4" /> : <Truck className="h-4 w-4" />}{FULFILMENT[visit ? 'SHOP_VISIT' : 'PICKUP'].short}</span></Row>
              {!visit ? <Row label="Pickup address">{p.address?.line ? <span className="inline-flex items-start gap-1"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />{p.address.line}</span> : null}</Row> : null}
              <Row label={visit ? 'Visit time' : 'Pickup time'}>{slot || 'Not scheduled'}</Row>
              {!visit ? <Row label="Pickup person">{p.pickup?.personName || p.pickupPersonName || 'Not assigned'}</Row> : null}
              <Row label="Customer expected">{p.expectedPrice ? rupees(p.expectedPrice) : null}</Row>
              <Row label="IMEI">{p.imei}</Row>
              {p.cancelReason ? <Row label="Cancelled">{`${p.cancelReason}${p.cancelledBy ? ` (by ${String(p.cancelledBy).toLowerCase()})` : ''}`}</Row> : null}
            </div>
          </section>

          <section className={CARD}>
            <h2 className="mb-1 text-[16px] font-extrabold text-[#111111]">Customer’s Device Check</h2>
            <div className="divide-y divide-[#ECECEC]">
              <Row label="Working condition">{ans.workingCondition}</Row>
              <Row label="Condition summary">{ans.conditionSummary}</Row>
              {(ans.screening || []).map((s, i) => <Row key={`s${i}`} label={s.question}>{s.answer}</Row>)}
              {(ans.conditions || []).map((c, i) => <Row key={`c${i}`} label={c.group}>{c.option}</Row>)}
              <Row label="Issues">{(ans.issues || []).join(', ') || null}</Row>
              <Row label="Accessories">{(ans.accessories || []).join(', ') || null}</Row>
            </div>
            {!Object.keys(ans).length ? <p className="text-[13px] text-[#666666]">The customer did not share a device check.</p> : null}
          </section>

          {a.schedule || a.assign || a.cancel || a.fulfilment ? (
            <section className={cx(CARD, 'space-y-3')}>
              <h2 className="text-[16px] font-extrabold text-[#111111]">Actions</h2>
              {a.fulfilment ? (
                <div role="radiogroup" aria-label="Collection method" className="grid gap-2 sm:grid-cols-2">
                  {['PICKUP', 'SHOP_VISIT'].map((k) => (
                    <button key={k} type="button" role="radio" aria-checked={(visit ? 'SHOP_VISIT' : 'PICKUP') === k} disabled={busy} onClick={() => (visit ? 'SHOP_VISIT' : 'PICKUP') !== k && setDialog(`switch:${k}`)} className={cx('flex items-center gap-2 rounded-2xl border-[1.5px] p-3 text-left text-[13.5px] font-semibold', (visit ? 'SHOP_VISIT' : 'PICKUP') === k ? 'border-[#035C6C] bg-[#E5F3F5]' : 'border-[#ECECEC]')}>
                      {k === 'PICKUP' ? <Truck className="h-4 w-4 text-[#035C6C]" /> : <Store className="h-4 w-4 text-[#035C6C]" />}{FULFILMENT[k].label}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {a.schedule ? <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => setDialog('schedule')}><CalendarClock className="h-4 w-4" />{p.pickupDate ? 'Reschedule' : visit ? 'Schedule Visit' : 'Schedule Pickup'}</button> : null}
                {a.assign ? <button type="button" className={BTN_OUTLINE} disabled={busy} onClick={() => setDialog('assign')}><UserCheck className="h-4 w-4" />{p.pickup?.personId || p.pickupPersonId ? 'Reassign Pickup' : 'Assign Pickup'}</button> : null}
                {a.cancel ? <button type="button" className={BTN_DANGER} disabled={busy} onClick={() => setDialog('cancel')}>Cancel Purchase</button> : null}
              </div>
            </section>
          ) : null}

          <PurchaseLifecycle p={p} busy={busy} step={step} />
        </div>

        <div className="space-y-4">
          <PurchaseTimeline p={p} />
        </div>
      </div>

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
