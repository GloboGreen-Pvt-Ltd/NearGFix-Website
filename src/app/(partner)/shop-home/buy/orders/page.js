'use client';

/**
 * /shop-home/buy/orders/ — Purchase orders (customer devices this shop is buying).
 * GET /sell-orders/shop-purchases (owner roles only; no server paging or filters —
 * newest 300), so tabs, counts, search, fulfilment filter and paging run here.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { useSearchParams } from '@/lib/portalNavigation';
import { ArrowRight, Calendar, ClipboardCheck, Download, Filter, MapPin, Package, RefreshCw, Search, Store, Truck } from 'lucide-react';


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

export default function PurchaseOrdersPage() {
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
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E5F3F5] text-[#035C6C]"><ClipboardCheck className="h-7 w-7" aria-hidden="true" /></span>
          <div>
            <h1 className="text-[26px] font-extrabold text-[#111111] sm:text-[30px]">Purchase Orders</h1>
            <p className="text-[14px] text-[#475467]">Devices customers agreed to sell to your shop.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={load} disabled={loading} aria-label="Refresh purchase orders" className="flex h-11 w-11 items-center justify-center rounded-full border border-[#E5E7EB] bg-white hover:bg-[#F3F3F3] disabled:opacity-50"><RefreshCw className={cx('h-5 w-5', loading && 'animate-spin')} /></button>
          <button type="button" onClick={exportCsv} disabled={!shown.length} className="inline-flex h-11 items-center gap-2 rounded-full border border-[#E5E7EB] bg-white px-5 text-[14px] font-bold text-[#111111] hover:bg-[#F3F3F3] disabled:opacity-50"><Download className="h-4 w-4" />Export</button>
        </div>
      </div>
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Purchase status">
        {PURCHASE_TAB_BAR.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={cx('shrink-0 rounded-full border px-5 py-2 text-[14px] font-bold transition', tab === t.key ? 'border-[#035C6C] bg-[#035C6C] text-white' : 'border-[#E5E7EB] bg-white text-[#111111] hover:bg-[#F3F3F3]')}>
            {t.label} ({rows ? counts[t.key] : '…'})
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <label className="flex h-11 flex-1 items-center gap-2 rounded-full border border-[#ECECEC] bg-white px-4 focus-within:border-[#035C6C]">
          <Search className="h-4 w-4 text-[#98A2B3]" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search order no., device, customer or pickup person..." aria-label="Search purchase orders" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#98A2B3]" />
        </label>
        <label className="flex h-11 items-center gap-2 rounded-full border border-[#E5E7EB] bg-white pl-4 pr-2 sm:w-56">
          <MapPin className="h-4 w-4 shrink-0 text-[#475467]" aria-hidden="true" />
          <select value={fil} onChange={(e) => setFil(e.target.value)} aria-label="Collection method" className="min-w-0 flex-1 bg-transparent text-[14px] font-semibold outline-none">
            <option value="ALL">All Collection</option>
            <option value="PICKUP">Doorstep Pickup</option>
            <option value="SHOP_VISIT">Shop Visit</option>
          </select>
        </label>
        <button type="button" aria-pressed={Boolean(stage)} title="Pending inspection & payment" onClick={() => setStage((s) => (s ? '' : 'SHOP'))} className={cx('inline-flex h-11 items-center justify-center gap-2 rounded-full border px-5 text-[14px] font-bold', stage ? 'border-[#035C6C] bg-[#E5F3F5] text-[#035C6C]' : 'border-[#E5E7EB] bg-white text-[#111111]')}><Filter className="h-4 w-4" />Filters{stage ? ' · Pending' : ''}</button>
      </div>

      {rows === null ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-2xl border border-[#ECECEC] bg-[#F8F8F8]" />)}</div>
      ) : !view.total ? (
        <div className="rounded-3xl border border-[#ECECEC] bg-[#F8F8F8]"><EmptyState icon={ClipboardCheck} title="No purchase orders here" description="When a customer accepts your quote, the purchase appears here." /></div>
      ) : (
        <ul className="space-y-2.5">
          {view.rows.map((p) => {
            const visit = p.fulfilment === 'SHOP_VISIT';
            return (
              <li key={p.id} className="flex flex-col gap-3 rounded-xl border border-[#E5E7EB] bg-white px-4 py-3 lg:flex-row lg:items-center lg:gap-5">
                <div className="flex min-w-0 items-center gap-3 lg:w-[24%] lg:border-r lg:border-[#E5E7EB] lg:pr-4">
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#ECECEC] bg-[#F8F8F8]">
                    {p.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- order photo
                      <img src={p.imageUrl} alt="" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} className="h-full w-full object-cover" />
                    ) : <ClipboardCheck className="h-6 w-6 text-[#035C6C]/60" aria-hidden="true" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-extrabold text-[#035C6C]">#{String(p.orderNumber || String(p.id).slice(0, 8)).replace(/^#+/, '')}</span>
                    <span className="flex items-center gap-1 text-[12.5px] text-[#475467]"><Calendar className="h-3.5 w-3.5" />{fmtDateTime(p.createdAt)}</span>
                  </span>
                </div>
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex h-14 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#F8F8F8]">
                    {p.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- device photo
                      <img src={p.imageUrl} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextSibling.style.display = 'block'; }} className="h-full w-full object-contain" />
                    ) : null}
                    <Package className="h-5 w-5 text-[#035C6C]/50" style={{ display: p.imageUrl ? 'none' : 'block' }} aria-hidden="true" />
                  </span>
                  <span className="block min-w-0 flex-1">
                  <p className="truncate text-[15px] font-extrabold text-[#111111]">{p.productName || p.modelName || 'Device'}</p>
                  <p className="text-[13px] text-[#475467]">{[p.storage, p.color, p.condition].filter(Boolean).join(' • ') || '—'}</p>
                  </span>
                </div>
                <span className={cx('inline-flex w-fit items-center gap-1.5 rounded-xl px-3 py-1.5 text-[13px] font-bold', visit ? 'bg-[#E3F6EA] text-[#15803D]' : 'bg-[#E0F2FE] text-[#0369A1]')}>
                  {visit ? <Store className="h-4 w-4" /> : <Truck className="h-4 w-4" />}{FULFILMENT[visit ? 'SHOP_VISIT' : 'PICKUP'].short}
                </span>
                <span className="text-[18px] font-extrabold text-[#111111] lg:w-28 lg:text-right">{rupees(p.amount)}</span>
                <span className="lg:w-40 lg:text-center"><StatusBadge map={PURCHASE_STATUS} status={p.status} /></span>
                <Link href={`/shop-home/buy/orders/view?id=${encodeURIComponent(p.id)}`} className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#035C6C] px-6 text-[14px] font-bold text-white hover:bg-[#024A57]">
                  View Order<ArrowRight className="h-4 w-4" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {view.total ? (
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="text-sm text-[#475467]">Showing {view.from} – {view.to} of {view.total} orders</p>
          {view.totalPages > 1 ? <div className="flex gap-1.5">{Array.from({ length: view.totalPages }, (_, i) => i + 1).map((n) => <button key={n} type="button" onClick={() => setPage(n)} aria-current={n === view.page ? 'page' : undefined} className={cx('h-10 min-w-[2.5rem] rounded-xl border px-2 text-sm font-semibold', n === view.page ? 'border-[#035C6C] bg-[#035C6C] text-white' : 'border-[#ECECEC] bg-white')}>{n}</button>)}</div> : null}
        </div>
      ) : null}
    </div>
  );
}
