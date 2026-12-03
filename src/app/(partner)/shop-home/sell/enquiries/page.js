'use client';

/**
 * /shop-home/sell/enquiries/ — Buyer Enquiries (Partner app SellEnquiriesScreen).
 * GET /shop/marketplace/enquiries?status=ACTIVE|HISTORY|ALL&kind=&page=&size=
 * → page with counts {ACTIVE, HISTORY, ALL, ENQUIRY, PURCHASE_REQUEST}. Paging is
 * server-side; the server has no text search, so search filters the loaded page.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from '@/components/PortalLink';
import { ArrowRight, ChevronLeft, ChevronRight, History, List, MessageCircle, MessageSquareText, Package, RefreshCw, Search } from 'lucide-react';
import { Button, IconButton, Input, ListHeader, StatusTabs, buttonClass } from '@/components/shop-dashboard/pt';
import { useRouter } from '@/lib/portalNavigation';

import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import StatusBadge from '@/components/shop-dashboard/StatusBadge';
import { rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { asList, buySellErrorMessage, detectSellApiMode, sellApi } from '@/lib/buySellApi';
import { ENQUIRY_STATUS } from '@/lib/buySellStatus';
import { ENQUIRY_BUCKETS, ENQUIRY_KINDS, enquiryAmount, fmtDateTime } from '@/lib/sellOrders';

const SIZE = 20;
const TAB_ICONS = { ACTIVE: MessageCircle, HISTORY: History, ALL: List };

export default function BuyerEnquiriesPage() {
  const router = useRouter();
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
    <div className="space-y-4">
      <ListHeader
        icon={MessageSquareText}
        title="Buyer Enquiries"
        subtitle="Answer buyers, negotiate prices and confirm deals."
        onBack={() => router.back()}
        actions={<>
          <Link href="/shop-home/services/enquiries" className={buttonClass({ variant: "outline" })}>Open Buyer Chats</Link>
          <IconButton icon={RefreshCw} label="Refresh enquiries" onClick={load} disabled={loading} className={loading ? "[&_svg]:animate-spin" : undefined} />
        </>}
      />

      {legacy ? <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Buyer enquiries need the latest NearGFix marketplace server. Your server is on an older version.</p> : null}
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <StatusTabs ariaLabel="Enquiry status" items={ENQUIRY_BUCKETS.map((b) => ({ ...b, icon: TAB_ICONS[b.key] }))} value={bucket} onChange={setBucket} counts={counts} />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#98A2B3]" aria-hidden="true" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search product or buyer on this page..." aria-label="Search enquiries" className="pl-9" />
        </div>
        <div className="flex gap-1.5 overflow-x-auto" aria-label="Enquiry kind">
          {ENQUIRY_KINDS.map((k) => (
            <Button key={k.key || "all"} variant={kind === k.key ? "secondary" : "outline"} aria-pressed={kind === k.key} onClick={() => setKind(k.key)} className="shrink-0">
              {k.label}{k.key && counts[k.key] != null ? ` (${counts[k.key]})` : ""}
            </Button>
          ))}
        </div>
      </div>
      {res === null ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-xl border border-pt-line bg-pt-page" />)}</div>
      ) : !rows.length ? (
        <div className="rounded-xl border border-pt-line bg-pt-page">
          <EmptyState icon={MessageSquareText} title="No enquiries here" description={bucket === 'ACTIVE' ? 'New buyer enquiries and price requests on your listings appear here.' : 'Closed enquiries appear here.'} />
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((e) => {
            const amt = enquiryAmount(e);
            return (
              <li key={e.id}>
                <Link href={`/shop-home/sell/enquiries/view?id=${encodeURIComponent(e.id)}`} className="flex flex-col gap-3 rounded-xl border border-pt-line bg-white p-3.5 transition hover:border-pt-primary/40 sm:flex-row sm:items-center">
                  <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-pt-line bg-pt-page">
                    {e.product?.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- hosted listing photo
                      <img src={e.product.imageUrl} alt="" className="h-full w-full object-contain p-1" />
                    ) : <Package className="h-6 w-6 text-pt-primary/50" />}
                    {e.unread ? <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-pt-success" aria-label="Unread" /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-pt-ink">{e.product?.title || 'Listing'}</span>
                    <span className="block text-[13px] text-pt-muted">
                      {e.buyer?.name || 'Buyer'} · {e.kind === 'PURCHASE_REQUEST' ? 'Price request' : 'Enquiry'}{e.quantity > 1 ? ` · ${e.quantity} units` : ''} · {fmtDateTime(e.updatedAt || e.createdAt)}
                    </span>
                  </span>
                  <span className="text-[13px] text-pt-muted sm:text-right">
                    <span className="block">Listed {rupees(e.product?.price)}</span>
                    {amt ? <span className="block font-semibold text-pt-ink">{amt.label}: {rupees(amt.amount)}</span> : null}
                  </span>
                  <StatusBadge map={ENQUIRY_STATUS} status={e.status} />
                  <ArrowRight className="hidden h-5 w-5 text-pt-primary sm:block" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {totalPages > 1 ? (
        <div className="flex items-center justify-end gap-2">
          <button type="button" disabled={page <= 0} onClick={() => setPage((p) => p - 1)} aria-label="Previous page" className="rounded-xl border border-pt-line bg-white p-2.5 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
          <span className="text-sm text-pt-muted">Page {page + 1} of {totalPages}</span>
          <button type="button" disabled={page + 1 >= totalPages} onClick={() => setPage((p) => p + 1)} aria-label="Next page" className="rounded-xl border border-pt-line bg-white p-2.5 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
        </div>
      ) : null}
    </div>
  );
}
