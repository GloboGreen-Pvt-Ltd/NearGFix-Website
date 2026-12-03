'use client';

/**
 * Revenue — Partner App "Invoice Totals": teal hero with the selected period's total and
 * invoice count, period cards (Today · This Week · This Month · 12 Months), then that
 * period's invoices (device, booking ref, customer, amount, time, paid status).
 * Data: GET {TICKET_BASE}/tickets (fetchTicketsPaged) — tickets with a generated invoice.
 */
import { useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { useRouter } from '@/lib/portalNavigation';
import { ArrowLeft, CalendarDays, ChevronRight, IndianRupee, ReceiptText, User } from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { fetchTicketsPaged } from '@/lib/shopDashboard';

const PERIODS = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
  { key: 'year', label: '12 Months' },
];
const inr = (n) => `₹ ${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

function startOf(key) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (key === 'week') d.setDate(d.getDate() - d.getDay());
  if (key === 'month') d.setDate(1);
  if (key === 'year') { d.setMonth(d.getMonth() - 11); d.setDate(1); }
  return d;
}
const invoiceAt = (t) => t.invoiceGeneratedAt || t.invoiceDate || t.deliveredAt || t.paymentPaidAt || null;
const amountOf = (t) => Number(t.finalPrice ?? t.invoiceTotal ?? t.estimatedPrice ?? 0) || 0;

export default function RevenueReportPage() {
  const router = useRouter();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState('today');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchTicketsPaged()
      .then((list) => alive && setTickets(Array.isArray(list) ? list : []))
      .catch((e) => alive && setError(e?.message || 'Could not load the revenue.'))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, []);

  const invoices = useMemo(
    () => tickets.filter((t) => (t.invoiceNo || t.invoiceGeneratedAt || t.hasInvoice) && invoiceAt(t)).sort((a, b) => new Date(invoiceAt(b)) - new Date(invoiceAt(a))),
    [tickets],
  );
  const byPeriod = useMemo(() => Object.fromEntries(PERIODS.map((p) => {
    const from = startOf(p.key);
    const list = invoices.filter((t) => new Date(invoiceAt(t)) >= from);
    return [p.key, { list, total: list.reduce((s, t) => s + amountOf(t), 0) }];
  })), [invoices]);
  const cur = byPeriod[period] || { list: [], total: 0 };
  const label = PERIODS.find((p) => p.key === period)?.label;

  return (
    <div className="-mx-4 -my-5 min-h-[calc(100vh-4rem)] bg-[#F3F4F6] sm:-mx-6 sm:-my-6">
      <div className="bg-[#035C6C] px-4 pb-6 pt-4 text-white sm:px-6">
        <div className="mx-auto max-w-[900px]">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => router.back()} aria-label="Back" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15"><ArrowLeft className="h-5 w-5" /></button>
            <div className="flex-1"><p className="text-[12px] font-extrabold tracking-[0.12em] text-white/80">REVENUE</p><h1 className="text-[22px] font-extrabold">Invoice Totals</h1></div>
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15"><IndianRupee className="h-5 w-5" /></span>
          </div>
          <p className="mt-4 text-[15px] text-white/80">{label} · {cur.list.length} invoice{cur.list.length === 1 ? '' : 's'}</p>
          <p className="text-[36px] font-extrabold leading-tight">{loading ? '…' : inr(cur.total)}</p>
        </div>
      </div>

      <div className="mx-auto max-w-[900px] px-4 py-4 sm:px-6">
        {error ? <ErrorBanner message={error} /> : null}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" onClick={() => setPeriod(p.key)} aria-pressed={period === p.key}
              className={cx('rounded-2xl border-2 bg-white px-3 py-3 text-center transition', period === p.key ? 'border-[#035C6C] bg-[#F3FAFB]' : 'border-[#E5E7EB] hover:border-[#C7E6EA]')}>
              <span className="block text-[17px] font-extrabold text-[#111111]">{loading ? '…' : inr(byPeriod[p.key]?.total)}</span>
              <span className={cx('block text-[13.5px]', period === p.key ? 'font-bold text-[#035C6C]' : 'text-[#6B7280]')}>{p.label}</span>
            </button>
          ))}
        </div>

        <div className="mt-5 flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-[#475467]" aria-hidden="true" />
          <span className="text-[17px] font-extrabold text-[#111111]">{label}</span>
          <span className="flex-1 text-[15px] text-[#6B7280]">· {cur.list.length} invoice{cur.list.length === 1 ? '' : 's'}</span>
          <span className="text-[18px] font-extrabold text-[#035C6C]">{inr(cur.total)}</span>
        </div>

        <ul className="mt-3 space-y-3">
          {loading ? [0, 1].map((i) => <li key={i} className="h-24 animate-pulse rounded-2xl bg-white" />) : cur.list.length === 0 ? (
            <li className="rounded-2xl bg-white py-10 text-center text-[14px] text-[#6B7280]">No invoices in this period.</li>
          ) : cur.list.map((t) => {
            const ref = String(t.trackingId || t.bookingNumber || '').replace(/^#/, '');
            const paid = Number(t.paymentAmount) || 0;
            const total = amountOf(t);
            const full = paid >= total && total > 0;
            return (
              <li key={t.id}>
                <Link href={`/shop-home/services/invoice/report/?ticketId=${encodeURIComponent(t.id)}`} className="block rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_2px_8px_rgba(16,24,40,0.05)] hover:border-[#035C6C]">
                  <div className="flex gap-3">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#E5F3F5] text-[#035C6C]"><ReceiptText className="h-6 w-6" aria-hidden="true" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-2">
                        <p className="min-w-0 flex-1 truncate text-[16px] font-extrabold text-[#111111]">{t.deviceDisplayName || t.modelName || 'Device'}</p>
                        <p className="shrink-0 text-[17px] font-extrabold text-[#035C6C]">{inr(total)}</p>
                      </div>
                      <div className="flex items-center gap-2 text-[13.5px] text-[#6B7280]">
                        <span className="min-w-0 flex-1 truncate"><b className="text-[#035C6C]">{ref}</b>{t.invoiceNo ? ` · ${t.invoiceNo}` : ''} · <User className="inline h-3.5 w-3.5" /> {t.customerName || '—'}</span>
                        <span className="shrink-0">{new Date(invoiceAt(t)).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }).toUpperCase()}</span>
                        <ChevronRight className="h-4 w-4 shrink-0" />
                      </div>
                    </div>
                  </div>
                  <div className="mt-2.5 flex gap-4 border-t border-[#F1F2F4] pt-2.5 pl-[60px] text-[14px] font-bold">
                    <span className="text-[#035C6C]">Paid {inr(paid)}</span>
                    <span className={full ? 'text-[#475467]' : 'text-[#B45309]'}>{full ? 'Fully paid' : `Balance ${inr(Math.max(0, total - paid))}`}</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
