'use client';

/**
 * /shop-home/sell/orders/ — Buyer Orders (Partner app SellBuyOrdersScreen).
 * GET /shop/buy-orders returns every order for the shop (no server paging or
 * filters), so counts, tabs, search, the fulfilment filter and pagination are
 * computed here from that one list. Tabs map to real statuses (lib/sellOrders.js).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { useSearchParams } from '@/lib/portalNavigation';
import { ArrowRight, Calendar, CheckCircle2, Clock, ClipboardList, Package, RefreshCw, Search, ShoppingCart, SlidersHorizontal, Store, Truck, Archive } from 'lucide-react';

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
const STATS = [
  { key: 'NEW', label: 'New Orders', icon: ShoppingCart, card: 'from-[#FFF1E0] to-[#FFF8F0]', dot: 'bg-[#F59E0B]', ghost: ShoppingCart },
  { key: 'PROGRESS', label: 'In Progress', icon: Clock, card: 'from-[#E0F2FE] to-[#F0F9FF]', dot: 'bg-[#0EA5E9]', ghost: Truck },
  { key: 'DONE', label: 'Completed', icon: CheckCircle2, card: 'from-[#E3F6EA] to-[#F3FBF6]', dot: 'bg-[#16A34A]', ghost: CheckCircle2 },
  { key: 'CLOSED', label: 'Closed', icon: Package, card: 'from-[#F3F3F3] to-[#F8F8F8]', dot: 'bg-[#98A2B3]', ghost: Archive },
];
const FILTERS = [
  { key: 'ALL', label: 'All fulfilment' },
  { key: 'HOME_DELIVERY', label: 'Home Delivery' },
  { key: 'VISIT_SHOP', label: 'Visit Shop & Buy' },
];

export default function BuyerOrdersPage() {
  const params = useSearchParams();
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');
  const [legacy, setLegacy] = useState(false);
  const [tab, setTab] = useState(() => String(params?.get('tab') || 'NEW').toUpperCase());
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState(() => {
    const f = String(params?.get('fulfilment') || 'ALL').toUpperCase();
    return ['HOME_DELIVERY', 'VISIT_SHOP'].includes(f) ? f : 'ALL';
  });
  const [showFilters, setShowFilters] = useState(false);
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
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E5F3F5] text-[#035C6C]">
            <ClipboardList className="h-7 w-7" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-[26px] font-extrabold text-[#111111] sm:text-[30px]">Buyer Orders</h1>
            <p className="text-[14px] text-[#475467]">Manage customer orders and deliveries.</p>
          </div>
        </div>
        <div className="flex gap-2">
        <Link href="/shop-home/sell/assign" className="inline-flex items-center gap-2 rounded-2xl border border-[#035C6C] px-4 text-[14px] font-bold text-[#035C6C] hover:bg-[#E5F3F5]"><Truck className="h-4 w-4" aria-hidden="true" />Assign Pickup</Link>
        <button type="button" onClick={load} disabled={loading} aria-label="Refresh orders" className="rounded-2xl border border-[#ECECEC] bg-white p-3 text-[#111111] hover:bg-[#F3F3F3] disabled:opacity-50">
          <RefreshCw className={cx('h-5 w-5', loading && 'animate-spin')} />
        </button>
        </div>
      </div>

      {legacy ? (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Buyer orders need the latest NearGFix marketplace server. Your server is on an older version, so orders can’t be shown until it is updated.
        </p>
      ) : null}
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {STATS.map((s) => {
          const Icon = s.icon;
          const Ghost = s.ghost;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => setTab(s.key)}
              aria-pressed={tab === s.key}
              className={cx('relative overflow-hidden rounded-2xl border bg-gradient-to-r p-4 text-left transition hover:-translate-y-0.5 sm:p-5', s.card, tab === s.key ? 'border-[#035C6C]/40 ring-2 ring-[#035C6C]/15' : 'border-[#ECECEC]')}
            >
              <span className="flex items-start gap-3">
                <span className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white', s.dot)}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-[14px] font-bold text-[#111111]">{s.label}</span>
                  <span className="block text-[28px] font-extrabold leading-tight text-[#111111]">{orders ? counts[s.key] : '—'}</span>
                </span>
              </span>
              <Ghost className="pointer-events-none absolute -bottom-2 right-3 h-16 w-16 text-black/[0.06]" aria-hidden="true" />
            </button>
          );
        })}
      </div>

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Order status">
        {ORDER_TAB_BAR.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cx('shrink-0 rounded-2xl border px-5 py-2.5 text-[14px] transition', tab === t.key ? 'border-[#035C6C] bg-[#035C6C] font-bold text-white' : 'border-[#ECECEC] bg-white font-semibold text-[#111111] hover:bg-[#F3F3F3]')}
          >
            {t.label} ({orders ? counts[t.key] : '…'})
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row">
        <label className="flex h-11 flex-1 items-center gap-2 rounded-full border border-[#ECECEC] bg-white px-4 focus-within:border-[#035C6C]">
          <Search className="h-4 w-4 shrink-0 text-[#98A2B3]" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search order ID, customer, product..." aria-label="Search orders" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#98A2B3]" />
        </label>
        <div className="relative">
          <button type="button" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[#ECECEC] bg-white px-5 text-[14px] font-bold text-[#111111] hover:bg-[#F3F3F3]">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            Filters{filter !== 'ALL' ? ' · 1' : ''}
          </button>
          {showFilters ? (
            <div className="absolute right-0 z-20 mt-1 w-56 rounded-2xl border border-[#ECECEC] bg-white p-1.5 shadow-[0_12px_32px_rgba(16,24,40,0.12)]">
              {FILTERS.map((f) => (
                <button key={f.key} type="button" onClick={() => { setFilter(f.key); setShowFilters(false); }} className={cx('flex w-full rounded-xl px-3 py-2 text-left text-[13.5px] hover:bg-[#F3F3F3]', filter === f.key ? 'font-bold text-[#035C6C]' : 'text-[#111111]')}>
                  {f.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {orders === null ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-2xl border border-[#ECECEC] bg-[#F8F8F8]" />)}</div>
      ) : !view.total ? (
        <div className="rounded-3xl border border-[#ECECEC] bg-[#F8F8F8]">
          <EmptyState icon={ClipboardList} title={all.length ? 'No orders here' : 'No buyer orders yet'} description={all.length ? 'Try another tab, filter or search.' : 'Orders placed by buyers on your listings appear here.'} />
        </div>
      ) : (
        <ul className="space-y-3">
          {view.rows.map((o) => {
            const home = isHome(o);
            const FIcon = home ? Truck : Store;
            return (
              <li key={o.id} className="flex flex-col gap-3 rounded-2xl border border-[#ECECEC] bg-white p-3.5 lg:flex-row lg:items-center lg:gap-5">
                <div className="flex min-w-0 items-center gap-3 lg:w-[34%]">
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#ECECEC] bg-[#F8F8F8]">
                    {o.productImage ? (
                      // eslint-disable-next-line @next/next/no-img-element -- hosted listing photo
                      <img src={o.productImage} alt="" className="h-full w-full object-contain p-1" />
                    ) : (
                      <Package className="h-6 w-6 text-[#035C6C]/50" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-extrabold text-[#035C6C]">#{String(o.orderNumber || String(o.id).slice(0, 8)).replace(/^#+/, '')}</span>
                    <span className="flex items-center gap-1 text-[12.5px] text-[#475467]"><Calendar className="h-3.5 w-3.5" aria-hidden="true" />{fmtDateTime(o.createdAt)}</span>
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-extrabold text-[#111111]">{o.productTitle || 'Product'}</p>
                  <p className="text-[13px] text-[#475467]">Qty {o.quantity}{o.customerName ? ` • ${o.customerName}` : ''}</p>
                </div>
                <span className={cx('inline-flex w-fit items-center gap-1.5 rounded-xl px-3 py-1.5 text-[13px] font-bold', home ? 'bg-[#E0F2FE] text-[#0369A1]' : 'bg-[#E3F6EA] text-[#15803D]')}>
                  <FIcon className="h-4 w-4" aria-hidden="true" />
                  {fulfilmentLabel(o)}
                </span>
                <span className="text-[18px] font-extrabold text-[#111111] lg:w-28 lg:text-right">{rupees(o.totalAmount)}</span>
                <span className="lg:w-36 lg:text-center"><StatusBadge map={SELL_ORDER_STATUS} status={o.status} /></span>
                <Link href={`/shop-home/sell/orders/view?id=${encodeURIComponent(o.id)}`} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#035C6C] px-4 py-2.5 text-[14px] font-bold text-white hover:bg-[#024A57]">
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
          <p className="text-sm text-[#475467]">Showing {view.from} – {view.to} of {view.total} orders</p>
          {view.totalPages > 1 ? (
            <div className="flex gap-1.5">
              {Array.from({ length: view.totalPages }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" onClick={() => setPage(n)} aria-current={n === view.page ? 'page' : undefined} className={cx('h-10 min-w-[2.5rem] rounded-xl border px-2 text-sm font-semibold', n === view.page ? 'border-[#035C6C] bg-[#035C6C] text-white' : 'border-[#ECECEC] bg-white')}>{n}</button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
