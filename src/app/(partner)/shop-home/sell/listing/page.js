'use client';

/**
 * /shop-home/sell/listing/?id=<listingId> — Partner App MarketplaceListingDetailsScreen
 * ("Sell Device Details"): status banner (#GGFIX id · date · price), device card
 * with Show / Hide details (Color, Condition, Listing), Device Photos (Front Side,
 * Back Side…, tap to view) and the Device Summary accordion (Screening Questions,
 * Screen, Accessories, Warranty) — read from the live listing (GET products/{id}).
 */

import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Clock, FileText, Images, Palette, ShieldCheck, X, CheckCircle2, GitCommitVertical, User, XCircle } from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { SellLoading, SellShell } from '@/components/shop-dashboard/SellStep';
import { useSearchParams } from '@/lib/portalNavigation';
import { detectSellApiMode, listingService } from '@/lib/buySellApi';
import Link from '@/components/PortalLink';
import { fmtDateTime, orderTimeline } from '@/lib/sellOrders';

const WIDE = 'max-w-3xl';
const PHOTO_LABELS = ['Front Side', 'Back Side', 'Side & Center', 'Camera', 'Other Angle'];

function statusMeta(raw) {
  const s = String(raw || '').toUpperCase();
  if (s === 'RESERVED') return { label: 'Order in progress', Icon: Clock, bg: '#F5B70A', ink: '#8A6A00', tint: '#FFF8E1' };
  if (s === 'SOLD' || s === 'COMPLETED') return { label: 'Selling Completed', Icon: Check, bg: '#01AC77', ink: '#05603A', tint: '#E6F7F0' };
  if (s === 'CANCELLED' || s === 'CANCELED') return { label: 'Cancelled', Icon: X, bg: '#D92D20', ink: '#B42318', tint: '#FEF3F2' };
  return { label: 'Selling – Pending', Icon: Clock, bg: '#F5B70A', ink: '#8A6A00', tint: '#FFF8E1' };
}
const DESC = { DETAILED: 'Detailed Description', SHORT: 'Short Description', DEAD_SHORT: 'Dead Phone Short Description', SPARE_PARTS: 'Spare Parts Listing' };
const tidyWarranty = (w) => String(w || '').replace(/then/g, 'than');

function SummaryGroup({ title, rows }) {
  if (!rows.length) return null;
  return (
    <div className="mt-3">
      <p className="text-[12.5px] font-extrabold uppercase tracking-[0.12em] text-[#035C6C]">{title}</p>
      {rows.map((r, i) => (
        <div key={i} className={cx('flex items-center gap-2.5 py-2', i < rows.length - 1 && 'border-b border-[#F3F4F6]')}>
          <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[#035C6C]"><Check className="h-3 w-3 text-white" strokeWidth={3} /></span>
          <span className="text-[14px] text-[#111111]">{r}</span>
        </div>
      ))}
    </div>
  );
}

export default function ListingDetailsPage() {
  const id = useSearchParams().get('id') || '';
  const [item, setItem] = useState(null);
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const [showDetails, setShowDetails] = useState(true);
  const [summaryOpen, setSummaryOpen] = useState(true);
  const [viewer, setViewer] = useState(null);

  const load = useCallback(async () => {
    setError('');
    setItem(null);
    if (!id) { setError('No listing selected.'); return; }
    try {
      const mode = await detectSellApiMode();
      const res = await listingService.get(mode, id);
      setItem(res?.data || res);
      listingService.openOrders(mode).then((all) => setOrders((all || []).filter((o) => String(o.productId || o.product?.id || o.listingId) === String(id)).sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || ''))))).catch(() => setOrders([]));
    } catch (e) {
      setError(e?.message || 'Could not load this listing.');
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const shell = { title: 'Sell Device Details', subtitle: item?.title || '', width: WIDE };
  if (error) return <SellShell {...shell}><ErrorBanner message={error} onRetry={load} /></SellShell>;
  if (!item) return <SellShell {...shell}><SellLoading /></SellShell>;

  let a = {};
  try { a = item.assessmentJson ? JSON.parse(item.assessmentJson) : {}; } catch { a = {}; }
  const isParts = item.descriptionType === 'SPARE_PARTS';
  const extras = (item.extraImageUrls || []).filter(Boolean);
  // App: Device Photos are the seller's photos; imageUrl is the catalogue image (except spare parts).
  const photos = isParts ? [item.imageUrl, ...extras].filter(Boolean) : extras.length ? extras : item.imageUrl ? [item.imageUrl] : [];
  const photoLabel = (i) => (isParts ? `Photo ${i + 1}` : PHOTO_LABELS[i] || `Photo ${i + 1}`);
  const ref = item.id ? `GGFIX${String(item.id).slice(0, 12).toUpperCase().replace(/-/g, '')}` : '';
  const date = item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
  const conditionText = isParts ? 'Spare Part' : item.workingCondition === 'DEAD' ? 'Dead / Unknown' : item.conditionLabel || 'Good';
  const meta = statusMeta(item.status);
  const screening = (a.screeningAnswers || []).map((x) => [x.answer, x.question].filter(Boolean).join(', '));
  const conditions = (a.conditions || []).map((x) => [x.optionLabel, x.groupName].filter(Boolean).join(', '));
  const accessories = (a.accessories || []).map((x) => x.label || x.accessoryCode).filter(Boolean);
  const warranty = a.warrantyLabel ? [tidyWarranty(a.warrantyLabel)] : [];
  const hasSummary = screening.length || conditions.length || accessories.length || warranty.length;
  const price = Number(item.price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

  return (
    <SellShell {...shell}>
      <div className="flex items-center gap-3 rounded-2xl p-3.5" style={{ background: meta.tint }}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ background: meta.bg }}><meta.Icon className="h-5 w-5 text-white" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-extrabold" style={{ color: meta.ink }}>{meta.label}</span>
          <span className="block truncate text-[12.5px] text-[#6B7280]">{[ref && `#${ref}`, date].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="shrink-0 text-[18px] font-extrabold text-[#035C6C]">₹{price}</span>
      </div>

      <section className="rounded-[20px] border border-[#E6EAEE] bg-white p-4">
        <div className="flex items-center gap-4">
          <span className="flex h-[96px] w-[84px] shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#F3F4F6] bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element -- listing image. */}
            {item.imageUrl ? <img src={item.imageUrl} alt="" className="h-full w-full object-contain" /> : null}
          </span>
          <span className="min-w-0">
            <span className="block text-[17px] font-extrabold text-[#111111]">{item.title}</span>
            <button type="button" onClick={() => setShowDetails((v) => !v)} aria-expanded={showDetails} className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#E6F7F0] px-3 py-1 text-[12.5px] font-bold text-[#05603A]">
              {showDetails ? 'Hide details' : 'Show details'} {showDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          </span>
        </div>
        {showDetails ? (
          <>
            <div className="mt-3 space-y-2">
              {[[Palette, 'Color', item.color], [ShieldCheck, 'Condition', conditionText], [FileText, 'Listing', DESC[item.descriptionType] || item.descriptionType]].filter(([, , v]) => v).map(([Icon, l, v]) => (
                <p key={l} className="flex items-center gap-2.5 text-[14px]">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#E5F3F5] text-[#035C6C]"><Icon className="h-4 w-4" /></span>
                  <span className="text-[#6B7280]">{l}:</span> <span className="font-bold text-[#111111]">{v}</span>
                </p>
              ))}
            </div>
            {item.description ? <p className="mt-3 whitespace-pre-line rounded-xl border-l-[3px] border-[#01AC77] bg-[#E6F7F0] p-3 text-[13.5px] text-[#111111]">{item.description}</p> : null}
            {photos.length ? (
              <>
                <div className="mb-2 mt-4 flex items-center border-t border-[#F3F4F6] pt-3">
                  <Images className="mr-2 h-5 w-5 text-[#035C6C]" aria-hidden="true" />
                  <span className="flex-1 text-[15px] font-extrabold text-[#111111]">Device Photos</span>
                  <span className="text-[12px] text-[#6B7280]">Tap to view</span>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {photos.map((u, i) => (
                    <button key={u + i} type="button" onClick={() => setViewer(u)} className="text-center">
                      <span className="block h-[110px] overflow-hidden rounded-xl border border-[#F3F4F6] bg-[#F3F4F6]">
                        {/* eslint-disable-next-line @next/next/no-img-element -- seller photo. */}
                        <img src={u} alt={photoLabel(i)} className="h-full w-full object-cover" />
                      </span>
                      <span className="mt-1.5 block text-[13px] text-[#111111]">{photoLabel(i)}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : null}
          </>
        ) : null}
      </section>

      {hasSummary ? (
        <section className="rounded-[20px] border border-[#E6EAEE] bg-white p-4">
          <button type="button" onClick={() => setSummaryOpen((v) => !v)} aria-expanded={summaryOpen} className="flex w-full items-center">
            <FileText className="mr-2 h-5 w-5 text-[#035C6C]" aria-hidden="true" />
            <span className="flex-1 text-left text-[16px] font-extrabold text-[#111111]">Device Summary</span>
            {summaryOpen ? <ChevronUp className="h-5 w-5 text-[#111111]" /> : <ChevronDown className="h-5 w-5 text-[#111111]" />}
          </button>
          {summaryOpen ? (
            <>
              <SummaryGroup title="Screening Questions" rows={screening} />
              <SummaryGroup title="Screen" rows={conditions} />
              <SummaryGroup title="Accessories" rows={accessories} />
              <SummaryGroup title="Warranty" rows={warranty} />
            </>
          ) : null}
        </section>
      ) : null}

      {orders[0] ? (
        <section className="rounded-[20px] border border-[#E6EAEE] bg-white p-4">
          <div className="mb-2 flex items-center">
            <GitCommitVertical className="mr-2 h-5 w-5 text-[#035C6C]" aria-hidden="true" />
            <span className="flex-1 text-[16px] font-extrabold text-[#111111]">Order Status Timeline</span>
            <Link href={`/shop-home/sell/orders/view?id=${encodeURIComponent(orders[0].id)}`} className="text-[13px] font-extrabold text-[#035C6C]">{orders[0].orderNumber || 'View order'} ›</Link>
          </div>
          <ol className="space-y-2">
            {orderTimeline(orders[0]).steps.map((st) => (
              <li key={st.status} className="flex items-start gap-2.5">
                {st.state === 'done' ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#01AC77]" /> : <span className={`mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 ${st.state === 'current' ? 'border-[#035C6C]' : 'border-[#D0D5DD]'}`} />}
                <span><span className={`block text-[13.5px] font-bold ${st.state === 'pending' ? 'text-[#98A2B3]' : 'text-[#111111]'}`}>{st.label}</span>{st.at ? <span className="block text-[12px] text-[#6B7280]">{fmtDateTime(st.at)}</span> : null}</span>
              </li>
            ))}
          </ol>
          {orders.slice(1).map((o) => (
            <Link key={o.id} href={`/shop-home/sell/orders/view?id=${encodeURIComponent(o.id)}`} className="mt-2 flex items-center border-t border-[#F1F2F4] pt-2 text-[13px]">
              <span className="flex-1 text-[#111111]">{o.orderNumber || 'Order'} · {o.customerName || 'Customer'}</span>
              <span className="text-[12px] text-[#6B7280]">{o.status} ›</span>
            </Link>
          ))}
        </section>
      ) : null}

      {orders.length ? (
        <section className="rounded-[20px] border border-[#E6EAEE] bg-white p-4">
          <p className="mb-2 text-[11px] font-extrabold tracking-[0.08em] text-[#6B7280]">BUYER DETAILS</p>
          {orders.map((o, i) => (
            <div key={o.id} className={`flex gap-3 ${i ? 'mt-2 border-t border-[#F1F2F4] pt-2' : ''}`}>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E6F7F0]"><User className="h-4 w-4 text-[#01AC77]" /></span>
              <span className="min-w-0 flex-1 text-[13px]">
                <span className="block font-bold text-[#111111]">{o.customerName || 'Customer'}{o.orderNumber ? `  ·  ${o.orderNumber}` : ''}</span>
                {o.customerPhone ? <span className="block text-[#6B7280]">{o.customerPhone}</span> : null}
                {o.deliveryAddress?.line || o.address ? <span className="block text-[#6B7280]">{o.deliveryAddress?.line || o.address}</span> : null}
              </span>
            </div>
          ))}
        </section>
      ) : null}

      {['SOLD', 'COMPLETED', 'CANCELLED', 'CANCELED'].includes(String(item.status).toUpperCase()) ? (() => {
        const sold = ['SOLD', 'COMPLETED'].includes(String(item.status).toUpperCase());
        const when = item.updatedAt ? new Date(item.updatedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
        return (
          <section className={`flex items-center gap-3 rounded-[20px] p-4 ${sold ? 'bg-[#E6F7F0]' : 'bg-[#FEF3F2]'}`}>
            {sold ? <CheckCircle2 className="h-7 w-7 shrink-0 text-[#01AC77]" /> : <XCircle className="h-7 w-7 shrink-0 text-[#D92D20]" />}
            <span className="min-w-0 flex-1">
              <span className={`block text-[15px] font-extrabold ${sold ? 'text-[#01AC77]' : 'text-[#D92D20]'}`}>{sold ? 'Selling Completed' : 'Listing Cancelled'}</span>
              <span className="block text-[12.5px] text-[#6B7280]">{[sold ? `Sold for ₹${price}` : null, when ? `${sold ? 'on' : 'Cancelled on'} ${when}` : null].filter(Boolean).join(' ')}</span>
              {sold && orders[0]?.customerName ? <span className="block truncate text-[12.5px] text-[#111111]">Buyer: {orders[0].customerName}</span> : null}
            </span>
          </section>
        );
      })() : null}

      {viewer ? (
        <div role="dialog" aria-modal="true" aria-label="Photo" className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setViewer(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- seller photo. */}
          <img src={viewer} alt="" className="max-h-[90vh] max-w-full rounded-xl object-contain" />
          <button type="button" aria-label="Close" className="absolute right-4 top-4 rounded-full bg-white/90 p-2"><X className="h-5 w-5" /></button>
        </div>
      ) : null}
    </SellShell>
  );
}
