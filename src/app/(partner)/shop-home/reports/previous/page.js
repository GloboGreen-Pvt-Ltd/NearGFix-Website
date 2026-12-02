'use client';

/**
 * Previous Reports — Partner App: a 6-month window (‹ › to move it), a status rail
 * (All · Accepted · In Service · Ready · Delivered · Pending) and the job cards booked in
 * that window. Data: the shop's bookings + repair tickets (useOrderRows).
 */
import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, Layers, PackageCheck, Search, Wrench, X } from 'lucide-react';

import { BookingTile, BookingTilesGrid, BookingsEmpty, BookingsHeader, BookingsLoader, BookingsShell, StageRail } from '@/components/shop-dashboard/BookingTiles';
import { matchesQuery, useOrderRows } from '@/components/shop-dashboard/OrdersList';
import { variantLabel } from '@/lib/deviceImage';
import { buildOrderRows } from '@/lib/orderStages';
import { useRouter } from '@/lib/portalNavigation';

const GROUPS = [
  { key: 'all', label: 'All', icon: Layers, tone: '#035C6C', st: null },
  { key: 'accepted', label: 'Accepted', icon: ClipboardCheck, tone: '#0788C9', st: ['CREATED', 'ASSIGNED'] },
  { key: 'service', label: 'In Service', icon: Wrench, tone: '#E5A100', st: ['IN_DIAGNOSIS', 'IN_REPAIR'] },
  { key: 'ready', label: 'Ready', icon: CheckCircle2, tone: '#609138', st: ['READY', 'INVOICE_GENERATED', 'INVOICE_READY'] },
  { key: 'delivered', label: 'Delivered', icon: PackageCheck, tone: '#1C3053', st: ['DELIVERED', 'DELIVERED_PROCESSING'] },
  { key: 'pending', label: 'Pending', icon: AlertTriangle, tone: '#D92D20', st: ['QUOTED', 'APPROVED', 'RETURN_DELIVERY'] },
];
const MONTH = (d) => d.toLocaleDateString('en-IN', { month: 'long' });
const MONTH_YEAR = (d) => d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

export default function PreviousReportsPage() {
  const router = useRouter();
  const { bookings, tickets, options, loading, reload } = useOrderRows();
  const [shift, setShift] = useState(0); // months moved back from "Last 6 months" (one month per click, within this year)
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth() + 1 - shift, 1);
  const start = new Date(end.getFullYear(), end.getMonth() - 6, 1);
  const lastMonth = new Date(end.getFullYear(), end.getMonth() - 1, 1);

  const rows = useMemo(() => buildOrderRows(bookings, tickets).filter((r) => r.ticketRef || r.ticketStatus), [bookings, tickets]);
  const inWindow = useMemo(() => rows.filter((r) => { const d = new Date(r.createdAt || 0); return d >= start && d < end; }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)), [rows, start.getTime(), end.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps
  const statusOf = (r) => String(r.ticketStatus || r.status || '').toUpperCase();
  const counts = Object.fromEntries(GROUPS.map((g) => [g.key, g.st ? inWindow.filter((r) => g.st.includes(statusOf(r))).length : inWindow.length]));
  const group = GROUPS.find((g) => g.key === tab);
  const shown = inWindow.filter((r) => (!group.st || group.st.includes(statusOf(r))) && (!q.trim() || matchesQuery(r, q)));

  return (
    <BookingsShell
      header={<BookingsHeader eyebrow={null} title={<span className="block text-center"><span className="block">Previous Reports</span><span className="block text-[13px] font-semibold text-[#475467]">{MONTH_YEAR(start)} – {MONTH_YEAR(lastMonth)}</span></span>} loading={loading} onRefresh={reload} searchOpen={searchOpen} onToggleSearch={() => setSearchOpen((x) => !x)} />}
      search={searchOpen ? (
        <label className="flex h-11 items-center gap-2 rounded-full border border-[#E5E7EB] px-4">
          <Search className="h-4 w-4 text-[#98A2B3]" /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search device, ticket or customer" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
          {q ? <button type="button" onClick={() => setQ('')} aria-label="Clear"><X className="h-4 w-4" /></button> : null}
        </label>
      ) : null}
      rail={<StageRail items={GROUPS} value={tab} onChange={setTab} counts={counts} loading={loading} ariaLabel="Report status" />}
    >
      <div className="mb-3 flex items-center gap-3 rounded-2xl border border-[#E5E7EB] bg-white px-3 py-2.5">
        <button type="button" aria-label="Previous month" disabled={start.getFullYear() < now.getFullYear() || (start.getFullYear() === now.getFullYear() && start.getMonth() === 0)} onClick={() => setShift((s) => s + 1)} className="flex h-11 w-11 items-center justify-center rounded-full bg-[#035C6C] text-white disabled:opacity-40"><ChevronLeft className="h-5 w-5" /></button>
        <div className="min-w-0 flex-1 text-center">
          <p className="text-[18px] font-extrabold text-[#1C3053]">{shift === 0 ? 'Last 6 months' : `${MONTH(start)} – ${MONTH(lastMonth)}`}</p>
          <p className="text-[14px] text-[#475467]">{MONTH_YEAR(start)} – {MONTH_YEAR(lastMonth)} · {loading ? '…' : inWindow.length} bookings</p>
        </div>
        <button type="button" aria-label="Next month" disabled={shift === 0} onClick={() => setShift((s) => Math.max(0, s - 1))} className="flex h-11 w-11 items-center justify-center rounded-full bg-[#035C6C] text-white disabled:bg-[#C7E6EA]"><ChevronRight className="h-5 w-5" /></button>
      </div>
      {loading ? <BookingsLoader /> : shown.length === 0 ? (
        <BookingsEmpty title="No bookings here" text={`Nothing in “${group.label}” for ${MONTH(start)} – ${MONTH(lastMonth)}.`} />
      ) : (
        <BookingTilesGrid wide>
          {shown.map((r) => <BookingTile key={r.id} row={r} variant={variantLabel(r, options)} onOpenStatus={() => router.push(`/shop-home/services/bookings/view/details/?id=${encodeURIComponent(r.id)}`)} />)}
        </BookingTilesGrid>
      )}
    </BookingsShell>
  );
}
