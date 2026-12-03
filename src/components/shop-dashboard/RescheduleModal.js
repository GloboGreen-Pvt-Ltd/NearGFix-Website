'use client';

/**
 * RescheduleModal — "Re-Schedule" on a Bookings card: move the booking's
 * delivery date/time.
 *
 * Shows, read-only, when it was Booked On and the Delivery time currently on
 * record (the repair ticket's estimatedDeliveryAt, read fresh with GET
 * /tickets/{id}; when none is saved, the same estimate the Details page shows
 * — booked time + duration + 2 h — labelled as an estimate). The one editable
 * field is the updated delivery date & time, saved through
 * updateTicketSchedule() (PUT /tickets/{id}, only estimatedDeliveryAt changes,
 * status untouched). onSaved(ticket) gets the updated ticket.
 */

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react';

import { fetchTicket, updateTicketSchedule } from '@/lib/shopDashboard';
import { notifyError, notifySuccess } from '@/lib/toast';

/** Date -> the "YYYY-MM-DDTHH:mm" a datetime-local input takes (local time). */
function toLocalInput(d) {
  if (!d || Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toDate(value) {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

const fmt = (d) => (d ? d.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—');

function ReadOnlyRow({ icon: Icon, label, value, caption }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-pt-line bg-[#F8F8F8] px-3.5 py-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-pt-tint text-pt-primary">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-wide text-pt-muted">{label}</p>
        <p className="text-[14px] font-bold text-pt-ink">{value}</p>
        {caption ? <p className="text-[11.5px] text-[#98A2B3]">{caption}</p> : null}
      </div>
    </div>
  );
}

const INPUT_CLS =
  'mt-1.5 w-full rounded-xl border border-pt-line bg-white px-3 py-2.5 text-[14px] font-semibold normal-case tracking-normal text-pt-ink focus:border-pt-primary focus:outline-none focus:ring-4 focus:ring-[#035C6C]/10 disabled:bg-[#F8F8F8]';

export default function RescheduleModal({ open, ticketId, bookingLabel, bookedAt, durationHours, onClose, onSaved }) {
  const [current, setCurrent] = useState({ booked: null, delivery: null, estimated: false });
  const [nextDelivery, setNextDelivery] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [monthShift, setMonthShift] = useState(0);

  useEffect(() => {
    if (!open || !ticketId) return undefined;
    let alive = true;
    setErr('');
    setNextDelivery('');
    setMonthShift(0);
    setCurrent({ booked: toDate(bookedAt), delivery: null, estimated: false });
    setLoading(true);
    fetchTicket(ticketId)
      .then((t) => {
        if (!alive) return;
        const booked = toDate(bookedAt) || toDate(t?.createdAt);
        const saved = toDate(t?.estimatedDeliveryAt);
        const hours = Number(durationHours) || 2;
        const estimate = booked ? new Date(booked.getTime() + (hours + 2) * 3600 * 1000) : null;
        setCurrent({ booked, delivery: saved || estimate, estimated: !saved });
      })
      .catch((e) => alive && setErr(e?.message || 'Could not load the current schedule.'))
      .finally(() => alive && setLoading(false));
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      alive = false;
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ticketId]);

  if (!open || typeof document === 'undefined') return null;

  // Partner App "Reschedule Booking" sheet: month calendar + Hour / Minute / AM-PM.
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const sel = nextDelivery ? new Date(nextDelivery) : null;
  const view = sel || current.delivery || new Date();
  const month = new Date(view.getFullYear(), view.getMonth() + monthShift, 1);
  const firstDow = month.getDay();
  const cells = Array.from({ length: 42 }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i - firstDow + 1));
  const lastRow = cells.slice(35).every((d) => d.getMonth() !== month.getMonth()) ? 35 : 42;
  const h12 = sel ? ((sel.getHours() + 11) % 12) + 1 : 3;
  const mm = sel ? sel.getMinutes() : 0;
  const pm = sel ? sel.getHours() >= 12 : true;
  const setParts = ({ day = sel || today, hour = h12, minute = mm, isPm = pm }) => {
    const d = new Date(day.getFullYear(), day.getMonth(), day.getDate(), (hour % 12) + (isPm ? 12 : 0), minute);
    setNextDelivery(toLocalInput(d));
    setErr('');
  };
  const minOk = (d) => d >= today;

  async function save() {
    if (!nextDelivery) {
      setErr('Pick the updated delivery date & time.');
      return;
    }
    const deliveryAt = new Date(nextDelivery);
    if (current.booked && deliveryAt < current.booked) {
      setErr('Delivery can’t be before the booking date.');
      return;
    }
    setSaving(true);
    setErr('');
    try {
      const ticket = await updateTicketSchedule(ticketId, { estimatedDeliveryAt: deliveryAt.toISOString() });
      notifySuccess('Delivery time updated');
      onSaved?.(ticket);
      onClose();
    } catch (e) {
      notifyError(e, 'Could not update the delivery time.');
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-[#111111]/60 sm:items-center sm:p-4" onClick={onClose} role="presentation">
      <div role="dialog" aria-modal="true" aria-label="Reschedule Booking" onClick={(e) => e.stopPropagation()}
        className="max-h-[94dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-[28px] bg-white p-5 shadow-[0_24px_60px_rgba(16,24,40,0.25)] sm:rounded-xl">
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-pt-line sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-pt-section font-semibold text-pt-ink">Reschedule Booking</h2>
            {bookingLabel ? <p className="mt-0.5 text-[14px] text-pt-muted">Booking {bookingLabel}</p> : null}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full bg-pt-tint p-2 text-pt-primary"><X className="h-4 w-4" /></button>
        </div>

        <div className="mt-4 rounded-xl border border-pt-line bg-[#F9FAFB] px-4 py-3">
          <p className="text-[13px] text-pt-muted">Current delivery</p>
          <p className="text-[16px] font-semibold text-pt-ink">{loading ? 'Loading…' : current.delivery && !current.estimated ? fmt(current.delivery) : 'Not set'}</p>
        </div>

        <p className="mb-2 mt-4 text-[12px] font-semibold tracking-[0.12em] text-[#98A2B3]">NEW DATE</p>
        <div className="flex items-center justify-between">
          <button type="button" aria-label="Previous month" onClick={() => setMonthShift((s) => s - 1)} disabled={month <= new Date(today.getFullYear(), today.getMonth(), 1)} className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F3F4F6] disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
          <p className="text-[16px] font-semibold text-pt-ink">{month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</p>
          <button type="button" aria-label="Next month" onClick={() => setMonthShift((s) => s + 1)} className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F3F4F6]"><ChevronRight className="h-4 w-4" /></button>
        </div>
        <div className="mt-2 grid grid-cols-7 text-center text-[12.5px] text-pt-muted">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <span key={d} className="py-1">{d}</span>)}</div>
        <div className="grid grid-cols-7 gap-y-1 text-center">
          {cells.slice(0, lastRow).map((d) => {
            const inMonth = d.getMonth() === month.getMonth();
            const picked = sel && d.toDateString() === sel.toDateString();
            const ok = minOk(d);
            return (
              <button key={d.toISOString()} type="button" disabled={!ok} onClick={() => setParts({ day: d })}
                className={`mx-auto flex h-10 w-10 items-center justify-center rounded-full text-[14.5px] ${picked ? 'bg-pt-primary font-semibold text-white' : !ok || !inMonth ? 'text-[#C4CBD4]' : 'text-pt-ink hover:bg-pt-tint'}`}>
                {String(d.getDate()).padStart(2, '0')}
              </button>
            );
          })}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3">
          {[['HOUR', h12, Array.from({ length: 12 }, (_, i) => i + 1), (x) => setParts({ hour: Number(x) })],
            ['MINUTE', mm, [0, 15, 30, 45], (x) => setParts({ minute: Number(x) })]].map(([lbl, val, opts, on]) => (
            <label key={lbl} className="block">
              <span className="mb-1 block text-[12px] font-semibold tracking-[0.12em] text-[#98A2B3]">{lbl}</span>
              <select value={val} onChange={(e) => on(e.target.value)} className="h-12 w-full rounded-xl bg-[#F3F4F6] px-3 text-[16px] outline-none">
                {opts.map((o) => <option key={o} value={o}>{String(o).padStart(2, '0')}</option>)}
              </select>
            </label>
          ))}
          <label className="block">
            <span className="mb-1 block text-[12px] font-semibold tracking-[0.12em] text-[#98A2B3]">AM / PM</span>
            <select value={pm ? 'PM' : 'AM'} onChange={(e) => setParts({ isPm: e.target.value === 'PM' })} className="h-12 w-full rounded-xl bg-[#F3F4F6] px-3 text-[16px] outline-none">
              <option>AM</option><option>PM</option>
            </select>
          </label>
        </div>

        {sel ? (
          <div className="mt-4 rounded-xl bg-pt-tint px-4 py-3">
            <p className="text-[17px] font-semibold text-pt-primary">{sel.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })} · {sel.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toUpperCase()}</p>
            <p className="text-[13.5px] text-[#475467]">New delivery date &amp; time for this booking.</p>
          </div>
        ) : null}
        {err ? <p className="mt-2 text-[13px] font-semibold text-pt-error">{err}</p> : null}

        <button type="button" onClick={save} disabled={saving || loading || !sel} className="mt-4 flex h-13 w-full items-center justify-center gap-2 rounded-full bg-pt-primary py-3.5 text-[17px] font-semibold text-white disabled:opacity-50">
          {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : null}Reschedule
        </button>
      </div>
    </div>,
    document.body,
  );
}
