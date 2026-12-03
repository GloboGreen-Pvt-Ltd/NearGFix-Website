'use client';

/**
 * /shop-home/buy/inventory/ — devices bought from customers (GET /sell-orders/shop-purchases/inventory:
 * [{id, sku, name, category, quantity, unitPrice}], owner roles, newest 500 by name).
 * Rows are linked back to their purchase by SKU (BUY-<orderNumber>).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { Boxes, IndianRupee, RefreshCw, Search } from 'lucide-react';
import BuyStatCards from '@/components/shop-dashboard/BuyStatCards';


import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { buyApi, buySellErrorMessage } from '@/lib/buySellApi';
import { paginate } from '@/lib/listingRules';

export default function PurchaseInventoryPage() {
  const [rows, setRows] = useState(null);
  const [orders, setOrders] = useState(new Map());
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const [inv, ps] = await Promise.all([buyApi.inventory(), buyApi.listPurchases().catch(() => [])]);
      setRows(Array.isArray(inv) ? inv : []);
      setOrders(new Map((Array.isArray(ps) ? ps : []).filter((x) => x.orderNumber).map((x) => [`BUY-${x.orderNumber}`, x.id])));
    } catch (err) {
      setRows((r) => r ?? []);
      setError(err?.status === 403 ? 'Only the shop owner account can view purchase inventory.' : buySellErrorMessage(err, 'Could not load inventory.'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => setPage(1), [q]);

  const shown = useMemo(() => (rows || []).filter((r) => !q.trim() || [r.name, r.sku, r.category].some((v) => String(v || '').toLowerCase().includes(q.trim().toLowerCase()))), [rows, q]);
  const view = paginate(shown, page, 20);
  const total = (rows || []).reduce((s, r) => s + (Number(r.unitPrice) || 0) * (Number(r.quantity) || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E5F3F5] text-[#035C6C]"><Boxes className="h-7 w-7" aria-hidden="true" /></span>
          <div>
            <h1 className="text-[26px] font-extrabold text-[#111111] sm:text-[30px]">Purchased Inventory</h1>
            <p className="text-[14px] text-[#475467]">Devices bought from customers and added to stock.</p>
          </div>
        </div>
        <button type="button" onClick={load} disabled={loading} aria-label="Refresh inventory" className="rounded-2xl border border-[#ECECEC] bg-white p-3 hover:bg-[#F3F3F3] disabled:opacity-50"><RefreshCw className={cx('h-5 w-5', loading && 'animate-spin')} /></button>
      </div>
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {rows?.length ? <BuyStatCards items={[{ key: "n", label: "Total Items", value: rows.length, Icon: Boxes }, { key: "v", label: "Total Value", value: rupees(total), Icon: IndianRupee, tone: "green" }]} /> : null}
      <label className="flex h-11 items-center gap-2 rounded-full border border-[#ECECEC] bg-white px-4 focus-within:border-[#035C6C]">
        <Search className="h-4 w-4 text-[#98A2B3]" aria-hidden="true" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search device, IMEI or SKU..." aria-label="Search inventory" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#98A2B3]" />
      </label>
      {rows === null ? (
        <div className="h-48 animate-pulse rounded-3xl bg-[#F8F8F8]" />
      ) : !view.total ? (
        <div className="rounded-3xl border border-[#ECECEC] bg-[#F8F8F8]"><EmptyState icon={Boxes} title="No purchased devices yet" description="Completed purchases are added here automatically." /></div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#ECECEC] bg-white">
          <table className="w-full min-w-[560px] text-[14px]">
            <thead className="bg-[#F8F8F8] text-left text-[12.5px] text-[#666666]"><tr><th className="px-4 py-2.5 font-semibold">Device</th><th className="px-4 py-2.5 font-semibold">SKU</th><th className="px-4 py-2.5 font-semibold">Qty</th><th className="px-4 py-2.5 text-right font-semibold">Bought at</th></tr></thead>
            <tbody className="divide-y divide-[#ECECEC]">
              {view.rows.map((r) => (
                <tr key={r.id || r.sku}>
                  <td className="px-4 py-2.5 font-semibold text-[#111111]">{r.name}</td>
                  <td className="px-4 py-2.5">{orders.get(r.sku) ? <Link href={`/shop-home/buy/orders/view?id=${encodeURIComponent(orders.get(r.sku))}`} className="font-semibold text-[#035C6C]">{r.sku}</Link> : r.sku || '—'}</td>
                  <td className="px-4 py-2.5">{r.quantity}</td>
                  <td className="px-4 py-2.5 text-right font-semibold">{rupees(r.unitPrice)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {view.totalPages > 1 ? <div className="flex justify-end gap-1.5">{Array.from({ length: view.totalPages }, (_, i) => i + 1).map((n) => <button key={n} type="button" onClick={() => setPage(n)} aria-current={n === view.page ? 'page' : undefined} className={cx('h-10 min-w-[2.5rem] rounded-xl border px-2 text-sm font-semibold', n === view.page ? 'border-[#035C6C] bg-[#035C6C] text-white' : 'border-[#ECECEC] bg-white')}>{n}</button>)}</div> : null}
    </div>
  );
}
