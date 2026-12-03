'use client';

/**
 * /shop-home/sell/orders/ — Buyer Orders (Partner app SellBuyOrdersScreen).
 * GET /shop/buy-orders returns every order for the shop (no server paging or
 * filters), so counts, tabs, search, the fulfilment filter and pagination are
 * computed here from that one list. Tabs map to real statuses (lib/sellOrders.js).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { useRouter, useSearchParams } from '@/lib/portalNavigation';
import { ArrowRight, Calendar, CheckCircle2, Clock, ClipboardList, Package, RefreshCw, List, Search, ShoppingCart, Store, Truck, Archive, XCircle } from 'lucide-react';
import { IconButton, Input, ListHeader, Select, StatusTabs, buttonClass } from '@/components/shop-dashboard/pt';

import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import StatusBadge from '@/components/shop-dashboard/StatusBadge';
import { rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { asList, buySellErrorMessage, detectSellApiMode, sellApi } from '@/lib/buySellApi';
import { SELL_ORDER_STATUS } from '@/lib/buySellStatus';
import { paginate } from '@/lib/listingRules';
import { ORDER_TAB_BAR, fmtDateTime, fulfilmentLabel, isHome, orderCounts, orderTab, searchOrders } from '@/lib/sellOrders';

const PAGE_SIZE = 10;
const TAB_ICONS = { ALL: List, NEW: ShoppingCart, PROGRESS: Clock, DONE: CheckCircle2, CLOSED: Archive, CANCELLED: XCircle };
const FILTERS = [
  { key: 'ALL', label: 'All fulfilment' },
  { key: 'HOME_DELIVERY', label: 'Home Delivery' },
  { key: 'VISIT_SHOP', label: 'Visit Shop & Buy' },
];

export default function BuyerOrdersPage() {
  const params = useSearchParams();
  const router = useRouter();
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');
  const [legacy, setLegacy] = useState(false);
  const [tab, setTab] = useState(() => String(params?.get('tab') || 'NEW').toUpperCase());
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState(() => {
    const f = String(params?.get('fulfilment') || 'ALL').toUpperCase();
    return ['HOME_DELIVERY', 'VISIT_SHOP'].includes(f) ? f : 'ALL';
  });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const mode = await detectSellApiMode();
      if (mode !== 'v2') {
        setLegacy(true);
        setOrders([]);
        return;
      }
      setOrders(asList(await sellApi.listOrders()));
    } catch (err) {
      setOrders((cur) => cur ?? []);
      setError(buySellErrorMessage(err, 'Could not load buyer orders.'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => setPage(1), [tab, q, filter]);

  const all = useMemo(() => orders || [], [orders]);
  const counts = useMemo(() => orderCounts(all), [all]);
  const filtered = useMemo(
    () => searchOrders(all, q).filter((o) => (tab === 'ALL' || orderTab(o.status) === tab) && (filter === 'ALL' || String(o.fulfilmentType).toUpperCase() === filter)),
    [all, q, tab, filter],
  );
  const view = paginate(filtered, page, PAGE_SIZE);

  return (
    <div className="space-y-4">
      <ListHeader
        icon={ClipboardList}
        title="Buyer Orders"
        subtitle="Manage customer orders and deliveries."
        onBack={() => router.back()}
        actions={<>
          <Link href="/shop-home/sell/assign" className={buttonClass({ variant: "outline" })}><Truck className="h-4 w-4" aria-hidden="true" />Assign Pickup</Link>
          <IconButton icon={RefreshCw} label="Refresh orders" onClick={load} disabled={loading} className={loading ? "[&_svg]:animate-spin" : undefined} />
        </>}
      />

      {legacy ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Buyer orders need the latest NearGFix marketplace server. Your server is on an older version, so orders can’t be shown until it is updated.
        </p>
      ) : null}
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <StatusTabs ariaLabel="Order status" items={ORDER_TAB_BAR.map((t) => ({ key: t.key, label: t.label, icon: TAB_ICONS[t.key] }))} value={tab} onChange={setTab} counts={counts} loading={!orders} />

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#98A2B3]" aria-hidden="true" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search order ID, customer, product..." aria-label="Search orders" className="pl-9" />
        </div>
        <Select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Fulfilment filter" className="sm:w-56">
          {FILTERS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
        </Select>
      </div>

      {orders === null ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-xl border border-pt-line bg-pt-page" />)}</div>
      ) : !view.total ? (
        <div className="rounded-xl border border-pt-line bg-pt-page">
          <EmptyState icon={ClipboardList} title={all.length ? 'No orders here' : 'No buyer orders yet'} description={all.length ? 'Try another tab, filter or search.' : 'Orders placed by buyers on your listings appear here.'} />
        </div>
      ) : (
        <ul className="space-y-3">
          {view.rows.map((o) => {
            const home = isHome(o);
            const FIcon = home ? Truck : Store;
            return (
              <li key={o.id} className="flex flex-col gap-3 rounded-xl border border-pt-line bg-white p-3.5 lg:flex-row lg:items-center lg:gap-5">
                <div className="flex min-w-0 items-center gap-3 lg:w-[34%]">
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-pt-line bg-pt-page">
                    {o.productImage ? (
                      // eslint-disable-next-line @next/next/no-img-element -- hosted listing photo
                      <img src={o.productImage} alt="" className="h-full w-full object-contain p-1" />
                    ) : (
                      <Package className="h-6 w-6 text-pt-primary/50" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold text-pt-primary">#{String(o.orderNumber || String(o.id).slice(0, 8)).replace(/^#+/, '')}</span>
                    <span className="flex items-center gap-1 text-[12.5px] text-pt-muted"><Calendar className="h-3.5 w-3.5" aria-hidden="true" />{fmtDateTime(o.createdAt)}</span>
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-pt-ink">{o.productTitle || 'Product'}</p>
                  <p className="text-[13px] text-pt-muted">Qty {o.quantity}{o.customerName ? ` • ${o.customerName}` : ''}</p>
                </div>
                <span className={cx('inline-flex w-fit items-center gap-1.5 rounded-xl px-3 py-1.5 text-[13px] font-bold', home ? 'bg-[#E0F2FE] text-[#0369A1]' : 'bg-pt-success-bg text-pt-success')}>
                  <FIcon className="h-4 w-4" aria-hidden="true" />
                  {fulfilmentLabel(o)}
                </span>
                <span className="text-[18px] font-semibold text-pt-ink lg:w-28 lg:text-right">{rupees(o.totalAmount)}</span>
                <span className="lg:w-36 lg:text-center"><StatusBadge map={SELL_ORDER_STATUS} status={o.status} /></span>
                <Link href={`/shop-home/sell/orders/view?id=${encodeURIComponent(o.id)}`} className="inline-flex items-center justify-center gap-2 rounded-xl bg-pt-primary px-4 py-2.5 text-[14px] font-bold text-white hover:bg-pt-primary-hover">
                  {String(o.status).toUpperCase() === 'PLACED' ? 'View Order' : home && ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY'].includes(String(o.status).toUpperCase()) ? 'Track Order' : 'View Details'}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {view.total ? (
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="text-sm text-pt-muted">Showing {view.from} – {view.to} of {view.total} orders</p>
          {view.totalPages > 1 ? (
            <div className="flex gap-1.5">
              {Array.from({ length: view.totalPages }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" onClick={() => setPage(n)} aria-current={n === view.page ? 'page' : undefined} className={cx('h-10 min-w-[2.5rem] rounded-xl border px-2 text-sm font-semibold', n === view.page ? 'border-pt-primary bg-pt-primary text-white' : 'border-pt-line bg-white')}>{n}</button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
