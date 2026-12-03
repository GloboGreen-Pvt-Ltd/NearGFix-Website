'use client';

/**
 * /shop-home/sell/assign/ — Assign Pickup / delivery management (Partner app
 * SellBuyAssignListScreen). Home-delivery buyer orders from GET /shop/buy-orders,
 * tabs All · Ready · Assigned · Accepted · Delivered. "Assign" / "Reassign" opens the
 * order with its assign dialog (server checks shop membership and attendance).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { useSearchParams } from '@/lib/portalNavigation';
import { ClipboardList, Package, RefreshCw, Search, Truck, UserCheck } from 'lucide-react';

import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import StatusBadge from '@/components/shop-dashboard/StatusBadge';
import { BTN_OUTLINE, rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { asList, buySellErrorMessage, detectSellApiMode, sellApi } from '@/lib/buySellApi';
import { SELL_ORDER_STATUS } from '@/lib/buySellStatus';
import { ASSIGN_TABS, assignCounts, fmtDateTime, inAssignTab, orderActions, searchOrders } from '@/lib/sellOrders';

export default function AssignPickupPage() {
  const params = useSearchParams();
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(() => {
    const t = String(params?.get('tab') || 'READY').toUpperCase();
    return ASSIGN_TABS.some((x) => x.key === t) ? t : 'READY';
  });
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      if ((await detectSellApiMode()) !== 'v2') {
        setOrders([]);
        setError('Delivery management needs the latest NearGFix marketplace server.');
        return;
      }
      setOrders(asList(await sellApi.listOrders()));
    } catch (err) {
      setOrders((o) => o ?? []);
      setError(buySellErrorMessage(err, 'Could not load deliveries.'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => assignCounts(orders || []), [orders]);
  const rows = useMemo(() => searchOrders((orders || []).filter((o) => inAssignTab(o, tab)), q), [orders, tab, q]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E5F3F5] text-[#035C6C]"><Truck className="h-7 w-7" aria-hidden="true" /></span>
          <div>
            <h1 className="text-[26px] font-extrabold text-[#111111] sm:text-[30px]">Assign Pickup</h1>
            <p className="text-[14px] text-[#475467]">Home deliveries — assign an employee, track pickup and delivery.</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Link href="/shop-home/sell/orders" className={BTN_OUTLINE}><ClipboardList className="h-4 w-4" />Buyer Orders</Link>
          <button type="button" onClick={load} disabled={loading} aria-label="Refresh deliveries" className={BTN_OUTLINE}><RefreshCw className={cx('h-4 w-4', loading && 'animate-spin')} /></button>
        </div>
      </div>
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Delivery status">
        {ASSIGN_TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={cx('shrink-0 rounded-2xl border px-5 py-2.5 text-[14px] transition', tab === t.key ? 'border-[#035C6C] bg-[#035C6C] font-bold text-white' : 'border-[#ECECEC] bg-white font-semibold text-[#111111] hover:bg-[#F3F3F3]')}>
            {t.label} ({orders ? counts[t.key] : '…'})
          </button>
        ))}
      </div>
      <label className="flex h-11 items-center gap-2 rounded-full border border-[#ECECEC] bg-white px-4 focus-within:border-[#035C6C]">
        <Search className="h-4 w-4 text-[#98A2B3]" aria-hidden="true" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search order ID, product, customer..." aria-label="Search deliveries" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#98A2B3]" />
      </label>

      {orders === null ? (
        <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-2xl border border-[#ECECEC] bg-[#F8F8F8]" />)}</div>
      ) : !rows.length ? (
        <div className="rounded-3xl border border-[#ECECEC] bg-[#F8F8F8]"><EmptyState icon={Truck} title="Nothing here" description={tab === 'READY' ? 'Confirmed home-delivery orders waiting for an employee appear here.' : 'No deliveries in this stage.'} /></div>
      ) : (
        <ul className="space-y-3">
          {rows.map((o) => {
            const a = orderActions(o);
            return (
              <li key={o.id} className="flex flex-col gap-3 rounded-2xl border border-[#ECECEC] bg-white p-3.5 lg:flex-row lg:items-center lg:gap-5">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#ECECEC] bg-[#F8F8F8]">
                  {o.productImage ? (
                    // eslint-disable-next-line @next/next/no-img-element -- hosted listing photo
                    <img src={o.productImage} alt="" className="h-full w-full object-contain p-1" />
                  ) : <Package className="h-6 w-6 text-[#035C6C]/50" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-extrabold text-[#035C6C]">#{String(o.orderNumber || String(o.id).slice(0, 8)).replace(/^#+/, '')}</span>
                  <span className="block truncate text-[15px] font-bold text-[#111111]">{o.productTitle || 'Product'} · Qty {o.quantity}</span>
                  <span className="block truncate text-[12.5px] text-[#475467]">{o.deliveryAddress || '—'} · {fmtDateTime(o.createdAt)}</span>
                </span>
                <span className="text-[16px] font-extrabold text-[#111111]">{rupees(o.totalAmount)}</span>
                <StatusBadge map={SELL_ORDER_STATUS} status={o.status} />
                <span className="text-[12.5px] font-semibold text-[#475467]">{o.assignedStaffUserId ? 'Employee assigned' : 'Not assigned'}</span>
                <Link href={`/shop-home/sell/orders/view?id=${encodeURIComponent(o.id)}${a.assign ? '&assign=1' : ''}`} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#035C6C] px-4 py-2.5 text-[14px] font-bold text-white hover:bg-[#024A57]">
                  {a.assign ? <><UserCheck className="h-4 w-4" />{o.assignedStaffUserId ? 'Reassign' : 'Assign'}</> : 'Track'}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
