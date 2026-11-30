'use client';

/**
 * /shop-home/buy/requests/view/?id=<listingId> — one customer sell request + my quote
 * (Partner app BuyLeadDetailScreen / BuyLeadQuoteScreen).
 * The request itself comes from the nearby feed (there is no per-request endpoint for
 * shops); the quote state from GET /sell-orders/listing-quotations/{listingId}.
 * POST /sell-orders/listing-quotations creates or revises the one quote this shop
 * has on the request (server locks the rows, so a double submit cannot duplicate).
 * The customer's screening answers / condition / issues become readable only after
 * the customer accepts this shop's quote (purchase detail) — a backend rule.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from '@/components/PortalLink';
import { useSearchParams } from '@/lib/portalNavigation';
import { ArrowLeft, Bookmark, BookmarkCheck, Loader2, MapPin, Package, Phone, ShieldAlert } from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { BTN_OUTLINE, BTN_PRIMARY, rupees, shortDate } from '@/components/shop-dashboard/listings/ListingDialogs';
import { buyApi, buySellErrorMessage } from '@/lib/buySellApi';
import { TONE } from '@/lib/buySellStatus';
import { FULFILMENT, QUOTE_STATE, canQuote, fulfilmentFromNote, noteText, quoteError, quoteState, readLeadCart, toggleLead } from '@/lib/buyLeads';
import { loadBuyFeed } from '@/lib/buyFlow';
import { notifyError, notifySuccess } from '@/lib/toast';

const CARD = 'rounded-3xl border border-[#ECECEC] bg-white p-4 sm:p-5';
const INPUT = 'w-full rounded-xl border border-[#ECECEC] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#035C6C] focus:ring-4 focus:ring-[#035C6C]/10';
const store = () => (typeof window !== 'undefined' ? window.localStorage : null);
const prevKey = (id) => `ggfix.buy.prevQuote.${id}`;

export default function RequestDetailPage() {
  const id = useSearchParams()?.get('id');
  const [lead, setLead] = useState(undefined);
  const [info, setInfo] = useState(null); // GET /listing-quotations/{id}
  const [error, setError] = useState('');
  const [form, setForm] = useState({ amount: '', fulfilment: 'PICKUP', note: '' });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [prev, setPrev] = useState(null);

  const load = useCallback(async () => {
    if (!id) return setError('No request selected.');
    setError('');
    try {
      const [feed, q] = await Promise.all([
        loadBuyFeed().catch(() => ({ items: [] })),
        buyApi.quotationForListing(id).catch((e) => { if (e?.status === 404) return null; throw e; }),
      ]);
      const live = (feed.items || []).find((x) => String(x.id) === String(id) && x.source === 'listing');
      const snap = readLeadCart(store()).find((x) => String(x.id) === String(id));
      setLead(live || snap || null);
      setInfo(q);
      const quote = q?.quotation;
      if (quote) setForm({ amount: String(quote.quotationPrice ?? ''), fulfilment: fulfilmentFromNote(quote.note), note: noteText(quote.note) });
      try { setPrev(window.localStorage.getItem(prevKey(id))); } catch { /* ignore */ }
    } catch (err) {
      setLead((l) => (l === undefined ? null : l));
      setError(buySellErrorMessage(err, 'Could not load this request.'));
    }
  }, [id]);
  useEffect(() => {
    load();
    setSaved(readLeadCart(store()).some((x) => String(x.id) === String(id)));
  }, [load, id]);

  const quote = info?.quotation || null;
  const state = quoteState(quote, info?.orderStatus);
  const meta = QUOTE_STATE[state];
  const err = quoteError(form.amount);
  const unchanged = quote && Number(form.amount) === Number(quote.quotationPrice) && form.fulfilment === fulfilmentFromNote(quote.note) && form.note.trim() === noteText(quote.note);

  async function submit() {
    if (busy || err || unchanged) return;
    setBusy(true);
    try {
      const res = await buyApi.submitQuotation({ listingId: id, quotationPrice: Number(String(form.amount).replace(/[,\s₹]/g, '')), note: form.note.trim() || null, fulfilment: form.fulfilment });
      if (quote?.quotationPrice != null && Number(quote.quotationPrice) !== Number(form.amount)) {
        try { window.localStorage.setItem(prevKey(id), String(quote.quotationPrice)); } catch { /* ignore */ }
      }
      notifySuccess(res?.revised ? 'Quote updated · the customer is notified' : 'Quote sent · the customer is notified');
      setTouched(false);
      await load();
    } catch (e) {
      notifyError(buySellErrorMessage(e, 'Could not send the quote.'));
      if (e?.status === 409) load();
    } finally {
      setBusy(false);
    }
  }

  if (lead === undefined && !error) return <div className="h-64 animate-pulse rounded-3xl bg-[#F8F8F8]" />;
  const back = <Link href="/shop-home/buy/requests" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#035C6C]"><ArrowLeft className="h-4 w-4" />Customer Requests</Link>;
  if (!lead && !info) return <div className="space-y-3">{back}<ErrorBanner message={error || 'This request is no longer available (it may have been closed or is outside your 20 km area).'} onRetry={id ? load : undefined} /></div>;

  const photos = lead ? [lead.productImage, ...(lead.images || []), ...(lead.extraImageUrls || [])].filter(Boolean) : [];

  return (
    <div className="space-y-4">
      {back}
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <section className={CARD}>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-[#475467]">Customer sell request{info?.sellNumber ? ` · ${info.sellNumber}` : ''}</p>
              <h1 className="text-[22px] font-extrabold text-[#111111]">{lead?.productName || 'Device'}</h1>
            </div>
            {lead ? (
              <button type="button" aria-pressed={saved} onClick={() => { toggleLead(store(), lead); setSaved((v) => !v); }} className={BTN_OUTLINE}>
                {saved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}{saved ? 'Saved' : 'Save'}
              </button>
            ) : null}
          </div>
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {photos.length ? photos.map((src) => (
              // eslint-disable-next-line @next/next/no-img-element -- customer photo
              <img key={src} src={src} alt="" className="h-40 w-40 shrink-0 rounded-2xl border border-[#ECECEC] bg-[#F8F8F8] object-contain" />
            )) : <span className="flex h-40 w-40 items-center justify-center rounded-2xl bg-[#F3F3F3]"><Package className="h-10 w-10 text-[#035C6C]/50" /></span>}
          </div>
          <dl className="mt-3 divide-y divide-[#ECECEC] text-[14px]">
            {[
              ['Condition', lead?.condition],
              ['Description', lead?.description],
              ['Customer expects', lead?.expectedPrice ? rupees(lead.expectedPrice) : 'Waiting for quotes'],
              ['Location', [lead?.city, lead?.state, lead?.pincode].filter(Boolean).join(', ')],
              ['Distance', lead?.distanceKm != null ? `${Number(lead.distanceKm).toFixed(1)} km` : null],
              ['Customer', lead?.sellerName],
              ['Posted', lead?.createdAt ? shortDate(lead.createdAt) : null],
            ].filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-[#666666]">{k}</dt><dd className="text-right font-semibold text-[#111111]">{v}</dd></div>
            ))}
          </dl>
          <p className="mt-3 flex gap-2 rounded-2xl bg-[#F8F8F8] p-3 text-[12.5px] text-[#475467]">
            <ShieldAlert className="h-4 w-4 shrink-0 text-[#035C6C]" />
            The customer’s phone, address and full device check (screening answers, condition and issues) are shared after they accept your quote.
          </p>
        </section>

        <section className={cx(CARD, 'space-y-3')}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-extrabold text-[#111111]">Your Quotation</h2>
            <span className={cx('rounded-full px-2.5 py-0.5 text-xs font-semibold', TONE[meta.tone])}>{meta.label}</span>
          </div>
          {quote ? (
            <p className="text-[14px] text-[#111111]">
              Current quote <b>{rupees(quote.quotationPrice)}</b>
              {prev && Number(prev) !== Number(quote.quotationPrice) ? <span className="text-[#666666]"> (was {rupees(prev)})</span> : null}
              <span className="block text-[12.5px] text-[#666666]">{FULFILMENT[fulfilmentFromNote(quote.note)].short} · updated {shortDate(quote.updatedAt || quote.createdAt)}</span>
            </p>
          ) : null}

          {state === 'ACCEPTED' ? (
            <div className="space-y-2 rounded-2xl bg-[#E3F6EA] p-3.5 text-[14px] text-[#15803D]">
              <p className="font-bold">The customer accepted your quote.</p>
              {info?.customer?.name ? <p className="text-[#111111]">{info.customer.name}{info.customer.phone ? <> · <a href={`tel:${info.customer.phone}`} className="inline-flex items-center gap-1 text-[#035C6C]"><Phone className="h-3.5 w-3.5" />{info.customer.phone}</a></> : null}</p> : null}
              {info?.purchaseOrderId ? <Link href={`/shop-home/buy/orders/view?id=${encodeURIComponent(info.purchaseOrderId)}`} className={BTN_PRIMARY}>Open Purchase Order</Link> : null}
            </div>
          ) : canQuote(state) ? (
            <>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#475467]">Your buying price (₹)</span>
                <input className={INPUT} inputMode="decimal" maxLength={11} value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} onBlur={() => setTouched(true)} />
                {touched && err ? <span role="alert" className="mt-1 block text-xs font-semibold text-[#B91C1C]">{err}</span> : null}
              </label>
              <div role="radiogroup" aria-label="Collection" className="grid gap-2 sm:grid-cols-2">
                {Object.entries(FULFILMENT).map(([k, f]) => (
                  <button key={k} type="button" role="radio" aria-checked={form.fulfilment === k} onClick={() => setForm((x) => ({ ...x, fulfilment: k }))} className={cx('flex items-center gap-2 rounded-2xl border-[1.5px] p-3 text-left text-[13.5px] font-semibold', form.fulfilment === k ? 'border-[#035C6C] bg-[#E5F3F5]' : 'border-[#ECECEC]')}>
                    <MapPin className="h-4 w-4 text-[#035C6C]" />{f.label}
                  </button>
                ))}
              </div>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#475467]">Note to customer (optional)</span>
                <textarea rows={2} maxLength={500} className={INPUT} value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
              </label>
              <button type="button" className={BTN_PRIMARY} disabled={busy || Boolean(err) || unchanged} onClick={submit}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{quote ? 'Update Quote' : 'Send Quote'}
              </button>
              {unchanged ? <p className="text-[12px] text-[#666666]">Change the price, collection or note to update your quote.</p> : null}
            </>
          ) : (
            <p className="rounded-2xl bg-[#F8F8F8] p-3 text-[13.5px] text-[#475467]">
              {state === 'LOST' ? 'The customer chose another shop’s quote. This request is closed for quoting.' : 'This request was cancelled by the customer.'}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
