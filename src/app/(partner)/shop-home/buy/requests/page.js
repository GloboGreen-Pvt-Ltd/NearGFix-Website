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
import { useRouter, useSearchParams } from '@/lib/portalNavigation';
import { Bookmark, BookmarkCheck, CheckCircle2, FileText, Inbox, MapPin, Package, RefreshCw, Search, ShoppingCart, Users, XCircle } from 'lucide-react';
import { IconButton, Input, ListHeader, StatusTabs } from '@/components/shop-dashboard/pt';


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
const TAB_ICONS = { ALL: Users, NEW: Inbox, QUOTED: FileText, ACCEPTED: CheckCircle2, CLOSED: XCircle, SAVED: ShoppingCart };
const store = () => (typeof window !== 'undefined' ? window.localStorage : null);

export default function CustomerRequestsPage() {
  const params = useSearchParams();
  const router = useRouter();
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
    <div className="space-y-4">
      <ListHeader
        icon={Inbox}
        title="Customer Requests"
        subtitle="Customers within 20 km who want to sell their device."
        onBack={() => router.back()}
        actions={<IconButton icon={RefreshCw} label="Refresh requests" onClick={load} disabled={loading} className={loading ? "[&_svg]:animate-spin" : undefined} />}
      />

      {denied ? <ErrorBanner message="Only the shop owner account can send quotations and manage purchases. Sign in as the owner to continue." /> : null}
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <StatusTabs ariaLabel="Request status" items={REQUEST_TABS.map((t) => ({ ...t, icon: TAB_ICONS[t.key] }))} value={tab} onChange={setTab} counts={counts} loading={!data} />

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#98A2B3]" aria-hidden="true" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search device, city, condition..." aria-label="Search requests" className="pl-9" />
      </div>

      {data === null ? (
        <div className="grid gap-3 md:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-36 animate-pulse rounded-xl border border-pt-line bg-pt-page" />)}</div>
      ) : !view.total ? (
        <div className="rounded-xl border border-pt-line bg-pt-page">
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
              <article key={l.id} className="flex min-w-0 gap-3 rounded-xl border border-pt-line bg-white p-3.5">
                <span className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-pt-page">
                  {l.productImage ? (
                    // eslint-disable-next-line @next/next/no-img-element -- customer listing photo
                    <img src={l.productImage} alt="" className="h-full w-full object-contain p-1" />
                  ) : <Package className="h-8 w-8 text-pt-primary/50" />}
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start gap-2">
                    <h3 className="min-w-0 flex-1 truncate text-pt-sub font-semibold text-pt-ink">{l.productName || 'Device'}</h3>
                    <button type="button" aria-label={saved ? 'Remove from saved' : 'Save request'} aria-pressed={saved} onClick={() => setCart(toggleLead(store(), l))} className="rounded-full p-1 text-pt-primary hover:bg-pt-tint">
                      {saved ? <BookmarkCheck className="h-5 w-5" /> : <Bookmark className="h-5 w-5" />}
                    </button>
                  </div>
                  <p className="truncate text-pt-label text-pt-muted">{[l.condition, l.description].filter(Boolean).join(' · ') || '—'}</p>
                  <p className="flex items-center gap-1 text-pt-meta text-pt-muted"><MapPin className="h-3.5 w-3.5" />{[l.city, l.distanceKm != null ? `${Number(l.distanceKm).toFixed(1)} km` : null].filter(Boolean).join(' · ') || 'Location not shared'} · {shortDate(l.createdAt)}</p>
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                    <span className={cx('rounded-full px-2.5 py-0.5 text-xs font-semibold', TONE[meta.tone])}>{meta.label}</span>
                    {quote?.quotationPrice != null ? <span className="text-pt-label font-bold text-pt-ink">Your quote {rupees(quote.quotationPrice)}</span> : null}
                    {purchases.get(String(l.id)) ? (
                      <Link href={`/shop-home/buy/orders/view?id=${encodeURIComponent(purchases.get(String(l.id)).id)}`} className="ml-auto rounded-xl border border-pt-primary px-3 py-2 text-pt-label font-bold text-pt-primary hover:bg-pt-tint">
                        {purchases.get(String(l.id)).fulfilment === 'SHOP_VISIT' ? 'Track' : 'Pickup / Track'}
                      </Link>
                    ) : null}
                    <Link href={`/shop-home/buy/requests/view?id=${encodeURIComponent(l.id)}`} className={`${purchases.get(String(l.id)) ? '' : 'ml-auto '}rounded-xl bg-pt-primary px-4 py-2 text-pt-body font-bold text-white hover:bg-pt-primary-hover`}>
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
          <p className="text-sm text-pt-muted">Showing {view.from} – {view.to} of {view.total}</p>
          <div className="flex gap-1.5">{Array.from({ length: view.totalPages }, (_, i) => i + 1).map((n) => <button key={n} type="button" onClick={() => setPage(n)} aria-current={n === view.page ? 'page' : undefined} className={cx('h-10 min-w-[2.5rem] rounded-xl border px-2 text-sm font-semibold', n === view.page ? 'border-pt-primary bg-pt-primary text-white' : 'border-pt-line bg-white')}>{n}</button>)}</div>
        </div>
      ) : null}
    </div>
  );
}
