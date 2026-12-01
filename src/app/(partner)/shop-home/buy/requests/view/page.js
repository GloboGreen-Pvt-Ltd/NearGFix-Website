'use client';

/**
 * /shop-home/buy/requests/view/?id=<listingId> — one customer sell request, as the Partner App:
 *   • no quote yet  → "Product Details" (BuyLeadDetailScreen): photos (auto-scroll), name,
 *                      Expected Price, condition badge, Device Details, Device Condition Summary,
 *                      Seller Details, Add to Cart + Send Quotation
 *   • quoting       → "Product Quotation · Send or revise your quote" form (BuyLeadQuoteScreen)
 *   • quote exists  → "Product Quotation · Lead #…" tracking: status card + Respond-within
 *                      countdown (24 h from the quote's own updatedAt/createdAt, as the app),
 *                      Your Quote / Expected Price, Lead Details + Fulfilment Method,
 *                      Quotation Timeline, Revise Quote / Call; read-only when closed.
 * Data: the nearby feed (no per-request endpoint for shops) + GET /sell-orders/listing-quotations/{id};
 * POST /sell-orders/listing-quotations creates or revises the one quote (server row lock → no duplicates).
 * Accepted quotes go to the purchase order.
 */

import { useCallback, useEffect, useState, useRef } from 'react';
import Link from '@/components/PortalLink';
import { useRouter, useSearchParams } from '@/lib/portalNavigation';
import { ArrowLeft, Navigation, Barcode, Check, Cpu, Database, Hash, Layers, MessageSquareText, Palette, ShieldCheck, Smartphone, Wrench, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleCheck, ClipboardList, Clock, FileText, Tag, Loader2, MapPin, Package, Pencil, Phone, Send, ShoppingCart, Store, Truck, X, XCircle } from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { buyApi, buySellErrorMessage } from '@/lib/buySellApi';
// Saved method: the quote's own field when the API sends it, else the note prefix.
const quoteFulfilment = (q) => (['PICKUP', 'SHOP_VISIT'].includes(String(q?.fulfilment || '').toUpperCase()) ? String(q.fulfilment).toUpperCase() : fulfilmentFromNote(q?.note));
import { FULFILMENT, canQuote, fulfilmentFromNote, noteText, quoteError, quoteState, readLeadCart, toggleLead } from '@/lib/buyLeads';
import { loadBuyFeed, rememberBuyItem, useBuyItem } from '@/lib/buyFlow';
import { notifyError, notifySuccess } from '@/lib/toast';

const TEAL = '#035C6C';
const RESPONSE_MS = 24 * 3600 * 1000; // app BuyLeadQuoteScreen.RESPONSE_MS
const REVISED_MS = 60 * 1000;
const CARD = 'rounded-[18px] border border-[#E6EAEE] bg-white p-4 sm:p-5';
const store = () => (typeof window !== 'undefined' ? window.localStorage : null);
const prevKey = (id) => `ggfix.buy.prevQuote.${id}`;
const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const dateTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  const t = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return today ? `Today, ${t}` : `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${t}`;
};
const posted = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-') : null);

const HERO = {
  WAITING: { Icon: Clock, title: 'Quote Sent', sub: 'Awaiting customer response', tint: '#E6F4F1' },
  ACCEPTED: { Icon: CircleCheck, title: 'Quote Accepted', sub: 'The customer accepted your quote', tint: '#E6F7F0' },
  LOST: { Icon: XCircle, title: 'Quote Not Selected', sub: 'The customer chose another shop', tint: '#F1F2F4' },
  CANCELLED: { Icon: XCircle, title: 'Request Closed', sub: 'The customer cancelled this sell request', tint: '#F1F2F4' },
};
const FUL = {
  SHOP_VISIT: { label: 'Customer will visit my shop', Icon: Store },
  PICKUP: { label: 'Pickup from Customer', Icon: Truck },
};

function Header({ title, sub, onBack }) {
  return (
    <div className="-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-[#E6EAEE] bg-white px-4 py-3 sm:-mx-6 sm:-mt-6 sm:px-6">
      <button type="button" onClick={onBack} aria-label="Back" className="rounded-full p-1.5 hover:bg-[#F3F4F6]"><ArrowLeft className="h-5 w-5" /></button>
      <div className="min-w-0 flex-1 text-center">
        <h1 className="text-[20px] font-extrabold text-[#111111] sm:text-[22px]">{title}</h1>
        {sub ? <p className="truncate text-[13px] text-[#6B7280]">{sub}</p> : null}
      </div>
      <span className="w-8" />
    </div>
  );
}

function Step({ title, sub, mode, last }) {
  const ring = mode === 'todo' ? '#D0D5DD' : mode === 'failed' ? '#D92D20' : TEAL;
  return (
    <div className="flex">
      <div className="flex w-6 flex-col items-center">
        <span className="flex h-6 w-6 items-center justify-center rounded-full border-2" style={{ borderColor: ring, background: mode === 'done' ? TEAL : mode === 'failed' ? '#D92D20' : '#fff' }}>
          {mode === 'done' ? <Check className="h-3.5 w-3.5 text-white" strokeWidth={3} /> : mode === 'failed' ? <X className="h-3.5 w-3.5 text-white" strokeWidth={3} /> : mode === 'active' ? <span className="h-2.5 w-2.5 rounded-full" style={{ background: TEAL }} /> : null}
        </span>
        {!last ? <span className="min-h-[18px] w-0.5 flex-1" style={{ background: mode === 'done' ? TEAL : '#E6EAEE' }} /> : null}
      </div>
      <div className={cx('mb-3 ml-3 flex-1', mode === 'active' && 'rounded-xl bg-[#E5F3F5] px-3 py-2')}>
        <p className={cx('text-[14.5px] font-extrabold', mode === 'todo' ? 'text-[#6B7280]' : 'text-[#111111]')}>{title}</p>
        {sub ? <p className={cx('text-[13px]', mode === 'failed' ? 'text-[#D92D20]' : 'text-[#6B7280]')}>{sub}</p> : null}
      </div>
    </div>
  );
}

export default function RequestDetailPage() {
  const params = useSearchParams();
  const id = params?.get('id');
  const router = useRouter();
  const passed = useBuyItem();
  const editingRef = useRef(false);
  const [lead, setLead] = useState(undefined);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  useEffect(() => { editingRef.current = editing; }, [editing]);
  // App: a card always opens Product Details; the quotation screen opens from there (or ?view=quote).
  const [showQuote, setShowQuote] = useState(() => params?.get('view') === 'quote');
  const [form, setForm] = useState({ amount: '', fulfilment: 'SHOP_VISIT' });
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [prev, setPrev] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [slide, setSlide] = useState(0);
  const [summaryOpen, setSummaryOpen] = useState(true);
  const [zoom, setZoom] = useState(false);
  const [purchase, setPurchase] = useState(null); // shop purchase once the quote is accepted // app: everything the customer submitted, shown up front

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
      const fromPage = passed && String(passed.id) === String(id) ? passed : null;
      setLead(live ? { ...fromPage, ...live, image: fromPage?.image || live.productImage, extraImageUrls: fromPage?.extraImageUrls || live.extraImageUrls } : fromPage || snap || null);
      setInfo(q);
      if (q?.purchaseOrderId) buyApi.getPurchase(q.purchaseOrderId).then(setPurchase).catch(() => setPurchase(null));
      const quote = q?.quotation;
      // Keep what the shop is typing: a reload only seeds the form when it is not being edited.
      if (quote && !editingRef.current) setForm({ amount: String(quote.quotationPrice ?? ''), fulfilment: quoteFulfilment(quote) });
      try { setPrev(window.localStorage.getItem(prevKey(id))); } catch { /* ignore */ }
    } catch (err) {
      setLead((l) => (l === undefined ? null : l));
      setError(buySellErrorMessage(err, 'Could not load this request.'));
    }
  }, [id, passed]);
  useEffect(() => { load(); setSaved(readLeadCart(store()).some((x) => String(x.id) === String(id))); }, [load, id]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);

  // App leadImages: every photo the lead carries, cover first (no catalogue photo), plus the customer's
  // device photos (front / back / side / camera / other) from GET /listing-quotations/{id}.photos.
  const photos = lead ? [...new Set([lead.productImage, ...[lead.imageUrls, lead.photos, info?.photos, info?.device?.images].flatMap((x) => (Array.isArray(x) ? x : []))].map((u) => (typeof u === 'string' ? u : u?.url)).filter((u) => typeof u === 'string' && u))] : [];
  useEffect(() => {
    if (photos.length < 2) return undefined;
    const t = setTimeout(() => setSlide((i) => (i + 1) % photos.length), 3000);
    return () => clearTimeout(t);
  }, [slide, photos.length]);

  const quote = info?.quotation || null;
  const state = quoteState(quote, info?.orderStatus);
  const amountErr = quoteError(form.amount);
  const unchanged = quote && Number(form.amount) === Number(quote.quotationPrice) && form.fulfilment === quoteFulfilment(quote);

  async function submit() {
    if (busy || amountErr || unchanged) return;
    setBusy(true);
    try {
      const res = await buyApi.submitQuotation({ listingId: id, quotationPrice: Number(String(form.amount).replace(/[,\s₹]/g, '')), note: quote ? noteText(quote.note) || null : null, fulfilment: form.fulfilment });
      if (quote?.quotationPrice != null && Number(quote.quotationPrice) !== Number(form.amount)) {
        try { window.localStorage.setItem(prevKey(id), String(quote.quotationPrice)); } catch { /* ignore */ }
      }
      notifySuccess(res?.revised ? 'Quote updated · the customer is notified' : 'Quote sent · the customer is notified');
      setEditing(false);
      setShowQuote(true);
      await load();
    } catch (e) {
      notifyError(buySellErrorMessage(e, 'Could not send the quote.'));
      if (e?.status === 409) load();
    } finally {
      setBusy(false);
    }
  }

  const back = () => (editing ? setEditing(false) : showQuote && quote && !params?.get('view') ? setShowQuote(false) : router.back());
  if (lead === undefined && !error) return <div className="h-64 animate-pulse rounded-3xl bg-[#F8F8F8]" />;
  if (!lead && !info) {
    return (
      <div className="space-y-3">
        <Header title="Product Details" sub="Lead information" onBack={() => router.back()} />
        <ErrorBanner message={error || 'This request is no longer available (it may have been closed or is outside your 20 km area).'} onRetry={id ? load : undefined} />
      </div>
    );
  }

  const name = lead?.productName || 'Device';
  const expectedOpen = !(Number(lead?.expectedPrice) > 0);
  const place = [lead?.city, lead?.state].filter(Boolean).join(', ') || lead?.address || null;
  const specParts = String(lead?.description || '').split('·').map((s) => s.trim()).filter(Boolean);
  // App ConditionSummaryCard: rows from the quotation's device block (GET /listing-quotations/{id}.device).
  const dv = info?.device || {};
  // Some values arrive as a JSON list string (e.g. model numbers): show them as plain text.
  const plainList = (v) => {
    if (typeof v !== 'string' || !v.trim().startsWith('[')) return Array.isArray(v) ? v.join(', ') : v;
    try { return JSON.parse(v).filter(Boolean).join(', '); } catch { return v; }
  };
  const human = (v) => String(v || '').toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const issues = (dv.issues || []).map((i) => human(i));
  const accessories = (dv.accessories || []).map((a) => (typeof a === 'string' ? a : a?.label || human(a?.accessoryCode || a?.accessory_code))).filter(Boolean);
  const summaryRows = [
    [Smartphone, 'Brand', dv.brandName],
    [Smartphone, 'Model', dv.modelName || lead?.productName],
    [Hash, 'Model Number', plainList(dv.modelNumber)],
    [CircleCheck, 'Device Status', dv.workingCondition ? human(dv.workingCondition) : null],
    [Cpu, 'RAM', dv.ramLabel],
    [Database, 'Storage', dv.storageLabel],
    [Palette, 'Colour', dv.color],
    [Barcode, 'IMEI', dv.imei],
    [ShieldCheck, 'Warranty', dv.warrantyCode ? human(dv.warrantyCode) : null],
    [Package, 'Accessories', accessories.join(', ') || null],
    ...(dv.conditions || []).map((c) => [Layers, c.group || c.groupName, c.option || c.optionLabel]),
    [Wrench, 'Functional Issues', info?.device ? (issues.length ? issues.join(', ') : 'None reported') : null],
    [MessageSquareText, 'Remarks', dv.remarks],
  ].filter(([, , v]) => v);
  const screening = dv.screening || [];
  const summaryCount = summaryRows.length + screening.length;
  const condBadge = lead?.condition ? <span className="rounded-lg bg-[#E6F7F0] px-3 py-1 text-[14px] font-extrabold text-[#05603A]">{lead.condition}</span> : null;
  const thumb = photos[0];
  const leadRef = String(info?.sellNumber || '').replace(/^#/, '') || (id ? `CSPQ${String(id).replace(/-/g, '').slice(0, 9).toUpperCase()}` : '');
  const ful = FUL[form.fulfilment] || FUL.SHOP_VISIT;
  const priceLine = (
    <div className="flex items-center gap-2">
      <p className="flex-1 text-[15px] text-[#111111]">Expected Price: <b className={expectedOpen ? 'text-[#B54708]' : 'text-[#035C6C]'}>{expectedOpen ? 'Open for quotation' : money(lead.expectedPrice)}</b></p>
      {condBadge}
    </div>
  );

  /* ---------------- Quote form ("Send or revise your quote") ---------------- */
  if (editing || (!quote && editing)) {
    return (
      <div className="mx-auto max-w-5xl">
        <Header title="Product Quotation" sub="Send or revise your quote" onBack={back} />
        <div className="space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm sm:p-6">
          <div className="relative flex items-center gap-4 overflow-hidden rounded-xl bg-gradient-to-r from-[#E5F3F5] to-[#F5FAFB] p-3">
            <span className="flex h-[88px] w-[88px] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F3F4F6]">
              {/* eslint-disable-next-line @next/next/no-img-element -- customer photo */}
              {thumb ? <img src={thumb} alt="" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} className="h-full w-full object-cover" /> : <Package className="h-8 w-8 text-[#035C6C]/50" />}
            </span>
            <p className="flex-1 text-[15px] text-[#111111]">Quote a fixed buying price and how you will collect the device.</p>
            <FileText className="hidden h-14 w-14 shrink-0 text-[#035C6C]/15 sm:block" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-[24px] font-extrabold text-[#111111]">{name}</h2>
            {priceLine}
          </div>
          <label className="flex flex-col gap-3 rounded-xl border border-[#E5E7EB] bg-[#F5FAFB] p-4 sm:flex-row sm:items-center">
            <span className="flex items-center gap-2 text-[16px] font-extrabold text-[#111111] sm:w-56"><Tag className="h-5 w-5 text-[#035C6C]" />Your Quote <span className="text-[#D92D20]">*</span></span>
            <span className="relative block flex-1">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[16px] font-bold text-[#111111]">₹</span>
              <input inputMode="numeric" autoFocus placeholder="Enter your buying price" maxLength={9} value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value.replace(/D/g, '') }))} className="h-12 w-full rounded-xl border-[1.5px] border-[#035C6C] bg-white pl-9 pr-3 text-[16px] font-semibold outline-none focus:ring-4 focus:ring-[#035C6C]/10" />
              {form.amount && amountErr ? <span role="alert" className="mt-1 block text-[12px] font-semibold text-[#B91C1C]">{amountErr}</span> : null}
            </span>
          </label>
          <div className="rounded-xl border border-[#E5E7EB] p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#E5F3F5]"><Store className="h-5 w-5 text-[#035C6C]" /></span>
              <span><span className="block text-[17px] font-extrabold text-[#111111]">Order Fulfillment</span><span className="block text-[13.5px] text-[#475467]">Select how you will receive the device from the customer.</span></span>
            </div>
            <div className="mt-3 flex items-center gap-3 rounded-xl bg-[#F5FAFB] p-3">
              <ful.Icon className="h-6 w-6 text-[#035C6C]" />
              <p className="flex-1 text-[15.5px] font-extrabold text-[#111111]">{ful.label}</p>
              <button type="button" onClick={() => setPicking(true)} className="inline-flex items-center gap-1.5 rounded-xl border-[1.5px] border-[#035C6C] bg-white px-3 py-1.5 text-[14px] font-extrabold text-[#035C6C]"><Pencil className="h-4 w-4" />Change</button>
            </div>
          </div>
          <button type="button" onClick={submit} disabled={busy || Boolean(amountErr) || unchanged} className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0A7A8C] to-[#035C6C] text-[17px] font-extrabold text-white disabled:opacity-50">
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}{quote ? 'Update Quotation' : 'Submit Quotation'}
          </button>
          {unchanged ? <p className="text-center text-[12.5px] text-[#6B7280]">Change the price or fulfilment to update your quote.</p> : null}
        </div>
        {picking ? (
          <div role="dialog" aria-modal="true" aria-label="Order Fulfillment" className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={() => setPicking(false)}>
            <div className="w-full max-w-md rounded-t-3xl bg-white p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
              <p className="mb-3 text-[17px] font-extrabold text-[#111111]">Order Fulfillment</p>
              {Object.entries(FUL).map(([k, f]) => (
                <button key={k} type="button" role="radio" aria-checked={form.fulfilment === k} onClick={() => { setForm((x) => ({ ...x, fulfilment: k })); setPicking(false); }} className={cx('mb-2 flex w-full items-center gap-3 rounded-xl border-[1.5px] p-3 text-left', form.fulfilment === k ? 'border-[#035C6C] bg-[#E5F3F5]' : 'border-[#E6EAEE]')}>
                  <f.Icon className="h-5 w-5 text-[#035C6C]" /><span className="flex-1 text-[14.5px] font-bold">{f.label}</span>{form.fulfilment === k ? <Check className="h-5 w-5 text-[#035C6C]" /> : null}
                </button>
              ))}
              <p className="mt-1 text-[12px] text-[#6B7280]">{FULFILMENT[form.fulfilment]?.label}</p>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  /* ---------------- Quotation tracking / closed ---------------- */
  if (quote && showQuote) {
    const hero = HERO[state] || HERO.WAITING;
    const waiting = state === 'WAITING';
    const revised = quote.updatedAt && quote.createdAt && new Date(quote.updatedAt) - new Date(quote.createdAt) > REVISED_MS;
    const previous = revised && prev && Number(prev) > 0 && Number(prev) !== Number(quote.quotationPrice) ? Number(prev) : null;
    const leftMs = new Date(quote.updatedAt || quote.createdAt).getTime() + RESPONSE_MS - now;
    const left = waiting && Number.isFinite(leftMs) && leftMs > 0 ? `${Math.floor(leftMs / 3600000)}h ${Math.floor((leftMs % 3600000) / 60000)}m` : null;
    const qFul = FUL[fulfilmentFromNote(quote.note)];
    const steps = [
      { title: 'Quote Submitted', sub: [previous ? money(previous) : !revised ? money(quote.quotationPrice) : null, dateTime(quote.createdAt)].filter(Boolean).join(' · '), mode: 'done' },
      revised ? { title: 'Quote Revised', sub: `${money(quote.quotationPrice)} · ${dateTime(quote.updatedAt)}`, mode: 'done' } : null,
      waiting ? { title: 'Awaiting Customer Response', sub: 'Waiting for acceptance or negotiation...', mode: 'active' } : { title: 'Customer Responded', mode: 'done' },
      state === 'ACCEPTED' ? { title: 'Final Decision', sub: `Accepted at ${money(quote.quotationPrice)}`, mode: 'done' }
        : state === 'LOST' ? { title: 'Final Decision', sub: 'Customer chose another shop', mode: 'failed' }
          : state === 'CANCELLED' ? { title: 'Final Decision', sub: 'Request cancelled by the customer', mode: 'failed' }
            : { title: 'Final Decision', sub: 'Accept / Reject', mode: 'todo' },
    ].filter(Boolean);
    const phone = info?.customer?.phone || lead?.contactPhone || null;

    return (
      <div className="mx-auto max-w-4xl">
        <Header title="Product Quotation" sub={leadRef ? `Lead #${leadRef}` : null} onBack={back} />
        {error ? <ErrorBanner message={error} onRetry={load} /> : null}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-[18px] p-4" style={{ background: hero.tint }}>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full" style={{ background: waiting ? TEAL : '#fff' }}><hero.Icon className={cx('h-6 w-6', waiting ? 'text-white' : 'text-[#6B7280]')} /></span>
              <span className="min-w-0 flex-1"><span className="block text-[17px] font-extrabold text-[#111111]">{hero.title}</span><span className="block text-[13.5px] text-[#6B7280]">{hero.sub}</span></span>
              {left ? <span className="shrink-0 rounded-xl bg-[#FFF4E5] px-3 py-2 text-center"><span className="block text-[11.5px] text-[#111111]">Respond within</span><span className="flex items-center gap-1 text-[16px] font-extrabold text-[#B54708]"><Clock className="h-4 w-4" />{left}</span></span> : null}
            </div>
            <div className="grid grid-cols-2 divide-x divide-[#E6EAEE] rounded-[18px] border border-[#E6EAEE] bg-white p-4">
              <div><p className="text-[13.5px] text-[#6B7280]">Your Quote</p><p className="text-[26px] font-extrabold text-[#035C6C]">{money(quote.quotationPrice)}</p></div>
              <div className="text-center"><p className="text-[13.5px] text-[#6B7280]">Expected Price</p><p className="mt-1 text-[20px] font-extrabold text-[#111111]">{expectedOpen ? 'Open' : money(lead?.expectedPrice)}</p></div>
            </div>
            <section>
              <h2 className="mb-2 text-[17px] font-extrabold text-[#111111]">Lead Details</h2>
              <div className={CARD}>
                <div className="flex items-center gap-3 border-b border-[#F3F4F6] pb-3">
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F3F4F6]">
                    {/* eslint-disable-next-line @next/next/no-img-element -- customer photo */}
                    {thumb ? <img src={thumb} alt="" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} className="h-full w-full object-cover" /> : <Package className="h-7 w-7 text-[#035C6C]/50" />}
                  </span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[16px] font-extrabold text-[#111111]">{name}</span><span className="block truncate text-[13px] text-[#6B7280]">{[lead?.condition, ...specParts].filter(Boolean).join(' · ')}</span></span>
                  <ChevronRight className="h-5 w-5 text-[#6B7280]" />
                </div>
                <div className="flex items-center gap-2 py-3">
                  <MapPin className="h-4 w-4 text-[#6B7280]" /><span className="flex-1 text-[14px] text-[#111111]">{place || 'Nearby'}</span>
                  <span className="rounded-full bg-[#E6F7F0] px-3 py-1 text-[12.5px] font-extrabold text-[#05603A]">Buy Lead</span>
                </div>
                <div className="flex items-center gap-3 rounded-xl bg-[#E5F3F5] p-3">
                  <qFul.Icon className="h-5 w-5 shrink-0 text-[#035C6C]" />
                  <span className="min-w-0 flex-1"><span className="block text-[12.5px] text-[#111111]">Fulfilment Method</span><span className="block text-[15px] font-extrabold text-[#111111]">{qFul.label}</span></span>
                  {canQuote(state) ? <button type="button" onClick={() => { setEditing(true); setPicking(true); }} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border-[1.5px] border-[#035C6C] bg-white px-3 py-1.5 text-[13.5px] font-extrabold text-[#035C6C]"><Pencil className="h-4 w-4" />Change</button> : null}
                </div>
              </div>
            </section>
          </div>
          <div className="space-y-4">
            <section>
              <h2 className="mb-2 text-[17px] font-extrabold text-[#111111]">Quotation Timeline</h2>
              <div className={CARD}>{steps.map((s, i) => <Step key={s.title + i} {...s} last={i === steps.length - 1} />)}</div>
            </section>
            {state === 'ACCEPTED' && info?.purchaseOrderId ? (
              <Link href={`/shop-home/buy/orders/view?id=${encodeURIComponent(info.purchaseOrderId)}`} className="flex h-12 items-center justify-center rounded-xl bg-[#035C6C] text-[15.5px] font-extrabold text-white">Open Purchase Order</Link>
            ) : null}
            {canQuote(state) ? (
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => setEditing(true)} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border-[1.5px] border-[#035C6C] text-[15px] font-extrabold text-[#035C6C]"><Pencil className="h-5 w-5" />Revise Quote</button>
                {phone ? <a href={`tel:${phone}`} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border-[1.5px] border-[#035C6C] text-[15px] font-extrabold text-[#035C6C]"><Phone className="h-5 w-5" />Call</a> : <span className="inline-flex h-12 items-center justify-center rounded-xl border border-dashed border-[#D0D5DD] px-2 text-center text-[12px] text-[#6B7280]">Phone shared after the customer accepts</span>}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  /* ---------------- Product Details ---------------- */
  const accepted = state === 'ACCEPTED';
  const visit = quote ? fulfilmentFromNote(quote.note) === 'SHOP_VISIT' : false;
  const buyer = purchase?.address || {};
  const sellerName = buyer.contactName || purchase?.customer?.name || info?.customer?.name || lead?.sellerName || 'Customer';
  const sellerPlace = buyer.line || place;
  const sellerPhone = buyer.contactPhone || purchase?.customer?.phone || info?.customer?.phone || null;
  const orderHref = info?.purchaseOrderId ? `/shop-home/buy/orders/view?id=${encodeURIComponent(info.purchaseOrderId)}` : '#';
  const timeAgo = (iso) => {
    const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (!iso || !Number.isFinite(m)) return null;
    return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
  };
  const scheduleLabel = (p) => {
    if (!p?.pickupDate) return null;
    const d = new Date(`${p.pickupDate}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
    return [d, p.pickupSlotStart ? String(p.pickupSlotStart).slice(0, 5) : null].filter(Boolean).join(' · ');
  };
  return (
    <div className="mx-auto max-w-[1400px]">
      <Header title="Product Details" sub="Lead information" onBack={back} />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      <div className="grid items-start gap-5 lg:grid-cols-[45fr_55fr]">
        <div className="min-w-0 space-y-4">
          <div>
          <div className="relative aspect-[4/3] overflow-hidden rounded-[20px] bg-[#F3F4F6]">
            {photos.length ? photos.map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element -- customer photo
              <img key={src} src={src} alt="" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} className={cx('absolute inset-0 h-full w-full object-contain transition-opacity duration-500', i === slide % photos.length ? 'opacity-100' : 'opacity-0')} />
            )) : <span className="flex h-full items-center justify-center"><Package className="h-12 w-12 text-[#035C6C]/50" /></span>}
            {photos.length ? <button type="button" aria-label="View full screen" onClick={() => setZoom(true)} className="absolute inset-0" /> : null}
            {photos.length > 1 ? (
              <>
                <button type="button" aria-label="Previous photo" onClick={() => setSlide((i) => (i - 1 + photos.length) % photos.length)} className="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow"><ChevronLeft className="h-5 w-5" /></button>
                <button type="button" aria-label="Next photo" onClick={() => setSlide((i) => (i + 1) % photos.length)} className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow"><ChevronRight className="h-5 w-5" /></button>
              </>
            ) : null}
          </div>
          {photos.length > 1 ? (
            <div className="mt-2 flex justify-center gap-1.5">
              {photos.map((src, i) => <button key={src} type="button" aria-label={`Photo ${i + 1}`} onClick={() => setSlide(i)} className={cx('h-2 rounded-full transition-all', i === slide % photos.length ? 'w-5 bg-[#035C6C]' : 'w-2 bg-[#D0D5DD]')} />)}
            </div>
          ) : null}
          {photos.length > 1 ? (
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
              {photos.map((src, i) => (
                <button key={src} type="button" aria-label={`Show photo ${i + 1}`} onClick={() => setSlide(i)} className={cx('h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 bg-[#F3F4F6]', i === slide % photos.length ? 'border-[#035C6C]' : 'border-transparent')}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- customer photo */}
                  <img src={src} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          ) : null}
          {zoom && photos.length ? (
            <div role="dialog" aria-modal="true" aria-label="Photo preview" className="fixed inset-0 z-50 flex items-center justify-center bg-black/90" onClick={() => setZoom(false)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- customer photo */}
              <img src={photos[slide % photos.length]} alt="" className="max-h-[90vh] max-w-[92vw] object-contain" onClick={(e) => e.stopPropagation()} />
              <button type="button" aria-label="Close preview" onClick={() => setZoom(false)} className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white"><X className="h-6 w-6" /></button>
            </div>
          ) : null}
        </div>
          <h2 className="text-[24px] font-extrabold text-[#111111]">{name}</h2>
          {priceLine}
          <section>
            <h3 className="mb-2 text-[17px] font-extrabold text-[#111111]">Device Details</h3>
            <dl className={cx(CARD, 'space-y-2.5 text-[15px]')}>
              {[['Condition', lead?.condition], ['Description', specParts.join(' · ') || lead?.description], ['Location', place], ['Posted', posted(lead?.createdAt)]].filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="flex gap-4"><dt className="w-[38%] shrink-0 text-[#6B7280]">{k}</dt><dd className="font-semibold text-[#111111]">{v}</dd></div>
              ))}
            </dl>
          </section>
          <section>
            <h3 className="mb-2 text-[17px] font-extrabold text-[#111111]">Seller Details</h3>
            <div className={cx(CARD, 'flex items-center gap-2')}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[17px] font-extrabold text-[#111111]">{sellerName}</p>
                <p className="text-[14px] text-[#6B7280]">{['Customer', sellerPlace].filter(Boolean).join(' · ')}</p>
                {sellerPhone ? <p className="text-[14px] text-[#111111]">{sellerPhone}</p> : null}
              </div>
              {sellerPhone ? <a href={`tel:${String(sellerPhone).replace(/[^\d+]/g, '')}`} aria-label="Call seller" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E6F7F0]"><Phone className="h-[18px] w-[18px] text-[#01AC77]" /></a> : null}
              {lead?.latitude != null && lead?.longitude != null ? <a href={`https://www.google.com/maps/dir/?api=1&destination=${lead.latitude},${lead.longitude}`} target="_blank" rel="noopener noreferrer" aria-label="Directions to seller" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E5F3F5]"><Navigation className="h-[18px] w-[18px] text-[#035C6C]" /></a> : null}
            </div>
          </section>
        </div>
        <div className="min-w-0 space-y-4">
          {summaryCount ? (
            <section>
              <h3 className="mb-2 text-[17px] font-extrabold text-[#111111]">Device Condition Summary</h3>
              <div className={CARD}>
                <button type="button" onClick={() => setSummaryOpen((v) => !v)} aria-expanded={summaryOpen} className="flex w-full items-center gap-2.5">
                  <ClipboardList className="h-5 w-5 text-[#035C6C]" /><span className="flex-1 text-left text-[15.5px] font-extrabold text-[#111111]">{summaryOpen ? 'Hide details' : `Show all ${summaryCount} details`}</span>
                  {summaryOpen ? <ChevronUp className="h-5 w-5 text-[#035C6C]" /> : <ChevronDown className="h-5 w-5 text-[#035C6C]" />}
                </button>
                {summaryOpen ? (
                  <div className="mt-2 border-t border-[#F1F2F4]">
                    {summaryRows.map(([Icon, label, value], i) => (
                      <div key={label + i} className={cx('flex items-center py-2.5 text-[13.5px]', (i < summaryRows.length - 1 || screening.length) && 'border-b border-[#F1F2F4]')}>
                        <Icon className="h-[17px] w-[17px] shrink-0 text-[#035C6C]" aria-hidden="true" />
                        <span className="ml-2.5 w-[42%] text-[#6B7280]">{label}</span>
                        <span className="mx-1.5 text-[#6B7280]">:</span>
                        <span className="min-w-0 flex-1 font-bold text-[#111111]">{value}</span>
                      </div>
                    ))}
                    {screening.length ? (
                      <div className="pt-2.5">
                        <p className="mb-1 text-[14px] font-extrabold text-[#111111]">Screening Questions&nbsp;&nbsp;{screening.length} / {screening.length}</p>
                        {screening.map((q, i) => {
                          const no = /^no\b/i.test(String(q.answer || '').trim());
                          return (
                            <div key={i} className="flex items-center gap-2.5 py-1.5">
                              <span className={cx('flex h-5 w-5 shrink-0 items-center justify-center rounded-full', no ? 'bg-[#D92D20]' : 'bg-[#035C6C]')}>{no ? <X className="h-3 w-3 text-white" strokeWidth={3} /> : <Check className="h-3 w-3 text-white" strokeWidth={3} />}</span>
                              <span className="text-[13.5px] text-[#111111]">{[q.answer, q.question].filter(Boolean).join(', ')}</span>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}
          {accepted ? (
            <section>
              <h3 className="mb-2 text-[17px] font-extrabold text-[#111111]">Accepted Quote</h3>
              <dl className={cx(CARD, 'space-y-2.5 text-[14.5px]')}>
                {[
                  ['Status', purchase ? human(purchase.status) : 'Quote Accepted'],
                  ['Accepted Price', money(quote.quotationPrice)],
                  ['Fulfilment', visit ? 'Customer will visit my shop' : 'Pickup from Customer'],
                  ['Order No.', purchase?.orderNumber],
                  [visit ? 'Visit Schedule' : 'Pickup Schedule', scheduleLabel(purchase) || 'Not scheduled yet'],
                  visit ? null : ['Pickup Employee', purchase?.pickup?.personName ? [purchase.pickup.personName, purchase.pickup.personPhone, purchase.pickup.acceptedAt ? 'Accepted' : 'Not accepted yet'].filter(Boolean).join(' · ') : 'Not assigned yet'],
                  ['Accepted', timeAgo(quote.updatedAt || quote.createdAt)],
                ].filter((r) => r && r[1]).map(([k, v]) => (
                  <div key={k} className="flex gap-4"><dt className="w-[40%] shrink-0 text-[#6B7280]">{k}</dt><dd className="font-semibold text-[#111111]">{v}</dd></div>
                ))}
              </dl>
            </section>
          ) : null}
          {accepted ? (
            <Link href={orderHref} aria-disabled={!info?.purchaseOrderId} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#035C6C] text-[15.5px] font-extrabold text-white"><ClipboardList className="h-5 w-5" />Order Details</Link>
          ) : quote && canQuote(state) ? (
            <button type="button" onClick={() => setShowQuote(true)} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#035C6C] text-[15.5px] font-extrabold text-white">View Quotation Status <ChevronRight className="h-5 w-5" /></button>
          ) : state === 'CANCELLED' || state === 'LOST' ? (
            <div className="space-y-2">
              <p className="rounded-xl bg-[#F3F4F6] p-3 text-[13.5px] text-[#475467]">This request is closed for quoting.</p>
              {quote ? <button type="button" onClick={() => setShowQuote(true)} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border-[1.5px] border-[#035C6C] text-[15.5px] font-extrabold text-[#035C6C]"><ClipboardList className="h-5 w-5" />View Quotation</button> : null}
            </div>
          ) : (
            <div className="sticky bottom-0 z-10 grid grid-cols-2 gap-3 border-t border-[#E5E7EB] bg-white py-3">
              <button type="button" aria-pressed={saved} onClick={() => { toggleLead(store(), lead); setSaved((v) => !v); rememberBuyItem(lead); }} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border-[1.5px] border-[#035C6C] text-[15.5px] font-extrabold text-[#035C6C]">{saved ? <Check className="h-5 w-5" /> : <ShoppingCart className="h-5 w-5" />}{saved ? 'In Cart' : 'Add to Cart'}</button>
              <button type="button" onClick={() => setEditing(true)} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#035C6C] text-[15.5px] font-extrabold text-white"><Send className="h-5 w-5" />Send Quotation</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
