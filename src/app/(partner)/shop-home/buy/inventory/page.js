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
import { IconButton, Input, ListHeader } from '@/components/shop-dashboard/pt';
import { useRouter } from '@/lib/portalNavigation';


import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { buyApi, buySellErrorMessage } from '@/lib/buySellApi';
import { paginate } from '@/lib/listingRules';

export default function PurchaseInventoryPage() {
  const router = useRouter();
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
    <div className="space-y-4">
      <ListHeader
        icon={Boxes}
        title="Purchased Inventory"
        subtitle="Devices bought from customers and added to stock."
        onBack={() => router.back()}
        actions={<IconButton icon={RefreshCw} label="Refresh inventory" onClick={load} disabled={loading} className={loading ? "[&_svg]:animate-spin" : undefined} />}
      />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {rows?.length ? <BuyStatCards items={[{ key: "n", label: "Total Items", value: rows.length, Icon: Boxes }, { key: "v", label: "Total Value", value: rupees(total), Icon: IndianRupee, tone: "green" }]} /> : null}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#98A2B3]" aria-hidden="true" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search device, IMEI or SKU..." aria-label="Search inventory" className="pl-9" />
      </div>
      {rows === null ? (
        <div className="h-48 animate-pulse rounded-xl bg-pt-page" />
      ) : !view.total ? (
        <div className="rounded-xl border border-pt-line bg-pt-page"><EmptyState icon={Boxes} title="No purchased devices yet" description="Completed purchases are added here automatically." /></div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-pt-line bg-white">
          <table className="w-full min-w-[560px] text-pt-body">
            <thead className="bg-pt-page text-left text-pt-meta text-pt-muted"><tr><th className="px-4 py-2.5 font-semibold">Device</th><th className="px-4 py-2.5 font-semibold">SKU</th><th className="px-4 py-2.5 font-semibold">Qty</th><th className="px-4 py-2.5 text-right font-semibold">Bought at</th></tr></thead>
            <tbody className="divide-y divide-[#ECECEC]">
              {view.rows.map((r) => (
                <tr key={r.id || r.sku}>
                  <td className="px-4 py-2.5 font-semibold text-pt-ink">{r.name}</td>
                  <td className="px-4 py-2.5">{orders.get(r.sku) ? <Link href={`/shop-home/buy/orders/view?id=${encodeURIComponent(orders.get(r.sku))}`} className="font-semibold text-pt-primary">{r.sku}</Link> : r.sku || '—'}</td>
                  <td className="px-4 py-2.5">{r.quantity}</td>
                  <td className="px-4 py-2.5 text-right font-semibold">{rupees(r.unitPrice)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {view.totalPages > 1 ? <div className="flex justify-end gap-1.5">{Array.from({ length: view.totalPages }, (_, i) => i + 1).map((n) => <button key={n} type="button" onClick={() => setPage(n)} aria-current={n === view.page ? 'page' : undefined} className={cx('h-10 min-w-[2.5rem] rounded-xl border px-2 text-sm font-semibold', n === view.page ? 'border-pt-primary bg-pt-primary text-white' : 'border-pt-line bg-white')}>{n}</button>)}</div> : null}
    </div>
  );
}
