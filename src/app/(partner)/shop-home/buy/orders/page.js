'use client';

/**
 * /shop-home/buy/orders/ — Purchase orders (customer devices this shop is buying).
 * GET /sell-orders/shop-purchases (owner roles only; no server paging or filters —
 * newest 300), so tabs, counts, search, fulfilment filter and paging run here.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { useRouter, useSearchParams } from '@/lib/portalNavigation';
import { Activity, ArrowRight, Calendar, CheckCircle2, ClipboardCheck, Clock, Download, Filter, Inbox, MapPin, Package, RefreshCw, Search, Store, Truck, XCircle } from 'lucide-react';
import { Button, IconButton, Input, ListHeader, Select, StatusTabs } from '@/components/shop-dashboard/pt';


import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import StatusBadge from '@/components/shop-dashboard/StatusBadge';
import { rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { buyApi, buySellErrorMessage } from '@/lib/buySellApi';
import { PURCHASE_STATUS } from '@/lib/buySellStatus';
import { FULFILMENT, PURCHASE_TAB_BAR, inPurchaseTab, purchaseCounts, searchPurchases } from '@/lib/buyLeads';
import { PENDING_INSPECTION_PAYMENT } from '@/lib/bizStats';
import { paginate } from '@/lib/listingRules';
import { fmtDateTime } from '@/lib/sellOrders';

const TAB_ICONS = { ACTIVE: Activity, NEW: Inbox, PROGRESS: Clock, DONE: CheckCircle2, CLOSED: XCircle };

export default function PurchaseOrdersPage() {
  const router = useRouter();
  const params = useSearchParams();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(() => String(params?.get('tab') || 'NEW').toUpperCase());
  const [q, setQ] = useState('');
  const [fil, setFil] = useState('ALL');
  // ?stage=SHOP (dashboard "Pending Inspection & Payment"): received devices still to inspect, price or pay.
  const [stage, setStage] = useState(() => (String(params?.get('stage') || '').toUpperCase() === 'SHOP' ? 'SHOP' : ''));
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const res = await buyApi.listPurchases();
      setRows(Array.isArray(res) ? res : []);
    } catch (err) {
      setRows((r) => r ?? []);
      setError(err?.status === 403 ? 'Only the shop owner account can manage purchase orders. Sign in as the owner to continue.' : buySellErrorMessage(err, 'Could not load purchase orders.'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => setPage(1), [tab, q, fil]);

  const all = useMemo(() => rows || [], [rows]);
  const counts = useMemo(() => ({ ...purchaseCounts(all), ACTIVE: all.filter((p) => inPurchaseTab(p, 'ACTIVE')).length }), [all]);
  const shown = useMemo(
    () => searchPurchases(all, q).filter((p) => inPurchaseTab(p, tab) && (fil === 'ALL' || p.fulfilment === fil) && (!stage || PENDING_INSPECTION_PAYMENT.includes(String(p.status).toUpperCase()))),
    [all, q, tab, fil, stage],
  );
  const view = paginate(shown, page, 10);
  function exportCsv() {
    const esc = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`;
    const lines = [['Order No', 'Date', 'Device', 'Storage', 'Colour', 'Condition', 'Collection', 'Amount', 'Status'].join(',')].concat(shown.map((p) => [
      String(p.orderNumber || p.id).replace(/^#+/, ''), p.createdAt, p.productName || p.modelName, p.storage, p.color, p.condition,
      p.fulfilment === 'SHOP_VISIT' ? 'Shop Visit' : 'Doorstep Pickup', p.amount, PURCHASE_STATUS[String(p.status).toUpperCase()]?.label || p.status,
    ].map(esc).join(',')));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    a.download = `purchase-orders-${tab.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="space-y-4">
      <ListHeader
        icon={ClipboardCheck}
        title="Purchase Orders"
        subtitle="Devices customers agreed to sell to your shop."
        onBack={() => router.back()}
        actions={<>
          <IconButton icon={RefreshCw} label="Refresh purchase orders" onClick={load} disabled={loading} className={loading ? "[&_svg]:animate-spin" : undefined} />
          <Button variant="outline" icon={Download} onClick={exportCsv} disabled={!shown.length}>Export</Button>
        </>}
      />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <StatusTabs ariaLabel="Purchase status" items={PURCHASE_TAB_BAR.map((t) => ({ key: t.key, label: t.label, icon: TAB_ICONS[t.key] }))} value={tab} onChange={setTab} counts={counts} loading={!rows} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#98A2B3]" aria-hidden="true" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search order no., device, customer or pickup person..." aria-label="Search purchase orders" className="pl-9" />
        </div>
        <Select value={fil} onChange={(e) => setFil(e.target.value)} aria-label="Collection method" className="sm:w-56">
          <option value="ALL">All Collection</option>
          <option value="PICKUP">Doorstep Pickup</option>
          <option value="SHOP_VISIT">Shop Visit</option>
        </Select>
        <Button variant={stage ? "secondary" : "outline"} icon={Filter} aria-pressed={Boolean(stage)} title="Pending inspection & payment" onClick={() => setStage((s) => (s ? "" : "SHOP"))}>Filters{stage ? " · Pending" : ""}</Button>
      </div>

      {rows === null ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-xl border border-pt-line bg-pt-page" />)}</div>
      ) : !view.total ? (
        <div className="rounded-xl border border-pt-line bg-pt-page"><EmptyState icon={ClipboardCheck} title="No purchase orders here" description="When a customer accepts your quote, the purchase appears here." /></div>
      ) : (
        <ul className="space-y-2.5">
          {view.rows.map((p) => {
            const visit = p.fulfilment === 'SHOP_VISIT';
            return (
              <li key={p.id} className="flex flex-col gap-3 rounded-xl border border-pt-line bg-white px-4 py-3 lg:flex-row lg:items-center lg:gap-5">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex h-14 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-pt-page">
                    {p.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- device photo
                      <img src={p.imageUrl} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextSibling.style.display = 'block'; }} className="h-full w-full object-contain" />
                    ) : null}
                    <Package className="h-5 w-5 text-pt-primary/50" style={{ display: p.imageUrl ? 'none' : 'block' }} aria-hidden="true" />
                  </span>
                  <span className="block min-w-0 flex-1">
                  <p className="truncate text-pt-card font-semibold text-pt-ink">{p.productName || p.modelName || 'Device'}</p>
                  <p className="text-pt-label text-pt-muted">{[p.storage, p.color, p.condition].filter(Boolean).join(' • ') || '—'}</p>
                  </span>
                </div>
                <span className={cx('inline-flex w-fit items-center gap-1.5 rounded-xl px-3 py-1.5 text-pt-label font-bold', visit ? 'bg-pt-success-bg text-pt-success' : 'bg-[#E0F2FE] text-[#0369A1]')}>
                  {visit ? <Store className="h-4 w-4" /> : <Truck className="h-4 w-4" />}{FULFILMENT[visit ? 'SHOP_VISIT' : 'PICKUP'].short}
                </span>
                <span className="text-pt-section font-semibold text-pt-ink lg:w-28 lg:text-right">{rupees(p.amount)}</span>
                <span className="lg:w-40 lg:text-center"><StatusBadge map={PURCHASE_STATUS} status={p.status} /></span>
                <Link href={`/shop-home/buy/orders/view?id=${encodeURIComponent(p.id)}`} className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-pt-primary px-6 text-pt-body font-bold text-white hover:bg-pt-primary-hover">
                  View Order<ArrowRight className="h-4 w-4" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {view.total ? (
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="text-sm text-pt-muted">Showing {view.from} – {view.to} of {view.total} orders</p>
          {view.totalPages > 1 ? <div className="flex gap-1.5">{Array.from({ length: view.totalPages }, (_, i) => i + 1).map((n) => <button key={n} type="button" onClick={() => setPage(n)} aria-current={n === view.page ? 'page' : undefined} className={cx('h-10 min-w-[2.5rem] rounded-xl border px-2 text-sm font-semibold', n === view.page ? 'border-pt-primary bg-pt-primary text-white' : 'border-pt-line bg-white')}>{n}</button>)}</div> : null}
        </div>
      ) : null}
    </div>
  );
}
