'use client';

/**
 * /shop-home/buy/requests/ — Customer sell requests (Partner app BuyLeadsScreen).
 * Data: nearby feed rows with sellerType CUSTOMER (GET /marketplace/buy/nearby, 20 km),
 * joined with my quotes (/sell-orders/listing-quotations/mine) and purchases
 * (/sell-orders/shop-purchases) by listingId. Tabs New · Quoted · Accepted ·
 * Closed · Saved (saved leads are kept in this browser, like the app's per-device cart).
 * The feed has no server paging, so search and pagination run here.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { useSearchParams } from '@/lib/portalNavigation';
import { Bookmark, BookmarkCheck, CheckCircle2, FileText, Inbox, MapPin, Package, RefreshCw, Search, Users, XCircle } from 'lucide-react';
import BuyStatCards from '@/components/shop-dashboard/BuyStatCards';


import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { rupees, shortDate } from '@/components/shop-dashboard/listings/ListingDialogs';
import { buyApi, buySellErrorMessage } from '@/lib/buySellApi';
import { TONE } from '@/lib/buySellStatus';
import { QUOTE_STATE, REQUEST_TABS, indexBy, isCustomerRequest, quoteState, readLeadCart, requestBucket, searchLeads, toggleLead } from '@/lib/buyLeads';
import { loadBuyFeed } from '@/lib/buyFlow';
import { paginate } from '@/lib/listingRules';

const PAGE = 12;
const store = () => (typeof window !== 'undefined' ? window.localStorage : null);

export default function CustomerRequestsPage() {
  const params = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  const [tab, setTab] = useState(() => String(params?.get('tab') || 'NEW').toUpperCase());
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [cart, setCart] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const [feed, quotes, purchases] = await Promise.all([
        loadBuyFeed(),
        buyApi.myQuotations().catch((e) => { if (e?.status === 403) setDenied(true); return []; }),
        buyApi.listPurchases().catch(() => []),
      ]);
      setData({ leads: (feed.items || []).filter(isCustomerRequest), quotes: Array.isArray(quotes) ? quotes : [], purchases: Array.isArray(purchases) ? purchases : [] });
    } catch (err) {
      setData((d) => d ?? { leads: [], quotes: [], purchases: [] });
      setError(buySellErrorMessage(err, 'Could not load customer requests.'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); setCart(readLeadCart(store())); }, [load]);
  useEffect(() => setPage(1), [tab, q]);

  const quotes = useMemo(() => indexBy(data?.quotes), [data]);
  const purchases = useMemo(() => indexBy(data?.purchases), [data]);
  const savedIds = useMemo(() => new Set(cart.map((c) => String(c.id))), [cart]);
  const rows = useMemo(() => {
    const leads = data?.leads || [];
    // Saved: live feed rows first, then saved snapshots no longer in the feed.
    const base = tab === 'ALL' ? leads : tab === 'SAVED' ? [...leads.filter((l) => savedIds.has(String(l.id))), ...cart.filter((c) => !leads.some((l) => String(l.id) === String(c.id)))] : leads.filter((l) => requestBucket(l, quotes.get(String(l.id)), purchases.get(String(l.id))) === tab);
    return searchLeads(base, q).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }, [data, tab, q, quotes, purchases, savedIds, cart]);
  const counts = useMemo(() => {
    const c = Object.fromEntries(REQUEST_TABS.map((t) => [t.key, 0]));
    for (const l of data?.leads || []) c[requestBucket(l, quotes.get(String(l.id)), purchases.get(String(l.id)))] += 1;
    c.SAVED = cart.length;
    c.ALL = (data?.leads || []).length;
    return c;
  }, [data, quotes, purchases, cart]);
  const view = paginate(rows, page, PAGE);

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E5F3F5] text-[#035C6C]"><Inbox className="h-7 w-7" aria-hidden="true" /></span>
          <div>
            <h1 className="text-[26px] font-extrabold text-[#111111] sm:text-[30px]">Customer Requests</h1>
            <p className="text-[14px] text-[#475467]">Customers within 20 km who want to sell their device.</p>
          </div>
        </div>
        <button type="button" onClick={load} disabled={loading} aria-label="Refresh requests" className="rounded-2xl border border-[#ECECEC] bg-white p-3 hover:bg-[#F3F3F3] disabled:opacity-50">
          <RefreshCw className={cx('h-5 w-5', loading && 'animate-spin')} />
        </button>
      </div>

      {denied ? <ErrorBanner message="Only the shop owner account can send quotations and manage purchases. Sign in as the owner to continue." /> : null}
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <BuyStatCards active={tab} onPick={setTab} items={[
        { key: 'ALL', label: 'Total Requests', value: data ? counts.ALL : null, Icon: Users, tone: 'grey' },
        { key: 'NEW', label: 'New Requests', value: data ? counts.NEW : null, Icon: Inbox },
        { key: 'QUOTED', label: 'Quoted', value: data ? counts.QUOTED : null, Icon: FileText, tone: 'amber' },
        { key: 'ACCEPTED', label: 'Accepted', value: data ? counts.ACCEPTED : null, Icon: CheckCircle2, tone: 'green' },
        { key: 'CLOSED', label: 'Closed', value: data ? counts.CLOSED : null, Icon: XCircle, tone: 'red' },
      ]} />
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Request status">
        {REQUEST_TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={cx('shrink-0 rounded-2xl border px-5 py-2.5 text-[14px] transition', tab === t.key ? 'border-[#035C6C] bg-[#035C6C] font-bold text-white' : 'border-[#ECECEC] bg-white font-semibold text-[#111111] hover:bg-[#F3F3F3]')}>
            {t.label} ({data ? counts[t.key] : '…'})
          </button>
        ))}
      </div>

      <label className="flex h-11 items-center gap-2 rounded-full border border-[#ECECEC] bg-white px-4 focus-within:border-[#035C6C]">
        <Search className="h-4 w-4 text-[#98A2B3]" aria-hidden="true" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search device, city, condition..." aria-label="Search requests" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#98A2B3]" />
      </label>

      {data === null ? (
        <div className="grid gap-3 md:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-36 animate-pulse rounded-2xl border border-[#ECECEC] bg-[#F8F8F8]" />)}</div>
      ) : !view.total ? (
        <div className="rounded-3xl border border-[#ECECEC] bg-[#F8F8F8]">
          <EmptyState icon={Inbox} title="No requests here" description={tab === 'NEW' ? 'New customer sell requests near your shop appear here.' : tab === 'SAVED' ? 'Save requests to review them later.' : 'Try another tab or search.'} />
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
          {view.rows.map((l) => {
            const quote = quotes.get(String(l.id));
            const st = quoteState(quote, quote?.orderStatus);
            const meta = QUOTE_STATE[purchases.get(String(l.id)) ? 'ACCEPTED' : st];
            const saved = savedIds.has(String(l.id));
            return (
              <article key={l.id} className="flex min-w-0 gap-3 rounded-2xl border border-[#ECECEC] bg-white p-3.5">
                <span className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F3F3F3]">
                  {l.productImage ? (
                    // eslint-disable-next-line @next/next/no-img-element -- customer listing photo
                    <img src={l.productImage} alt="" className="h-full w-full object-contain p-1" />
                  ) : <Package className="h-8 w-8 text-[#035C6C]/50" />}
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start gap-2">
                    <h3 className="min-w-0 flex-1 truncate text-[16px] font-extrabold text-[#111111]">{l.productName || 'Device'}</h3>
                    <button type="button" aria-label={saved ? 'Remove from saved' : 'Save request'} aria-pressed={saved} onClick={() => setCart(toggleLead(store(), l))} className="rounded-full p-1 text-[#035C6C] hover:bg-[#E5F3F5]">
                      {saved ? <BookmarkCheck className="h-5 w-5" /> : <Bookmark className="h-5 w-5" />}
                    </button>
                  </div>
                  <p className="truncate text-[13px] text-[#475467]">{[l.condition, l.description].filter(Boolean).join(' · ') || '—'}</p>
                  <p className="flex items-center gap-1 text-[12.5px] text-[#666666]"><MapPin className="h-3.5 w-3.5" />{[l.city, l.distanceKm != null ? `${Number(l.distanceKm).toFixed(1)} km` : null].filter(Boolean).join(' · ') || 'Location not shared'} · {shortDate(l.createdAt)}</p>
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                    <span className={cx('rounded-full px-2.5 py-0.5 text-xs font-semibold', TONE[meta.tone])}>{meta.label}</span>
                    {quote?.quotationPrice != null ? <span className="text-[13px] font-bold text-[#111111]">Your quote {rupees(quote.quotationPrice)}</span> : null}
                    {purchases.get(String(l.id)) ? (
                      <Link href={`/shop-home/buy/orders/view?id=${encodeURIComponent(purchases.get(String(l.id)).id)}`} className="ml-auto rounded-xl border border-[#035C6C] px-3 py-2 text-[13px] font-bold text-[#035C6C] hover:bg-[#E5F3F5]">
                        {purchases.get(String(l.id)).fulfilment === 'SHOP_VISIT' ? 'Track' : 'Pickup / Track'}
                      </Link>
                    ) : null}
                    <Link href={`/shop-home/buy/requests/view?id=${encodeURIComponent(l.id)}`} className={`${purchases.get(String(l.id)) ? '' : 'ml-auto '}rounded-xl bg-[#035C6C] px-4 py-2 text-[13.5px] font-bold text-white hover:bg-[#024A57]`}>
                      {st === 'NONE' ? 'Send Quote' : st === 'WAITING' ? 'Revise Quote' : 'View'}
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {view.totalPages > 1 ? (
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-[#475467]">Showing {view.from} – {view.to} of {view.total}</p>
          <div className="flex gap-1.5">{Array.from({ length: view.totalPages }, (_, i) => i + 1).map((n) => <button key={n} type="button" onClick={() => setPage(n)} aria-current={n === view.page ? 'page' : undefined} className={cx('h-10 min-w-[2.5rem] rounded-xl border px-2 text-sm font-semibold', n === view.page ? 'border-[#035C6C] bg-[#035C6C] text-white' : 'border-[#ECECEC] bg-white')}>{n}</button>)}</div>
        </div>
      ) : null}
    </div>
  );
}
