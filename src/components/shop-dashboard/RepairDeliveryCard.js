'use client';

/**
 * Repair Return Delivery — Partner App RepairDeliveryCard on the website (Booking Details).
 * GET  {TICKET}/tickets/{id}/repair-delivery → { eligibility, delivery, events }
 * POST …/schedule { date, slotStart, slotEnd, technicianId } · …/assign { technicianId } · …/reschedule { date, slotStart, slotEnd }
 * POST …/release · …/receive-return
 * Employee choice uses the shared EmployeeAssignModal (live attendance; the server enforces it).
 */
import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Check, ChevronDown, ChevronUp, CircleAlert, PackageCheck, Phone, RotateCcw, Truck, UserPlus, X } from 'lucide-react';

import { cx } from '@/components/site/ui';
import EmployeeAssignModal from '@/components/shop-dashboard/EmployeeAssignModal';
import { TICKET_BASE } from '@/lib/api';
import { shopRequest } from '@/lib/shopApi';
import { notifyError, notifySuccess } from '@/lib/toast';

const DELIVERABLE = ['READY', 'INVOICE_GENERATED', 'INVOICE_READY', 'DELIVERED_PROCESSING'];
const AT_SHOP = ['UNASSIGNED', 'ASSIGNED', 'ACCEPTED', 'RETURNED'];
const SLOTS = Array.from({ length: 12 }, (_, i) => 9 + i); // 9 AM – 8 PM starts
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hh = (h) => `${String(h).padStart(2, '0')}:00`;
const h12 = (h) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const money = (v) => (v == null ? '—' : `₹${Number(v).toLocaleString('en-IN')}`);
const when = (iso) => { if (!iso) return ''; const d = new Date(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })}`; };
function slotText(d) {
  if (!d?.scheduledDate) return '—';
  const [y, m, day] = d.scheduledDate.split('-').map(Number);
  return `${day} ${MONTHS[m - 1]} ${y}, ${h12(Number(String(d.slotStart || '').slice(0, 2)))} – ${h12(Number(String(d.slotEnd || '').slice(0, 2)))}`;
}
const api = (ticketId, path = '', body) => shopRequest(TICKET_BASE(), `/tickets/${encodeURIComponent(ticketId)}/repair-delivery${path}`, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });

function Btn({ children, icon: Icon, onClick, outline, busy, disabled }) {
  return (
    <button type="button" onClick={onClick} disabled={busy || disabled} className={cx('inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#035C6C] px-3 text-[13px] font-extrabold disabled:opacity-50', outline ? 'bg-white text-[#035C6C]' : 'bg-[#035C6C] text-white')}>
      {Icon ? <Icon className="h-4 w-4" /> : null}{busy ? 'Please wait…' : children}
    </button>
  );
}

/** Date + slot picker (Schedule / Reschedule). */
function SlotSheet({ title, initial, cta, onClose, onNext }) {
  const now = new Date();
  const first = new Date(); if (first.getHours() > SLOTS[SLOTS.length - 1]) first.setDate(first.getDate() + 1);
  const [date, setDate] = useState(initial?.scheduledDate || ymd(first));
  const [hour, setHour] = useState(initial?.slotStart ? Number(String(initial.slotStart).slice(0, 2)) : null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const days = Array.from({ length: 11 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; }).filter((d, i) => i > 0 || d.getHours() <= SLOTS[SLOTS.length - 1]).slice(0, 10);
  const free = SLOTS.filter((h) => !(date === ymd(now) && h < now.getHours()));
  const pick = hour != null && free.includes(hour) ? hour : free[0] ?? null;
  async function go() {
    if (!date || pick == null) { setError('Pick the delivery date and time slot.'); return; }
    setBusy(true); setError('');
    try { await onNext({ date, slotStart: hh(pick), slotEnd: hh(pick + 1) }); } catch (e) { setError(e?.message || 'Could not save. Please try again.'); } finally { setBusy(false); }
  }
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0B1739]/40 p-4" onMouseDown={() => !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()} className="w-full max-w-[520px] rounded-[22px] bg-white p-5 shadow-xl">
        <div className="flex items-center"><h2 className="flex-1 text-[18px] font-extrabold text-[#111111]">{title}</h2><button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F3F4F6]"><X className="h-4 w-4" /></button></div>
        <p className="mt-4 text-[13px] font-extrabold text-[#111111]">Delivery Date</p>
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {days.map((d) => { const v = ymd(d); const on = date === v; return (
            <button key={v} type="button" onClick={() => { setDate(v); setHour(null); }} className={cx('w-[58px] shrink-0 rounded-xl border py-2 text-center', on ? 'border-[#035C6C] bg-[#035C6C] text-white' : 'border-[#E5E7EB] text-[#111111]')}>
              <span className={cx('block text-[11px]', on ? 'text-white' : 'text-[#6B7280]')}>{DAYS[d.getDay()]}</span><b className="block text-[16px]">{d.getDate()}</b><span className={cx('block text-[10.5px]', on ? 'text-white' : 'text-[#6B7280]')}>{MONTHS[d.getMonth()]}</span>
            </button>); })}
        </div>
        <p className="mt-4 text-[13px] font-extrabold text-[#111111]">Time Slot</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {free.map((h) => <button key={h} type="button" onClick={() => setHour(h)} className={cx('rounded-xl border py-2 text-[12.5px] font-bold', pick === h ? 'border-[#035C6C] bg-[#035C6C] text-white' : 'border-[#E5E7EB] text-[#111111]')}>{`${h12(h)} – ${h12(h + 1)}`}</button>)}
        </div>
        {error ? <p className="mt-3 text-[13px] font-bold text-[#DC2626]">{error}</p> : null}
        <div className="mt-4 flex"><Btn icon={CalendarClock} busy={busy} onClick={go}>{cta}</Btn></div>
      </div>
    </div>
  );
}

export default function RepairDeliveryCard({ ticketId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [sheet, setSheet] = useState(null); // schedule | reschedule | assign
  const [slot, setSlot] = useState(null); // chosen slot while picking the employee for a new schedule
  const [busy, setBusy] = useState(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    if (!ticketId) return;
    try { setData(await api(ticketId)); setError(''); } catch (e) { setError(e?.message || 'Could not load the delivery.'); }
  }, [ticketId]);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 20000);
    return () => clearInterval(t);
  }, [load]);

  if (!data && !error) return null;
  const el = data?.eligibility || {};
  const d = data?.delivery || null;
  if (!d && (el.doorstep === false || !(el.canSchedule || el.returnPath || DELIVERABLE.includes(el.ticketStatus)))) return null;

  const run = async (key, path, done) => {
    if (busy) return;
    setBusy(key);
    try { setData(await api(ticketId, path, {})); notifySuccess(done); } catch (e) { notifyError(e, 'Could not update'); load(); } finally { setBusy(null); }
  };
  const st = d?.status;
  const atShop = !d || AT_SHOP.includes(st);
  const tone = st === 'DELIVERED' ? 'bg-[#E7F7F0] text-[#01AC77]' : ['FAILED', 'RETURNING', 'UNASSIGNED'].includes(st) ? 'bg-[#FEF3C7] text-[#B45309]' : 'bg-[#E5F3F5] text-[#035C6C]';
  const events = data?.events || [];
  const Row = ({ label, value, warn }) => <div className="flex text-[13px]"><span className="w-[150px] shrink-0 text-[#6B7280]">{label}</span><b className={warn ? 'text-[#B45309]' : 'text-[#111111]'}>{value}</b></div>;

  return (
    <section className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E5F3F5] text-[#035C6C]"><Truck className="h-[18px] w-[18px]" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-extrabold text-[#111111]">Return Delivery</p>
          <p className="text-[12px] text-[#6B7280]">{d ? `Attempt ${d.attempt}${d.returnPath ? ' · Return to Customer' : ''}` : el.returnPath ? 'Return the device to the customer (not repaired)' : 'Deliver the repaired device to the customer'}</p>
        </div>
        {d ? <span className={cx('rounded-full px-2.5 py-1 text-[11px] font-extrabold', tone)}>{d.statusLabel}</span> : null}
      </div>
      {error ? <p className="mt-2 text-[12.5px] text-[#DC2626]">{error}</p> : null}

      {!d ? (
        <>
          <div className="mt-3 flex gap-2">
            {(el.returnPath ? [['Return to Customer', true], ['Invoice optional', true]] : [['QC Passed', el.qcPassed], ['Invoice', !!el.invoice], ['Repair Ready', DELIVERABLE.includes(el.ticketStatus)]]).map(([t, ok]) => (
              <span key={t} className={cx('flex flex-1 items-center gap-1 rounded-lg px-2 py-1.5 text-[11.5px] font-bold', ok ? 'bg-[#E7F7F0] text-[#01AC77]' : 'bg-[#FEF2F2] text-[#DC2626]')}>{ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}{t}</span>
            ))}
          </div>
          {(el.reasons || []).length ? <p className="mt-2 flex gap-1.5 text-[12.5px] text-[#B45309]"><CircleAlert className="h-4 w-4 shrink-0" />{el.reasons[0]}</p> : null}
          <div className="mt-3 flex"><Btn icon={CalendarClock} disabled={!el.canSchedule} onClick={() => setSheet('schedule')}>Schedule Delivery</Btn></div>
        </>
      ) : (
        <>
          <div className="mt-3 space-y-1.5">
            <Row label="Schedule" value={slotText(d)} />
            <Row label="Employee" value={d.employee ? d.employee.name : 'Not assigned'} />
            {d.address ? <Row label="Address" value={d.address} /> : null}
            <Row label="Amount to collect" value={money(d.amountDue)} />
            {d.collectedAt ? <Row label="Collected from shop" value={when(d.collectedAt)} /> : null}
            {d.deliveredAt ? <Row label="Delivered" value={`${when(d.deliveredAt)}${d.amountCollected > 0 ? ` · ${money(d.amountCollected)} ${d.paymentMethod || ''}` : ''}`} /> : null}
            {d.failReason ? <Row label="Last attempt" value={`Failed — ${d.failReason}`} warn /> : null}
            {d.declinedReason && st === 'UNASSIGNED' ? <Row label="Declined" value={d.declinedReason} warn /> : null}
          </div>
          {st !== 'DELIVERED' ? (
            <div className="mt-3 space-y-2">
              {st === 'ACCEPTED' && !d.releasedAt ? <div className="flex"><Btn icon={PackageCheck} busy={busy === 'release'} onClick={() => window.confirm(`Hand the repaired device to ${d.employee?.name}?`) && run('release', '/release', 'Device released')}>Release Device to Employee</Btn></div> : null}
              {['FAILED', 'RETURNING'].includes(st) ? <div className="flex"><Btn icon={RotateCcw} busy={busy === 'return'} onClick={() => window.confirm('Is the device back at the shop?') && run('return', '/receive-return', 'Device received back')}>Confirm Device Received Back</Btn></div> : null}
              {atShop ? (
                <div className="flex gap-2">
                  <Btn icon={UserPlus} outline={st !== 'UNASSIGNED'} onClick={() => setSheet('assign')}>{st === 'UNASSIGNED' ? 'Assign Employee' : 'Reassign'}</Btn>
                  <Btn icon={CalendarClock} outline onClick={() => setSheet(st === 'RETURNED' ? 'schedule' : 'reschedule')}>{st === 'RETURNED' ? 'Schedule Retry' : 'Reschedule'}</Btn>
                </div>
              ) : null}
              {d.employee?.phone ? <a href={`tel:${d.employee.phone}`} className="inline-flex items-center gap-1.5 text-[13px] font-extrabold text-[#035C6C]"><Phone className="h-4 w-4" />Call {d.employee.name}</a> : null}
            </div>
          ) : el.canSchedule ? <div className="mt-3 flex"><Btn icon={CalendarClock} onClick={() => setSheet('schedule')}>Schedule Delivery</Btn></div> : null}

          <button type="button" onClick={() => setOpen((v) => !v)} className="mt-3 flex w-full items-center text-[13px] font-extrabold text-[#035C6C]"><span className="flex-1 text-left">Track Delivery ({events.length})</span>{open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</button>
          {open ? (
            <ol className="mt-2">
              {events.map((e, i) => (
                <li key={`${e.at}-${i}`} className="flex gap-2.5 pb-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#035C6C] text-white"><Check className="h-3 w-3" /></span>
                  <span><b className="block text-[13px] text-[#111111]">{e.label}</b>{e.note ? <span className="block text-[12px] text-[#374151]">{e.note}</span> : null}{e.at ? <span className="block text-[11.5px] text-[#6B7280]">{when(e.at)}</span> : null}</span>
                </li>
              ))}
            </ol>
          ) : null}
        </>
      )}

      {sheet === 'schedule' || sheet === 'reschedule' ? (
        <SlotSheet
          title={sheet === 'reschedule' ? 'Reschedule Delivery' : 'Schedule Delivery'}
          cta={sheet === 'reschedule' ? 'Save New Time' : 'Next: Choose Employee'}
          initial={d}
          onClose={() => setSheet(null)}
          onNext={async (v) => {
            if (sheet === 'reschedule') {
              setData(await api(ticketId, '/reschedule', v));
              setSheet(null);
              notifySuccess('Delivery rescheduled');
            } else { setSlot(v); setSheet('pick'); }
          }}
        />
      ) : null}

      {/* Delivery needs an Employee App login, so only employees with a user id can be chosen. */}
      <EmployeeAssignModal
        open={sheet === 'assign' || sheet === 'pick'}
        title={sheet === 'assign' && d?.employee ? 'Reassign Delivery Employee' : 'Assign Delivery Employee'}
        subtitle={sheet === 'pick' && slot ? `Delivery on ${slotText({ scheduledDate: slot.date, slotStart: slot.slotStart, slotEnd: slot.slotEnd })}` : 'Return delivery'}
        icon={Truck}
        currentId={d?.employee?.id ? String(d.employee.id) : null}
        keyOf={(e) => (e.userId ? e.id : null)}
        onClose={() => setSheet(null)}
        onConfirm={async (e) => {
          setData(sheet === 'pick' ? await api(ticketId, '/schedule', { ...slot, technicianId: e.id }) : await api(ticketId, '/assign', { technicianId: e.id }));
          notifySuccess(sheet === 'pick' ? 'Delivery scheduled' : 'Employee assigned');
        }}
      />
    </section>
  );
}
