'use client';

/**
 * /shop-home/buy/quotations/ — quotes this shop sent on customer sell requests.
 * GET /sell-orders/listing-quotations/mine → {listingId, quotationStatus, quotationPrice, orderStatus, updatedAt}.
 * Tabs: Sent (waiting) · Accepted · Lost (customer chose another shop) · Closed (request cancelled).
 * Device details come from the nearby feed when the request is still listed; the
 * purchase order (accepted quotes) from /sell-orders/shop-purchases by listingId.
 * The server keeps one quote per request (re-quoting updates it); it has no quote timeline.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { useSearchParams } from '@/lib/portalNavigation';
import { Archive, ArrowUpDown, Calendar, CheckCircle2, ChevronLeft, ChevronRight, FileText, MapPin, Package, Pencil, Plus, RefreshCw, Search, Send, Store, Truck, XCircle } from 'lucide-react';
import BuyStatCards from '@/components/shop-dashboard/BuyStatCards';


import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { rupees, shortDate } from '@/components/shop-dashboard/listings/ListingDialogs';
import { buyApi, buySellErrorMessage } from '@/lib/buySellApi';
import { TONE } from '@/lib/buySellStatus';
import { QUOTE_STATE, indexBy, quoteState } from '@/lib/buyLeads';
import { loadBuyFeed } from '@/lib/buyFlow';
import { paginate } from '@/lib/listingRules';

const TABS = [
  { key: 'WAITING', label: 'Sent' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'LOST', label: 'Lost' },
  { key: 'CANCELLED', label: 'Closed' },
];

export default function QuotationsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const params = useSearchParams();
  const [tab, setTab] = useState(() => {
    const t = String(params?.get('tab') || 'WAITING').toUpperCase();
    return TABS.some((x) => x.key === t) ? t : 'WAITING';
  });
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const [quotes, feed, purchases] = await Promise.all([buyApi.myQuotations(), loadBuyFeed().catch(() => ({ items: [] })), buyApi.listPurchases().catch(() => [])]);
      setData({ quotes: Array.isArray(quotes) ? quotes : [], feed: indexBy((feed.items || []).filter((x) => x.source === 'listing'), 'id'), purchases: indexBy(purchases) });
    } catch (err) {
      setData((d) => d ?? { quotes: [], feed: new Map(), purchases: new Map() });
      setError(err?.status === 403 ? 'Only the shop owner account can view quotations.' : buySellErrorMessage(err, 'Could not load quotations.'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => setPage(1), [tab, q]);

  const rows = useMemo(() => (data?.quotes || []).map((x) => ({ ...x, state: data.purchases.has(String(x.listingId)) ? 'ACCEPTED' : quoteState(x, x.orderStatus), lead: data.feed.get(String(x.listingId)), purchase: data.purchases.get(String(x.listingId)) })), [data]);
  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.key, rows.filter((r) => r.state === t.key).length])), [rows]);
  const shown = rows.filter((r) => r.state === tab && (!q.trim() || [r.lead?.productName, r.purchase?.productName, r.listingId].some((v) => String(v || '').toLowerCase().includes(q.trim().toLowerCase()))));
  const [sort, setSort] = useState('NEW');
  const sorted = [...shown].sort((a, b) => (sort === 'PRICE' ? Number(b.quotationPrice) - Number(a.quotationPrice) : (new Date(b.updatedAt) - new Date(a.updatedAt)) * (sort === 'OLD' ? -1 : 1)));
  const view = paginate(sorted, page, 10);

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E5F3F5] text-[#035C6C]"><FileText className="h-7 w-7" aria-hidden="true" /></span>
          <div>
            <h1 className="text-[26px] font-extrabold text-[#111111] sm:text-[30px]">Quotations</h1>
            <p className="text-[14px] text-[#475467]">Quotes you sent on customer sell requests.</p>
          </div>
        </div>
        <button type="button" onClick={load} disabled={loading} aria-label="Refresh quotations" className="rounded-2xl border border-[#ECECEC] bg-white p-3 hover:bg-[#F3F3F3] disabled:opacity-50"><RefreshCw className={cx('h-5 w-5', loading && 'animate-spin')} /></button>
      </div>
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <BuyStatCards active={tab} onPick={(k) => k !== 'ALL' && setTab(k)} items={[
        { key: 'ALL', label: 'Total Quotations', value: rows.length, Icon: FileText, tone: 'grey' },
        { key: 'WAITING', label: 'Sent', value: counts.WAITING, Icon: Send },
        { key: 'ACCEPTED', label: 'Accepted', value: counts.ACCEPTED, Icon: CheckCircle2, tone: 'green' },
        { key: 'LOST', label: 'Lost', value: counts.LOST, Icon: XCircle, tone: 'red' },
        { key: 'CANCELLED', label: 'Closed', value: counts.CANCELLED, Icon: Archive, tone: 'grey' },
      ]} />
      <div className="flex flex-wrap items-center gap-3">
      <div className="-mx-1 flex flex-1 gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Quotation status">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={cx('shrink-0 rounded-2xl border px-5 py-2.5 text-[14px] transition', tab === t.key ? 'border-[#035C6C] bg-[#035C6C] font-bold text-white' : 'border-[#ECECEC] bg-white font-semibold text-[#111111] hover:bg-[#F3F3F3]')}>
            {t.label} ({data ? counts[t.key] : '…'})
          </button>
        ))}
      </div>
        <Link href="/shop-home/buy/requests" className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#035C6C] px-5 text-[14.5px] font-bold text-white hover:bg-[#024A57]"><Plus className="h-5 w-5" />Create Quotation</Link>
      </div>
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <label className="flex h-11 flex-1 items-center gap-2 rounded-full border border-[#E5E7EB] bg-white px-4 focus-within:border-[#035C6C]">
          <Search className="h-4 w-4 text-[#98A2B3]" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search device or customer..." aria-label="Search quotations" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#98A2B3]" />
        </label>
        <label className="flex h-11 items-center gap-2 rounded-full border border-[#E5E7EB] bg-white pl-4 pr-2 sm:w-56">
          <ArrowUpDown className="h-4 w-4 shrink-0 text-[#475467]" aria-hidden="true" />
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort quotations" className="min-w-0 flex-1 bg-transparent text-[14px] font-semibold outline-none">
            <option value="NEW">Sort: Latest First</option>
            <option value="OLD">Sort: Oldest First</option>
            <option value="PRICE">Sort: Highest Quote</option>
          </select>
        </label>
      </div>

      {data === null ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-2xl border border-[#ECECEC] bg-[#F8F8F8]" />)}</div>
      ) : !view.total ? (
        <div className="rounded-3xl border border-[#ECECEC] bg-[#F8F8F8]"><EmptyState icon={FileText} title="No quotations here" description="Quotes you send from Customer Requests appear here." /></div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E5E7EB]">
          <div className="hidden bg-[#F8F9FA] px-4 py-3 text-[13.5px] font-bold text-[#111111] lg:grid lg:grid-cols-[2.2fr_1.8fr_1.4fr_1fr_1.2fr_1fr] lg:gap-4">
            <span>Quotation</span><span>Device Details</span><span>Fulfilment</span><span className="text-right">Your Quote</span><span className="text-center">Status</span><span className="text-center">Actions</span>
          </div>
          <ul className="divide-y divide-[#E5E7EB]">
            {view.rows.map((r) => {
              const meta = QUOTE_STATE[r.state];
              const name = r.lead?.productName || r.purchase?.productName || r.purchase?.modelName || 'Customer device';
              const img = r.lead?.productImage || r.purchase?.imageUrl;
              const ful = r.purchase?.fulfilment || r.lead?.fulfilment || null;
              const specs = [r.lead?.condition || r.purchase?.condition, r.lead?.color || r.purchase?.color, r.lead?.storage || r.purchase?.storage].filter(Boolean);
              const href = r.purchase ? `/shop-home/buy/orders/view?id=${encodeURIComponent(r.purchase.id)}` : r.lead ? `/shop-home/buy/requests/view?id=${encodeURIComponent(r.listingId)}&view=quote` : null;
              return (
                <li key={r.listingId} className="grid gap-3 bg-white px-4 py-3 lg:grid-cols-[2.2fr_1.8fr_1.4fr_1fr_1.2fr_1fr] lg:items-center lg:gap-4">
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F8F8F8]">
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element -- device photo
                        <img src={img} alt="" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} className="h-full w-full object-contain p-1" />
                      ) : <Package className="h-6 w-6 text-[#035C6C]/50" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-extrabold text-[#111111]">{name}</span>
                      {r.purchase?.orderNumber ? <span className="block text-[12.5px] text-[#475467]">#{String(r.purchase.orderNumber).replace(/^#+/, '')}</span> : null}
                      <span className="flex items-center gap-1 text-[12.5px] text-[#475467]"><Calendar className="h-3.5 w-3.5" />{shortDate(r.updatedAt)}</span>
                    </span>
                  </span>
                  <span className="min-w-0 text-[13px] text-[#475467]">
                    <span className="block truncate">{specs.join(' · ') || '—'}</span>
                    {r.lead?.city ? <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{r.lead.city}</span> : null}
                  </span>
                  <span>{ful ? <span className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-bold', ful === 'SHOP_VISIT' ? 'bg-[#E3F6EA] text-[#15803D]' : 'bg-[#E0F2FE] text-[#0369A1]')}>{ful === 'SHOP_VISIT' ? <Store className="h-4 w-4" /> : <Truck className="h-4 w-4" />}{ful === 'SHOP_VISIT' ? 'Visit My Shop' : 'Pickup from Customer'}</span> : <span className="text-[13px] text-[#98A2B3]">—</span>}</span>
                  <span className="text-[17px] font-extrabold text-[#111111] lg:text-right">{rupees(r.quotationPrice)}</span>
                  <span className="lg:text-center"><span className={cx('inline-block rounded-full px-3 py-1 text-[12.5px] font-semibold', TONE[meta.tone])}>{meta.label}</span></span>
                  <span className="lg:text-center">
                    {href ? <Link href={href} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-[#035C6C] px-4 text-[13.5px] font-bold text-[#035C6C] hover:bg-[#E5F3F5]">{r.purchase ? 'Order' : r.state === 'WAITING' ? <><Pencil className="h-4 w-4" />Revise</> : 'View'}</Link> : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {view.total ? (
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="text-sm text-[#475467]">Showing {view.from} – {view.to} of {view.total} quotations</p>
          <div className="flex gap-1.5">
            <button type="button" aria-label="Previous page" disabled={view.page <= 1} onClick={() => setPage(view.page - 1)} className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E5E7EB] bg-white disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
            {Array.from({ length: view.totalPages }, (_, i) => i + 1).map((n) => <button key={n} type="button" onClick={() => setPage(n)} aria-current={n === view.page ? 'page' : undefined} className={cx('h-10 min-w-[2.5rem] rounded-xl border px-2 text-sm font-semibold', n === view.page ? 'border-[#035C6C] bg-[#035C6C] text-white' : 'border-[#E5E7EB] bg-white')}>{n}</button>)}
            <button type="button" aria-label="Next page" disabled={view.page >= view.totalPages} onClick={() => setPage(view.page + 1)} className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E5E7EB] bg-white disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
