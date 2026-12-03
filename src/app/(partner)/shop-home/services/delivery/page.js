'use client';

/**
 * /shop-home/services/delivery — completed repairs ready for or already
 * handed back to the customer.
 *
 * Reads GET {TICKET_BASE}/tickets via fetchTicketsPaged(), filtered to the
 * READY-family statuses (READY/INVOICE_GENERATED/INVOICE_READY/
 * DELIVERED_PROCESSING, all folded onto "Ready for Delivery" — see
 * src/lib/ticketStatus.js) and DELIVERED.
 *
 * "Out for Delivery" and "Pending" (both requested in the original design
 * brief) have no corresponding ticket status anywhere in this backend —
 * there is no courier/dispatch concept, only "ready" and "delivered". Both
 * stat tiles are shown for layout consistency with the brief but read "—"
 * rather than a fabricated count. Likewise there is no delivery-status
 * mutation endpoint, so this is a tracking page only, per the brief's own
 * instruction not to simulate one.
 */

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, ChevronDown, Copy, Info, LayoutGrid, Package, Phone, RefreshCw, Truck } from 'lucide-react';

import { cx } from '@/components/site/ui';
import Icon3D from '@/components/shop-dashboard/Icon3D';
import { ListHeader, StatusTabs, buttonClass } from '@/components/shop-dashboard/pt';
import SearchField, { FOCUS_RING } from '@/components/shop-dashboard/SearchField';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { SkeletonRows } from '@/components/shop-dashboard/SkeletonBlocks';
import { fetchTicketsPaged } from '@/lib/shopDashboard';
import { ticketStageLabel } from '@/lib/ticketStatus';

const TABS = [
  { key: 'All', label: 'All', icon: LayoutGrid },
  { key: 'Ready for Delivery', label: 'Ready for Delivery', icon: Truck },
  { key: 'Delivered', label: 'Delivered', icon: CheckCircle2 },
];
const RELEVANT_STAGES = new Set(['Ready for Delivery', 'Delivered']);

// Page-local badge tones for this page's own two real stage buckets — not
// the shared TICKET_STAGE_BADGE (used by other pages, unaffected). Matches a
// reference design's pastel lavender/green treatment for these two exact
// labels; anything else falls back to the shared map's own styling.
const DELIVERY_ROW_BADGE = {
  'Ready for Delivery': 'bg-[#F1EBFC] text-[#7C3AED]',
  Delivered: 'bg-[#F3F3F3] text-[#067A3D]',
};

export default function DeliveryPage() {
  const router = useRouter();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    fetchTicketsPaged()
      .then((list) => {
        if (alive) setTickets(list);
      })
      .catch((err) => {
        if (alive) setError(err.message || 'Could not load deliveries.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const rows = useMemo(
    () =>
      tickets
        .map((t) => ({ ...t, stageLabel: ticketStageLabel(t.status) }))
        .filter((t) => RELEVANT_STAGES.has(t.stageLabel))
        .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0)),
    [tickets],
  );

  const counts = useMemo(() => {
    const c = { All: rows.length, 'Ready for Delivery': 0, Delivered: 0 };
    rows.forEach((r) => {
      c[r.stageLabel] = (c[r.stageLabel] || 0) + 1;
    });
    return c;
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter !== 'All' && r.stageLabel !== filter) return false;
      if (!q) return true;
      return (
        (r.trackingId || '').toLowerCase().includes(q) ||
        (r.customerName || '').toLowerCase().includes(q) ||
        (r.deviceDisplayName || '').toLowerCase().includes(q)
      );
    });
  }, [rows, filter, query]);

  return (
    <div className="flex flex-col gap-4 bg-pt-page">
      <ListHeader
        title="Delivery"
        subtitle="Manage completed repairs and customer deliveries."
        onBack={() => router.back()}
        actions={
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className={buttonClass({ variant: 'outline' })}>
            <RefreshCw className={cx('h-4 w-4', loading && 'animate-spin')} aria-hidden="true" />
            Refresh
          </button>
        }
      />

      {error ? <ErrorBanner message={error} onRetry={() => setReloadKey((k) => k + 1)} /> : null}

      <StatusTabs ariaLabel="Delivery status" items={TABS} value={filter} onChange={setFilter} counts={counts} loading={loading} />

      <div className="[&_input]:h-10">
        <SearchField value={query} onChange={setQuery} placeholder="Search by tracking ID, customer, or device" />
      </div>

      <section className="overflow-hidden rounded-xl border border-pt-line bg-white">

        {loading ? (
          <SkeletonRows rows={4} />
        ) : filtered.length === 0 ? (
          rows.length === 0 ? (
            <div className="flex flex-col items-center px-4 py-14 text-center sm:px-5">
              <Icon3D icon={Package} tone="green" size="lg" />
              <p className="mt-3 text-sm font-bold text-[#1C3053]">No deliveries yet</p>
              <p className="mt-1 text-sm text-pt-muted">Completed repairs ready for delivery will appear here.</p>
            </div>
          ) : (
            <div className="flex flex-col items-center px-4 py-14 text-center sm:px-5">
              <Icon3D icon={Package} tone="gray" size="lg" />
              <p className="mt-3 text-sm font-bold text-[#1C3053]">No deliveries match your filters</p>
              <p className="mt-1 text-sm text-pt-muted">Try a different status or search term.</p>
            </div>
          )
        ) : (
          <div className="divide-y divide-pt-line">
            {filtered.map((t) => (
              <DeliveryRow key={t.id} ticket={t} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function DeliveryRow({ ticket }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const address = ticket.customerAddress || '';

  function copyAddress() {
    if (typeof navigator === 'undefined' || !navigator.clipboard || !address) return;
    navigator.clipboard.writeText(address).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }).catch(() => {});
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={cx(
          'group flex w-full items-center gap-3.5 px-4 py-5 text-left transition duration-200 ease-out hover:translate-x-0.5 hover:bg-pt-page sm:px-5',
          FOCUS_RING,
        )}
      >
        <span className="relative flex h-12 w-12 shrink-0 items-center justify-center">
          <Icon3D icon={Package} tone="green" size="lg" className="relative" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold text-[#1C3053]">{ticket.customerName || ticket.deviceDisplayName || 'Ticket'}</p>
          <p className="truncate text-[13px] text-pt-muted">#{ticket.trackingId || ticket.id}</p>
        </div>
        <span
          className={cx(
            'hidden shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[0.68rem] font-bold uppercase tracking-wide sm:inline-flex',
            DELIVERY_ROW_BADGE[ticket.stageLabel] || 'bg-[#F8F8F8] text-pt-muted',
          )}
        >
          <Package className="h-3 w-3 shrink-0" aria-hidden="true" />
          {ticket.stageLabel}
        </span>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-pt-line bg-white text-[#1C3053] transition">
          <ChevronDown className={cx('h-4 w-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </span>
      </button>

      {open ? (
        <div className="space-y-3 border-t border-dashed border-pt-line bg-[#F8F8F8] px-4 py-4 sm:px-5">
          <span
            className={cx(
              'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[0.68rem] font-bold uppercase tracking-wide sm:hidden',
              DELIVERY_ROW_BADGE[ticket.stageLabel] || 'bg-[#F8F8F8] text-pt-muted',
            )}
          >
            <Package className="h-3 w-3 shrink-0" aria-hidden="true" />
            {ticket.stageLabel}
          </span>

          {ticket.customerMobile ? (
            <a href={`tel:${ticket.customerMobile}`} className="flex w-fit items-center gap-2 text-sm font-semibold text-[#024A57]">
              <Phone className="h-4 w-4" aria-hidden="true" />
              {ticket.customerMobile}
            </a>
          ) : null}

          {address ? (
            <div className="flex items-start gap-2 rounded-xl bg-white px-3 py-2.5 text-sm text-[#344054]">
              <span className="min-w-0 flex-1 break-words">{address}</span>
              <button
                type="button"
                onClick={copyAddress}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F3F3F3] px-2.5 py-1 text-xs font-semibold text-[#067A3D] transition hover:bg-[#F3F3F3]"
              >
                <Copy className="h-3 w-3" aria-hidden="true" />
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          ) : (
            <p className="text-sm text-[#98A2B3]">No delivery address on file for this ticket.</p>
          )}

          <p className="flex items-center gap-1.5 text-[0.7rem] text-[#98A2B3]">
            <Info className="h-3 w-3 shrink-0" aria-hidden="true" />
            Delivery-status updates aren&apos;t available yet — this backend has no write endpoint for it.
          </p>
        </div>
      ) : null}
    </div>
  );
}
