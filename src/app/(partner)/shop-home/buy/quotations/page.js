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
import { Archive, CheckCircle2, FileText, Package, RefreshCw, Search, Send, XCircle } from 'lucide-react';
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
  const view = paginate(shown, page, 15);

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
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Quotation status">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={cx('shrink-0 rounded-2xl border px-5 py-2.5 text-[14px] transition', tab === t.key ? 'border-[#035C6C] bg-[#035C6C] font-bold text-white' : 'border-[#ECECEC] bg-white font-semibold text-[#111111] hover:bg-[#F3F3F3]')}>
            {t.label} ({data ? counts[t.key] : '…'})
          </button>
        ))}
      </div>
      <label className="flex h-11 items-center gap-2 rounded-full border border-[#ECECEC] bg-white px-4 focus-within:border-[#035C6C]">
        <Search className="h-4 w-4 text-[#98A2B3]" aria-hidden="true" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search device..." aria-label="Search quotations" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#98A2B3]" />
      </label>

      {data === null ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-2xl border border-[#ECECEC] bg-[#F8F8F8]" />)}</div>
      ) : !view.total ? (
        <div className="rounded-3xl border border-[#ECECEC] bg-[#F8F8F8]"><EmptyState icon={FileText} title="No quotations here" description="Quotes you send from Customer Requests appear here." /></div>
      ) : (
        <ul className="space-y-3">
          {view.rows.map((r) => {
            const meta = QUOTE_STATE[r.state];
            const name = r.lead?.productName || r.purchase?.productName || r.purchase?.modelName || 'Customer device';
            const img = r.lead?.productImage || r.purchase?.imageUrl;
            return (
              <li key={r.listingId} className="flex flex-col gap-3 rounded-2xl border border-[#ECECEC] bg-white p-3.5 sm:flex-row sm:items-center">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F3F3F3]">
                  {img ? (
                    // eslint-disable-next-line @next/next/no-img-element -- device photo
                    <img src={img} alt="" className="h-full w-full object-contain p-1" />
                  ) : <Package className="h-6 w-6 text-[#035C6C]/50" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-extrabold text-[#111111]">{name}</span>
                  <span className="block text-[12.5px] text-[#666666]">Updated {shortDate(r.updatedAt)}{r.lead?.city ? ` · ${r.lead.city}` : ''}</span>
                </span>
                <span className="text-[16px] font-extrabold text-[#111111]">{rupees(r.quotationPrice)}</span>
                <span className={cx('w-fit rounded-full px-2.5 py-0.5 text-xs font-semibold', TONE[meta.tone])}>{meta.label}</span>
                {r.purchase ? (
                  <Link href={`/shop-home/buy/orders/view?id=${encodeURIComponent(r.purchase.id)}`} className="rounded-xl bg-[#035C6C] px-4 py-2 text-center text-[13.5px] font-bold text-white hover:bg-[#024A57]">Purchase Order</Link>
                ) : r.lead ? (
                  <Link href={`/shop-home/buy/requests/view?id=${encodeURIComponent(r.listingId)}&view=quote`} className="rounded-xl border border-[#035C6C] px-4 py-2 text-center text-[13.5px] font-bold text-[#035C6C] hover:bg-[#E5F3F5]">{r.state === 'WAITING' ? 'Revise' : 'View'}</Link>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {view.totalPages > 1 ? (
        <div className="flex justify-end gap-1.5">{Array.from({ length: view.totalPages }, (_, i) => i + 1).map((n) => <button key={n} type="button" onClick={() => setPage(n)} aria-current={n === view.page ? 'page' : undefined} className={cx('h-10 min-w-[2.5rem] rounded-xl border px-2 text-sm font-semibold', n === view.page ? 'border-[#035C6C] bg-[#035C6C] text-white' : 'border-[#ECECEC] bg-white')}>{n}</button>)}</div>
      ) : null}
    </div>
  );
}
