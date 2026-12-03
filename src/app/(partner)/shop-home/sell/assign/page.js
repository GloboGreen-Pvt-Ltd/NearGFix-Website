'use client';

/**
 * /shop-home/sell/assign/ — Assign Pickup / delivery management (Partner app
 * SellBuyAssignListScreen). Home-delivery buyer orders from GET /shop/buy-orders,
 * tabs All · Ready · Assigned · Accepted · Delivered. "Assign" / "Reassign" opens the
 * order with its assign dialog (server checks shop membership and attendance).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { useRouter, useSearchParams } from '@/lib/portalNavigation';
import { CheckCircle2, ClipboardList, Clock, List, Package, PackageCheck, RefreshCw, Search, Truck, UserCheck } from 'lucide-react';
import { IconButton, Input, ListHeader, StatusTabs, buttonClass } from '@/components/shop-dashboard/pt';

import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import StatusBadge from '@/components/shop-dashboard/StatusBadge';
import { rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { asList, buySellErrorMessage, detectSellApiMode, sellApi } from '@/lib/buySellApi';
import { SELL_ORDER_STATUS } from '@/lib/buySellStatus';
import { ASSIGN_TABS, assignCounts, fmtDateTime, inAssignTab, orderActions, searchOrders } from '@/lib/sellOrders';

const TAB_ICONS = { ALL: List, READY: Clock, ASSIGNED: UserCheck, ACCEPTED: CheckCircle2, DELIVERED: PackageCheck };

export default function AssignPickupPage() {
  const params = useSearchParams();
  const router = useRouter();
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
    <div className="space-y-4">
      <ListHeader
        icon={Truck}
        title="Assign Pickup"
        subtitle="Home deliveries — assign an employee, track pickup and delivery."
        onBack={() => router.back()}
        actions={<>
          <Link href="/shop-home/sell/orders" className={buttonClass({ variant: "outline" })}><ClipboardList className="h-4 w-4" aria-hidden="true" />Buyer Orders</Link>
          <IconButton icon={RefreshCw} label="Refresh deliveries" onClick={load} disabled={loading} className={loading ? "[&_svg]:animate-spin" : undefined} />
        </>}
      />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <StatusTabs ariaLabel="Delivery status" items={ASSIGN_TABS.map((t) => ({ key: t.key, label: t.label, icon: TAB_ICONS[t.key] }))} value={tab} onChange={setTab} counts={counts} loading={!orders} />
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#98A2B3]" aria-hidden="true" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search order ID, product, customer..." aria-label="Search deliveries" className="pl-9" />
      </div>

      {orders === null ? (
        <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-xl border border-pt-line bg-pt-page" />)}</div>
      ) : !rows.length ? (
        <div className="rounded-xl border border-pt-line bg-pt-page"><EmptyState icon={Truck} title="Nothing here" description={tab === 'READY' ? 'Confirmed home-delivery orders waiting for an employee appear here.' : 'No deliveries in this stage.'} /></div>
      ) : (
        <ul className="space-y-3">
          {rows.map((o) => {
            const a = orderActions(o);
            return (
              <li key={o.id} className="flex flex-col gap-3 rounded-xl border border-pt-line bg-white p-3.5 lg:flex-row lg:items-center lg:gap-5">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-pt-line bg-pt-page">
                  {o.productImage ? (
                    // eslint-disable-next-line @next/next/no-img-element -- hosted listing photo
                    <img src={o.productImage} alt="" className="h-full w-full object-contain p-1" />
                  ) : <Package className="h-6 w-6 text-pt-primary/50" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold text-pt-primary">#{String(o.orderNumber || String(o.id).slice(0, 8)).replace(/^#+/, '')}</span>
                  <span className="block truncate text-[15px] font-bold text-pt-ink">{o.productTitle || 'Product'} · Qty {o.quantity}</span>
                  <span className="block truncate text-[12.5px] text-pt-muted">{o.deliveryAddress || '—'} · {fmtDateTime(o.createdAt)}</span>
                </span>
                <span className="text-[16px] font-semibold text-pt-ink">{rupees(o.totalAmount)}</span>
                <StatusBadge map={SELL_ORDER_STATUS} status={o.status} />
                <span className="text-[12.5px] font-semibold text-pt-muted">{o.assignedStaffUserId ? 'Employee assigned' : 'Not assigned'}</span>
                <Link href={`/shop-home/sell/orders/view?id=${encodeURIComponent(o.id)}${a.assign ? '&assign=1' : ''}`} className="inline-flex items-center justify-center gap-2 rounded-xl bg-pt-primary px-4 py-2.5 text-[14px] font-bold text-white hover:bg-pt-primary-hover">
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
