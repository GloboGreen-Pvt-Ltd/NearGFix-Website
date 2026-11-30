'use client';

/**
 * /shop-home/reports/sales-report/ — Buy/Sell transactions from real APIs:
 *   Sales     completed + paid buyer orders   (GET /marketplace/shop/buy-orders)
 *   Purchases completed customer purchases    (GET /order/sell-orders/shop-purchases, owner roles)
 * Date filter: presets or a custom range; export CSV / Excel (browser-generated).
 * The list APIs carry no completion timestamp, so rows are dated by their last update
 * (the completing step for a finished order). Confirmed enquiry deals create no order
 * on the backend and so cannot appear here.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { BarChart3, Download, FileSpreadsheet, RefreshCw } from 'lucide-react';

import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { BTN_OUTLINE, rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { asList, buyApi, buySellErrorMessage, detectSellApiMode, sellApi } from '@/lib/buySellApi';
import { REPORT_COLUMNS, presetRange, reportCsv, reportRows, salesReport } from '@/lib/bizStats';
import { fmtDateTime } from '@/lib/sellOrders';

const PRESETS = [
  { key: 'TODAY', label: 'Today' },
  { key: '7D', label: 'Last 7 days' },
  { key: '30D', label: 'Last 30 days' },
  { key: 'MONTH', label: 'This month' },
  { key: 'LAST_MONTH', label: 'Last month' },
  { key: 'ALL', label: 'All time' },
  { key: 'CUSTOM', label: 'Custom' },
];
const ymd = (d) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '');

export default function SalesReportPage() {
  const [data, setData] = useState(null);
  const [notes, setNotes] = useState([]);
  const [error, setError] = useState('');
  const [preset, setPreset] = useState('30D');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    const n = [];
    try {
      const mode = await detectSellApiMode().catch(() => null);
      const [orders, purchases] = await Promise.all([
        mode === 'v2' ? sellApi.listOrders().then(asList, (e) => { n.push(`Sales: ${buySellErrorMessage(e)}`); return []; }) : (n.push('Sales need the latest marketplace server.'), []),
        buyApi.listPurchases().then((x) => (Array.isArray(x) ? x : []), (e) => { n.push(e?.status === 403 ? 'Purchases are visible to the shop owner account only.' : `Purchases: ${buySellErrorMessage(e)}`); return []; }),
      ]);
      setData({ orders, purchases });
      setNotes(n);
    } catch (err) {
      setError(buySellErrorMessage(err, 'Could not load the report.'));
      setData((d) => d ?? { orders: [], purchases: [] });
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const range = useMemo(() => {
    if (preset !== 'CUSTOM') return presetRange(preset);
    const from = custom.from ? new Date(`${custom.from}T00:00:00`) : null;
    const to = custom.to ? new Date(new Date(`${custom.to}T00:00:00`).getTime() + 864e5) : null;
    return [from, to];
  }, [preset, custom]);
  const report = useMemo(() => salesReport(data || {}, range), [data, range]);
  const t = report.totals;
  const label = preset === 'CUSTOM' ? `${custom.from || '…'}_to_${custom.to || '…'}` : preset;

  function exportCsv() {
    const url = URL.createObjectURL(new Blob([reportCsv(report)], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: `NearGFix_Sales_Report_${label}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function exportXlsx() {
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.aoa_to_sheet([REPORT_COLUMNS, ...reportRows(report), [], ['Sales total', '', '', '', t.salesUnits, t.salesAmount], ['Purchases total', '', '', '', t.purchaseCount, t.purchaseAmount], ['Net (sales − purchases)', '', '', '', '', t.net]]);
    ws['!cols'] = REPORT_COLUMNS.map((c) => ({ wch: Math.max(12, c.length + 4) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sales Report');
    XLSX.writeFile(wb, `NearGFix_Sales_Report_${label}.xlsx`);
  }

  const rows = [...report.sales, ...report.purchases].sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E5F3F5] text-[#035C6C]"><BarChart3 className="h-7 w-7" aria-hidden="true" /></span>
          <div>
            <h1 className="text-[26px] font-extrabold text-[#111111] sm:text-[30px]">Sales Report</h1>
            <p className="text-[14px] text-[#475467]">Completed sales and device purchases.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={load} disabled={loading} aria-label="Refresh report" className={BTN_OUTLINE}><RefreshCw className={cx('h-4 w-4', loading && 'animate-spin')} /></button>
          <button type="button" className={BTN_OUTLINE} disabled={!rows.length} onClick={exportCsv}><Download className="h-4 w-4" />CSV</button>
          <button type="button" className={BTN_OUTLINE} disabled={!rows.length} onClick={() => exportXlsx().catch(() => {})}><FileSpreadsheet className="h-4 w-4" />Excel</button>
        </div>
      </div>
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {notes.length ? <p className="rounded-2xl bg-amber-50 px-4 py-2.5 text-[13px] text-amber-800">{notes.join(' · ')}</p> : null}

      <div className="flex flex-wrap items-center gap-2">
        {PRESETS.map((p) => (
          <button key={p.key} type="button" aria-pressed={preset === p.key} onClick={() => setPreset(p.key)} className={cx('rounded-2xl border px-4 py-2 text-[13.5px]', preset === p.key ? 'border-[#035C6C] bg-[#035C6C] font-bold text-white' : 'border-[#ECECEC] bg-white font-semibold text-[#111111] hover:bg-[#F3F3F3]')}>{p.label}</button>
        ))}
        {preset === 'CUSTOM' ? (
          <span className="flex flex-wrap items-center gap-2">
            <input type="date" aria-label="From" value={custom.from} max={custom.to || ymd(new Date())} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className="h-10 rounded-xl border border-[#ECECEC] px-3 text-sm" />
            <span className="text-[#666666]">to</span>
            <input type="date" aria-label="To" value={custom.to} min={custom.from} max={ymd(new Date())} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className="h-10 rounded-xl border border-[#ECECEC] px-3 text-sm" />
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ['Sales', `${rupees(t.salesAmount)}`, `${t.salesCount} orders · ${t.salesUnits} units`],
          ['Purchases', rupees(t.purchaseAmount), `${t.purchaseCount} devices bought`],
          ['Net (sales − purchases)', rupees(t.net), 'Cash in minus cash out'],
          ['Average sale', t.salesCount ? rupees(Math.round(t.salesAmount / t.salesCount)) : '—', 'Per completed order'],
        ].map(([k, v, s]) => (
          <div key={k} className="rounded-2xl border border-[#ECECEC] bg-white p-4">
            <p className="text-[13px] font-semibold text-[#6B7280]">{k}</p>
            <p className="text-[22px] font-extrabold text-[#111111]">{data ? v : '—'}</p>
            <p className="text-[12px] text-[#6B7280]">{s}</p>
          </div>
        ))}
      </div>

      {data === null ? (
        <div className="h-48 animate-pulse rounded-3xl bg-[#F8F8F8]" />
      ) : !rows.length ? (
        <div className="rounded-3xl border border-[#ECECEC] bg-[#F8F8F8]"><EmptyState icon={BarChart3} title="No completed transactions in this period" description="Completed buyer orders and device purchases appear here." /></div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#ECECEC] bg-white">
          <table className="w-full min-w-[760px] text-[13.5px]">
            <thead className="bg-[#F8F8F8] text-left text-[12.5px] text-[#666666]">
              <tr>{['Type', 'Reference', 'Date', 'Item', 'Qty', 'Channel', 'Payment'].map((h) => <th key={h} className="px-4 py-2.5 font-semibold">{h}</th>)}<th className="px-4 py-2.5 text-right font-semibold">Amount</th></tr>
            </thead>
            <tbody className="divide-y divide-[#ECECEC]">
              {rows.map((r) => (
                <tr key={`${r.kind}-${r.id}`}>
                  <td className="px-4 py-2.5"><span className={cx('rounded-full px-2 py-0.5 text-[11.5px] font-bold', r.kind === 'SALE' ? 'bg-[#E3F6EA] text-[#15803D]' : 'bg-[#E0F2FE] text-[#0369A1]')}>{r.kind === 'SALE' ? 'Sale' : 'Purchase'}</span></td>
                  <td className="px-4 py-2.5"><Link href={r.kind === 'SALE' ? `/shop-home/sell/orders/view?id=${encodeURIComponent(r.id)}` : `/shop-home/buy/orders/view?id=${encodeURIComponent(r.id)}`} className="font-semibold text-[#035C6C]">#{r.ref}</Link></td>
                  <td className="px-4 py-2.5 text-[#475467]">{fmtDateTime(r.date)}</td>
                  <td className="px-4 py-2.5 font-semibold text-[#111111]">{r.item}</td>
                  <td className="px-4 py-2.5">{r.qty}</td>
                  <td className="px-4 py-2.5">{r.channel}</td>
                  <td className="px-4 py-2.5">{r.payment}</td>
                  <td className={cx('px-4 py-2.5 text-right font-bold', r.kind === 'SALE' ? 'text-[#111111]' : 'text-[#0369A1]')}>{r.kind === 'PURCHASE' ? '−' : ''}{rupees(r.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[12px] text-[#6B7280]">Dates are each order’s last update (the completing step); the order APIs do not return a separate completion time. Confirmed enquiry deals create no order and are not included.</p>
    </div>
  );
}
