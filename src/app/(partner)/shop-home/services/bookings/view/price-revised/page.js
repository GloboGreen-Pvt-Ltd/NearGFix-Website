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
import { Button, Card, IconButton, SectionHeader } from '@/components/shop-dashboard/pt';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { TICKET_BASE } from '@/lib/api';
import { shopRequest } from '@/lib/shopApi';
import { fetchTicket } from '@/lib/shopDashboard';
import { priceItemsFromTicket } from '@/lib/invoice';
import { bookingRef } from '@/lib/orderStages';
import { enrichWithCatalog, getDeviceImage, resolveMediaUrl } from '@/lib/deviceImage';

/** Device photo: the ticket's own image, else the catalogue model image, else the category art. */
function useDeviceImage(ticket) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!ticket) return undefined;
    let live = true;
    setSrc(resolveMediaUrl(ticket.deviceImageUrl) || '');
    enrichWithCatalog([ticket])
      .then(([t]) => { if (live) setSrc(resolveMediaUrl(t?.deviceImageUrl) || getDeviceImage(t || ticket) || ''); })
      .catch(() => { if (live) setSrc(getDeviceImage(ticket) || ''); });
    return () => { live = false; };
  }, [ticket]);
  return src;
}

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

export default function PriceRevisedPage() {
  const q = useSearchParams();
  const router = useRouter();
  const id = q.get('id');
  const ticketId = q.get('ticket');
  const back = `/shop-home/services/bookings/view/details/?id=${encodeURIComponent(id || '')}`;
  const [ticket, setTicket] = useState(null);
  const deviceImg = useDeviceImage(ticket);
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
  const img = deviceImg;

  return (
    <div className="min-h-full bg-pt-page">
      <div className="mx-auto w-full max-w-[1120px] px-4 pb-6 pt-5 lg:px-8">
        <div className="mb-4 flex items-start gap-3">
          <IconButton icon={ArrowLeft} label="Back" onClick={() => router.push(back)} />
          <div className="min-w-0">
            <h1 className="text-pt-title text-pt-ink">Price Revised</h1>
            <p className="text-pt-body text-pt-muted">Modify existing repair charges{ticket ? ` · #${bookingRef(ticket)}` : ''}</p>
          </div>
        </div>

        {error ? <ErrorBanner message={error} onRetry={ticketId ? load : undefined} /> : !ticket ? (
          <div className="flex items-center justify-center gap-2 py-16 text-pt-body text-pt-muted"><Loader2 className="h-4 w-4 animate-spin" />Loading…</div>
        ) : (
          <>
            {locked ? <div className="mb-3"><ErrorBanner message={`This booking is ${status.toLowerCase()} and its price can no longer be revised.`} /></div> : null}
            <Card className="mb-4 flex flex-wrap items-center gap-3 !p-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-pt-page">
                {/* eslint-disable-next-line @next/next/no-img-element -- device image */}
                {img ? <img src={img} alt="" className="h-[88%] w-[88%] object-contain" /> : <Smartphone className="h-5 w-5 text-pt-muted" aria-hidden="true" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-pt-card text-pt-ink">{device}</p>
                <p className="text-pt-meta text-pt-muted">Status: {status || '—'} (unchanged)</p>
              </div>
              <div className="rounded-lg border border-pt-line bg-pt-page px-4 py-2 text-right">
                <p className="text-pt-meta text-pt-muted">Current Estimate</p>
                <p className="text-pt-sub text-pt-primary">{inr(current)}</p>
              </div>
            </Card>

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <div className="min-w-0 space-y-4">
                <Card>
                  <SectionHeader title="Existing Services" hint={rows.length ? `${rows.length}` : undefined} />
                  {rows.length ? (
                    <div className="overflow-hidden rounded-lg border border-pt-line">
                      <div className="hidden grid-cols-[minmax(0,1fr)_96px_132px_96px_128px] items-center gap-3 bg-pt-page px-3 py-2 text-pt-meta font-medium text-pt-muted md:grid">
                        <span>Service</span><span className="text-right">Old Price</span><span>New Price</span><span className="text-right">Difference</span><span />
                      </div>
                      {rows.map((r) => (
                        <div key={r.i} className="grid grid-cols-3 items-center gap-x-3 gap-y-2 border-t border-pt-line px-3 py-2.5 first:border-t-0 md:grid-cols-[minmax(0,1fr)_96px_132px_96px_128px] md:first:border-t">
                          <p className={cx('col-span-2 min-w-0 truncate text-pt-body font-medium md:col-span-1', r.isCancelled ? 'text-[#94A3B8] line-through' : 'text-pt-ink')}>{itemLabel(r.m) || 'Service'}</p>
                          <div className="order-last text-right md:order-none">
                            <p className="text-pt-meta text-pt-muted md:hidden">Old</p>
                            <p className="text-pt-body text-pt-ink">{inr(r.old)}</p>
                          </div>
                          <label className="order-last block md:order-none">
                            <span className="text-pt-meta text-pt-muted md:sr-only">New Price</span>
                            <span className="relative block"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-pt-body text-pt-muted">₹</span>
                              <input inputMode="numeric" disabled={r.isCancelled || locked} placeholder="New price" aria-label={`New price for ${itemLabel(r.m) || 'service'}`} value={r.raw} onChange={(e) => setPrices((p) => ({ ...p, [r.i]: e.target.value.replace(/[^\d.]/g, '') }))} className={cx('h-10 w-full rounded-lg border bg-white pl-7 pr-2 text-pt-body outline-none focus:border-pt-primary focus:ring-2 focus:ring-pt-primary/15 disabled:bg-pt-page', r.valid ? 'border-pt-line' : 'border-pt-error')} />
                            </span>
                          </label>
                          <div className="order-last text-right md:order-none">
                            <p className="text-pt-meta text-pt-muted md:hidden">Difference</p>
                            <p className={cx('text-pt-body font-medium', r.diff > 0 ? 'text-pt-warning' : r.diff < 0 ? 'text-pt-success' : 'text-pt-ink')}>{r.diff > 0 ? '+' : r.diff < 0 ? '−' : ''}{inr(Math.abs(r.diff))}</p>
                          </div>
                          <div className="row-start-1 text-right md:row-auto">
                            <button type="button" disabled={locked} onClick={() => toggleCancel(r.i)} className={cx('inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 text-pt-meta font-medium transition disabled:opacity-50', r.isCancelled ? 'border-pt-line text-pt-muted hover:bg-pt-page' : 'border-[#F5C2C2] text-pt-error hover:bg-pt-error-bg')}>
                              <XCircle className="h-4 w-4" aria-hidden="true" />{r.isCancelled ? 'Undo' : 'Cancel Service'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : <p className="rounded-lg border border-dashed border-pt-line px-3 py-3 text-center text-pt-meta text-pt-muted">No services on this booking.</p>}
                </Card>

                <Card>
                  <SectionHeader title={<>Reason for Revision <span className="text-pt-error">*</span></>} />
                  <div className="flex flex-wrap gap-2">
                    {REASONS.map((x) => (
                      <button key={x} type="button" disabled={locked} aria-pressed={reason === x} onClick={() => setReason(x)} className={cx('h-9 rounded-lg border px-3 text-pt-label transition', reason === x ? 'border-pt-primary bg-pt-tint font-semibold text-pt-primary' : 'border-pt-line bg-white text-pt-ink hover:border-pt-primary/50')}>{x}</button>
                    ))}
                  </div>
                  {reason === 'Other' ? <input className="mt-3 h-11 w-full rounded-lg border border-pt-line px-3 text-pt-body outline-none focus:border-pt-primary focus:ring-2 focus:ring-pt-primary/15" maxLength={200} placeholder="Note (required)" value={notes} onChange={(e) => setNotes(e.target.value)} /> : null}
                </Card>
              </div>

              <div className="min-w-0 space-y-4">
                <Card>
                  <SectionHeader title="Price Summary" />
                  <div className="space-y-2 text-pt-body">
                    <p className="flex justify-between"><span className="text-pt-muted">Previous Total</span><span className="font-medium text-pt-ink">{inr(current)}</span></p>
                    <p className="flex justify-between"><span className="text-pt-muted">Adjustment</span><span className={cx('font-medium', adjustment > 0 ? 'text-pt-warning' : adjustment < 0 ? 'text-pt-success' : 'text-pt-ink')}>{adjustment > 0 ? '+' : adjustment < 0 ? '−' : ''}{inr(Math.abs(adjustment))}</span></p>
                  </div>
                  <p className="mt-3 flex items-center justify-between rounded-lg bg-pt-tint px-3 py-2.5"><span className="text-pt-body font-semibold text-pt-ink">Proposed Revised Total</span><span className="text-pt-sub text-pt-primary">{inr(proposed)}</span></p>
                </Card>

                <Card>
                  <SectionHeader title={<>Customer Approval <span className="text-pt-error">*</span></>} />
                  <button type="button" disabled={locked} aria-pressed={approved} onClick={() => setApproved((x) => !x)} className={cx('flex w-full items-start gap-2.5 rounded-lg border p-3 text-left transition', approved ? 'border-pt-primary bg-pt-tint' : 'border-pt-line hover:border-pt-primary/50')}>
                    {approved ? <CircleCheck className="h-5 w-5 shrink-0 text-pt-primary" aria-hidden="true" /> : <Circle className="h-5 w-5 shrink-0 text-[#CBD5E1]" aria-hidden="true" />}
                    <span><span className="block text-pt-body font-medium text-pt-ink">Customer approved at the counter</span><span className="block text-pt-meta text-pt-muted">Required — confirm the customer approved the revised price.</span></span>
                  </button>
                </Card>
              </div>
            </div>

            <div className="sticky bottom-0 z-30 -mx-4 mt-4 border-t border-pt-line bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(15,23,42,0.04)] lg:mx-0 lg:rounded-xl lg:border">
              <div className="flex flex-wrap items-center justify-end gap-2">
                <span className="mr-auto w-full text-pt-meta text-pt-muted sm:w-auto">{hint || 'Change a price or cancel a service.'}</span>
                <Button variant="outline" onClick={() => router.push(back)} className="flex-1 sm:flex-none">Cancel</Button>
                <Button onClick={submit} loading={saving} disabled={!canSubmit} className="flex-1 sm:flex-none">Submit Revision</Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
