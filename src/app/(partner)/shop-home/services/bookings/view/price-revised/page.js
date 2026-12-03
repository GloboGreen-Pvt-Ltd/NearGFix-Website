'use client';

/**
 * Price Revised — Partner App PriceRevisedScreen: change an existing service's price or cancel it.
 * POST {TICKET}/tickets/{id}/price-revision { changes, reason, notes, customerApproved }
 * (same request the Edit Booking revision used). Opened from Booking Details › Price Revised.
 */
import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from '@/lib/portalNavigation';
import { ArrowLeft, Circle, CircleCheck, Loader2, Smartphone, XCircle } from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { TICKET_BASE } from '@/lib/api';
import { shopRequest } from '@/lib/shopApi';
import { fetchTicket } from '@/lib/shopDashboard';
import { priceItemsFromTicket } from '@/lib/invoice';
import { bookingRef } from '@/lib/orderStages';
import { resolveMediaUrl } from '@/lib/deviceImage';
import { notifyError, notifySuccess } from '@/lib/toast';

const REASONS = ['Price Correction', 'Customer Discount', 'Spare Part Price Change', 'Service Cancelled', 'Other'];
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const amountOf = (m) => Number(m?.amount ?? m?.price ?? 0) || 0;
const itemLabel = (x) => String(x?.label || x?.serviceName || x?.name || '').trim();
const identityOf = (m) => {
  for (const k of ['id', 'serviceId', 'code', 'serviceCode', 'label', 'serviceName']) {
    const v = m?.[k];
    if (v != null && String(v).trim() && String(v).toUpperCase() !== 'OTHER') return String(v).trim().toLowerCase();
  }
  return '';
};
const parseJson = (v, fb) => { try { return v ? JSON.parse(v) : fb; } catch { return fb; } };
const CARD = 'rounded-xl border border-pt-line bg-white p-4';
const H = ({ children }) => <h2 className="mb-2 mt-5 text-[15px] font-semibold text-pt-ink">{children}</h2>;

export default function PriceRevisedPage() {
  const q = useSearchParams();
  const router = useRouter();
  const id = q.get('id');
  const ticketId = q.get('ticket');
  const back = `/shop-home/services/bookings/view/details/?id=${encodeURIComponent(id || '')}`;
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState('');
  const [prices, setPrices] = useState({});
  const [cancelled, setCancelled] = useState({});
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [approved, setApproved] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!ticketId) { setError('This booking has no repair ticket yet.'); return; }
    setError('');
    try { setTicket(await fetchTicket(ticketId)); } catch (e) { setError(e?.message || 'Could not load this booking.'); }
  }, [ticketId]);
  useEffect(() => { load(); }, [load]);

  const items = (() => {
    const p = parseJson(ticket?.priceItemsJson, null);
    return Array.isArray(p) ? p : ticket ? priceItemsFromTicket(ticket) : [];
  })();
  const current = ticket ? Number(ticket.estimatedPrice ?? items.reduce((a, m) => a + amountOf(m), 0)) || 0 : 0;
  const rows = items.map((m, i) => {
    const old = amountOf(m);
    const raw = prices[i] ?? '';
    const isCancelled = !!cancelled[i];
    const blank = String(raw).trim() === '';
    const valid = blank || Number(raw) >= 0;
    const next = isCancelled ? 0 : blank || !valid ? old : Number(raw);
    return { m, i, old, raw, valid, next, isCancelled, diff: next - old, changed: isCancelled || (!blank && valid && Number(raw) !== old) };
  });
  const changes = rows.filter((r) => r.changed);
  const adjustment = rows.reduce((a, r) => a + (r.valid ? r.next - r.old : 0), 0);
  const proposed = Math.max(0, current + adjustment);
  const status = String(ticket?.status || '').toUpperCase();
  const locked = ['DELIVERED', 'CANCELLED'].includes(status);
  const allCancelled = rows.length > 0 && rows.every((r) => r.isCancelled);
  const notesOk = reason !== 'Other' || notes.trim().length >= 3;
  const canSubmit = changes.length > 0 && !rows.some((r) => !r.isCancelled && !r.valid) && !allCancelled && !!reason && notesOk && approved && !saving && !locked;
  const hint = !changes.length ? 'Change a price or cancel a service.' : allCancelled ? 'At least one service must stay on the booking.' : !reason ? 'Select the reason for revision.' : !notesOk ? 'Add a note for "Other".' : !approved ? 'Confirm the customer approved the revised price.' : '';

  function toggleCancel(i) {
    setCancelled((c) => { const n = { ...c }; if (n[i]) delete n[i]; else n[i] = true; return n; });
    if (!cancelled[i] && !reason) setReason('Service Cancelled');
  }
  async function submit() {
    if (!canSubmit) return;
    setSaving(true);
    try {
      await shopRequest(TICKET_BASE(), `/tickets/${encodeURIComponent(ticketId)}/price-revision`, {
        method: 'POST',
        body: JSON.stringify({
          changes: changes.map((r) => ({ index: r.i, identity: identityOf(r.m), oldAmount: r.old, newAmount: r.isCancelled ? null : Number(r.raw), cancel: r.isCancelled })),
          reason,
          notes: notes.trim() || null,
          customerApproved: true,
        }),
      });
      notifySuccess('Price revised.');
      router.push(back);
    } catch (e) {
      notifyError(e, 'Could not revise the price.');
    } finally {
      setSaving(false);
    }
  }

  const device = String(ticket?.deviceDisplayName || ticket?.modelName || 'Device').split(' (')[0];
  const img = resolveMediaUrl(ticket?.deviceImageUrl);

  return (
    <div className="-mx-4 -my-5 min-h-[calc(100vh-4rem)] bg-[#F3F4F6] pb-28 sm:-mx-6 sm:-my-6">
      <div className="flex items-center border-b border-pt-line bg-white px-4 py-2.5">
        <button type="button" onClick={() => router.push(back)} aria-label="Back" className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F3F4F6]"><ArrowLeft className="h-[18px] w-[18px]" /></button>
        <div className="flex-1 text-center">
          <h1 className="text-[17px] font-semibold text-pt-ink">Price Revised</h1>
          <p className="text-[11.5px] text-pt-muted">Modify existing repair charges{ticket ? ` · #${bookingRef(ticket)}` : ''}</p>
        </div>
        <span className="w-9" />
      </div>

      <div className="mx-auto max-w-[720px] px-4 pt-3">
        {error ? <ErrorBanner message={error} onRetry={ticketId ? load : undefined} /> : !ticket ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-pt-muted"><Loader2 className="h-4 w-4 animate-spin" />Loading…</div>
        ) : (
          <>
            {locked ? <div className="mb-3"><ErrorBanner message={`This booking is ${status.toLowerCase()} and its price can no longer be revised.`} /></div> : null}
            <div className={cx(CARD, 'flex items-center gap-3')}>
              <span className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-xl bg-[#F3F4F6]">
                {/* eslint-disable-next-line @next/next/no-img-element -- device image */}
                {img ? <img src={img} alt="" className="h-[88%] w-[88%] object-contain" /> : <Smartphone className="h-6 w-6 text-pt-muted" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-pt-ink">{device}</p>
                <p className="text-[12px] text-pt-muted">Status: {status || '—'} (unchanged)</p>
              </div>
              <div className="text-right"><p className="text-[11px] text-pt-muted">Current estimate</p><p className="text-pt-section font-semibold text-pt-primary">{inr(current)}</p></div>
            </div>

            <H>Existing Services</H>
            <div className="space-y-3">
              {rows.map((r) => (
                <div key={r.i} className={CARD}>
                  <div className="flex items-center justify-between gap-2">
                    <p className={cx('text-[15px] font-semibold', r.isCancelled ? 'text-[#9CA3AF] line-through' : 'text-pt-ink')}>{itemLabel(r.m) || 'Service'}</p>
                    <button type="button" disabled={locked} onClick={() => toggleCancel(r.i)} className={cx('inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[12px] font-bold', r.isCancelled ? 'border-[#D1D5DB] text-[#475467]' : 'border-[#FECACA] text-pt-error')}>
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />{r.isCancelled ? 'Undo' : 'Cancel Service'}
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-3 items-end gap-3 text-[12.5px]">
                    <div><p className="text-pt-muted">Old Price</p><p className="font-semibold text-pt-ink">{inr(r.old)}</p></div>
                    <label className="block"><span className="text-pt-muted">New Price</span>
                      <span className="relative mt-0.5 block"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-pt-muted">₹</span>
                        <input inputMode="numeric" disabled={r.isCancelled || locked} placeholder="New price" value={r.raw} onChange={(e) => setPrices((p) => ({ ...p, [r.i]: e.target.value.replace(/[^\d.]/g, '') }))} className={cx('h-10 w-full rounded-xl border bg-white pl-7 pr-2 text-[13px] outline-none focus:border-pt-primary', r.valid ? 'border-pt-line' : 'border-[#FECACA]')} />
                      </span>
                    </label>
                    <div className="text-right"><p className="text-pt-muted">Difference</p><p className={cx('font-semibold', r.diff > 0 ? 'text-[#B45309]' : r.diff < 0 ? 'text-[#047857]' : 'text-pt-ink')}>{r.diff > 0 ? '+' : r.diff < 0 ? '−' : ''}{inr(Math.abs(r.diff))}</p></div>
                  </div>
                </div>
              ))}
            </div>

            <H>Reason for Revision <span className="text-pt-error">*</span></H>
            <div className={CARD}>
              <div className="flex flex-wrap gap-2">
                {REASONS.map((x) => (
                  <button key={x} type="button" disabled={locked} onClick={() => setReason(x)} className={cx('rounded-full border px-4 py-2 text-[13px] font-bold', reason === x ? 'border-pt-primary bg-pt-tint text-pt-primary' : 'border-pt-line text-pt-ink')}>{x}</button>
                ))}
              </div>
              {reason === 'Other' ? <input className="mt-3 h-11 w-full rounded-xl border border-pt-line px-3 text-sm outline-none focus:border-pt-primary" maxLength={200} placeholder="Note (required)" value={notes} onChange={(e) => setNotes(e.target.value)} /> : null}
            </div>

            <H>Price Summary</H>
            <div className={cx(CARD, 'space-y-1.5 text-[14px]')}>
              <p className="flex justify-between"><span className="text-pt-muted">Previous Total</span><b>{inr(current)}</b></p>
              <p className="flex justify-between"><span className="text-pt-muted">Adjustment</span><b>{adjustment > 0 ? '+' : adjustment < 0 ? '−' : ''}{inr(Math.abs(adjustment))}</b></p>
              <p className="flex justify-between border-t border-pt-line pt-2"><b className="text-[15px]">Proposed Revised Total</b><b className="text-pt-section text-pt-primary">{inr(proposed)}</b></p>
            </div>

            <H>Customer Approval <span className="text-pt-error">*</span></H>
            <button type="button" disabled={locked} onClick={() => setApproved((x) => !x)} className={cx(CARD, 'flex w-full items-start gap-3 text-left', approved && 'border-[#C7E6EA] bg-pt-tint')}>
              {approved ? <CircleCheck className="h-5 w-5 shrink-0 text-pt-primary" /> : <Circle className="h-5 w-5 shrink-0 text-[#D1D5DB]" />}
              <span><span className="block text-[14px] font-bold text-pt-ink">Customer approved at the counter</span><span className="block text-[12.5px] text-pt-muted">Required — confirm the customer approved the revised price.</span></span>
            </button>
          </>
        )}
      </div>

      {ticket ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-pt-line bg-white px-4 py-3 lg:sticky lg:mx-auto lg:mt-4 lg:max-w-[720px] lg:rounded-xl lg:border">
          <div className="mx-auto flex max-w-[720px] gap-3">
            <button type="button" onClick={() => router.push(back)} className="h-12 flex-1 rounded-xl border border-pt-line text-[15px] font-semibold text-pt-ink">Cancel</button>
            <button type="button" onClick={submit} disabled={!canSubmit} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-pt-primary text-[15px] font-semibold text-white disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Submit Revision
            </button>
          </div>
          <p className="mt-1.5 text-center text-[12px] text-pt-muted">{hint || 'Change a price or cancel a service.'}</p>
        </div>
      ) : null}
    </div>
  );
}
