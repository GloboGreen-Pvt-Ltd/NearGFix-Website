'use client';

/**
 * /shop-home/sell/enquiries/ — Buyer Enquiries (Partner app SellEnquiriesScreen).
 * GET /shop/marketplace/enquiries?status=ACTIVE|HISTORY|ALL&kind=&page=&size=
 * → page with counts {ACTIVE, HISTORY, ALL, ENQUIRY, PURCHASE_REQUEST}. Paging is
 * server-side; the server has no text search, so search filters the loaded page.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from '@/components/PortalLink';
import { ArrowRight, ChevronLeft, ChevronRight, MessageSquareText, Package, RefreshCw, Search } from 'lucide-react';

import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import StatusBadge from '@/components/shop-dashboard/StatusBadge';
import { rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { asList, buySellErrorMessage, detectSellApiMode, sellApi } from '@/lib/buySellApi';
import { ENQUIRY_STATUS } from '@/lib/buySellStatus';
import { ENQUIRY_BUCKETS, ENQUIRY_KINDS, enquiryAmount, fmtDateTime } from '@/lib/sellOrders';

const SIZE = 20;

export default function BuyerEnquiriesPage() {
  const [bucket, setBucket] = useState('ACTIVE');
  const [kind, setKind] = useState('');
  const [page, setPage] = useState(0);
  const [res, setRes] = useState(null);
  const [error, setError] = useState('');
  const [legacy, setLegacy] = useState(false);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      if ((await detectSellApiMode()) !== 'v2') {
        setLegacy(true);
        setRes({ content: [] });
        return;
      }
      setRes(await sellApi.listEnquiries({ status: bucket, kind: kind || undefined, page, size: SIZE }));
    } catch (err) {
      setRes((cur) => cur ?? { content: [] });
      setError(buySellErrorMessage(err, 'Could not load enquiries.'));
    } finally {
      setLoading(false);
    }
  }, [bucket, kind, page]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => setPage(0), [bucket, kind]);

  const rows = asList(res).filter((e) => {
    const n = q.trim().toLowerCase();
    return !n || [e.product?.title, e.buyer?.name, e.message, e.id].some((v) => String(v || '').toLowerCase().includes(n));
  });
  const counts = res?.counts || {};
  const totalPages = Number(res?.totalPages) || 1;

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E5F3F5] text-[#035C6C]"><MessageSquareText className="h-7 w-7" aria-hidden="true" /></span>
          <div>
            <h1 className="text-[26px] font-extrabold text-[#111111] sm:text-[30px]">Buyer Enquiries</h1>
            <p className="text-[14px] text-[#475467]">Answer buyers, negotiate prices and confirm deals.</p>
          </div>
        </div>
        <div className="flex gap-2">
        <Link href="/shop-home/services/enquiries" className="inline-flex items-center rounded-2xl border border-[#035C6C] px-4 text-[14px] font-bold text-[#035C6C] hover:bg-[#E5F3F5]">Open Buyer Chats</Link>
        <button type="button" onClick={load} disabled={loading} aria-label="Refresh enquiries" className="rounded-2xl border border-[#ECECEC] bg-white p-3 hover:bg-[#F3F3F3] disabled:opacity-50">
          <RefreshCw className={cx('h-5 w-5', loading && 'animate-spin')} />
        </button>
        </div>
      </div>

      {legacy ? <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Buyer enquiries need the latest NearGFix marketplace server. Your server is on an older version.</p> : null}
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-2" role="tablist" aria-label="Enquiry status">
          {ENQUIRY_BUCKETS.map((b) => (
            <button key={b.key} type="button" role="tab" aria-selected={bucket === b.key} onClick={() => setBucket(b.key)} className={cx('rounded-2xl border px-5 py-2.5 text-[14px] transition', bucket === b.key ? 'border-[#035C6C] bg-[#035C6C] font-bold text-white' : 'border-[#ECECEC] bg-white font-semibold text-[#111111] hover:bg-[#F3F3F3]')}>
              {b.label}{counts[b.key] != null ? ` (${counts[b.key]})` : ''}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5 sm:ml-auto" aria-label="Enquiry kind">
          {ENQUIRY_KINDS.map((k) => (
            <button key={k.key || 'all'} type="button" aria-pressed={kind === k.key} onClick={() => setKind(k.key)} className={cx('rounded-full border px-3 py-1.5 text-[13px] font-semibold', kind === k.key ? 'border-[#035C6C] bg-[#E5F3F5] text-[#035C6C]' : 'border-[#ECECEC] bg-white text-[#475467]')}>
              {k.label}{k.key && counts[k.key] != null ? ` (${counts[k.key]})` : ''}
            </button>
          ))}
        </div>
      </div>

      <label className="flex h-11 items-center gap-2 rounded-full border border-[#ECECEC] bg-white px-4 focus-within:border-[#035C6C]">
        <Search className="h-4 w-4 text-[#98A2B3]" aria-hidden="true" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search product or buyer on this page..." aria-label="Search enquiries" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#98A2B3]" />
      </label>

      {res === null ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-2xl border border-[#ECECEC] bg-[#F8F8F8]" />)}</div>
      ) : !rows.length ? (
        <div className="rounded-3xl border border-[#ECECEC] bg-[#F8F8F8]">
          <EmptyState icon={MessageSquareText} title="No enquiries here" description={bucket === 'ACTIVE' ? 'New buyer enquiries and price requests on your listings appear here.' : 'Closed enquiries appear here.'} />
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((e) => {
            const amt = enquiryAmount(e);
            return (
              <li key={e.id}>
                <Link href={`/shop-home/sell/enquiries/view?id=${encodeURIComponent(e.id)}`} className="flex flex-col gap-3 rounded-2xl border border-[#ECECEC] bg-white p-3.5 transition hover:border-[#035C6C]/40 sm:flex-row sm:items-center">
                  <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#ECECEC] bg-[#F8F8F8]">
                    {e.product?.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- hosted listing photo
                      <img src={e.product.imageUrl} alt="" className="h-full w-full object-contain p-1" />
                    ) : <Package className="h-6 w-6 text-[#035C6C]/50" />}
                    {e.unread ? <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-[#16A34A]" aria-label="Unread" /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-extrabold text-[#111111]">{e.product?.title || 'Listing'}</span>
                    <span className="block text-[13px] text-[#475467]">
                      {e.buyer?.name || 'Buyer'} · {e.kind === 'PURCHASE_REQUEST' ? 'Price request' : 'Enquiry'}{e.quantity > 1 ? ` · ${e.quantity} units` : ''} · {fmtDateTime(e.updatedAt || e.createdAt)}
                    </span>
                  </span>
                  <span className="text-[13px] text-[#475467] sm:text-right">
                    <span className="block">Listed {rupees(e.product?.price)}</span>
                    {amt ? <span className="block font-extrabold text-[#111111]">{amt.label}: {rupees(amt.amount)}</span> : null}
                  </span>
                  <StatusBadge map={ENQUIRY_STATUS} status={e.status} />
                  <ArrowRight className="hidden h-5 w-5 text-[#035C6C] sm:block" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {totalPages > 1 ? (
        <div className="flex items-center justify-end gap-2">
          <button type="button" disabled={page <= 0} onClick={() => setPage((p) => p - 1)} aria-label="Previous page" className="rounded-xl border border-[#ECECEC] bg-white p-2.5 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
          <span className="text-sm text-[#475467]">Page {page + 1} of {totalPages}</span>
          <button type="button" disabled={page + 1 >= totalPages} onClick={() => setPage((p) => p + 1)} aria-label="Next page" className="rounded-xl border border-[#ECECEC] bg-white p-2.5 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
        </div>
      ) : null}
    </div>
  );
}
