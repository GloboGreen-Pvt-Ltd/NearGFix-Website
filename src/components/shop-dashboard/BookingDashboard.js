'use client';

/**
 * Partner App "Booking Dashboard" (Reports › Service Status): period + service-type filters,
 * Today at a Glance, Previous Pending Jobs, Need Attention, Service Stages; tapping a stage
 * lists those bookings. Counts come from the shop's bookings + repair tickets (useOrderRows).
 */
import { useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import {
  AlertCircle, AlertTriangle, BarChart3, Boxes, CalendarDays, Car, CheckCheck, CheckCircle2, ChevronRight, Clock, FileText, Info,
  PencilLine, ReceiptText, RotateCcw, Settings, ShieldCheck, UserPlus, Wrench, XCircle,
} from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { BookingTile, BookingTilesGrid } from '@/components/shop-dashboard/BookingTiles';
import { useOrderRows } from '@/components/shop-dashboard/OrdersList';
import { variantLabel } from '@/lib/deviceImage';
import { buildOrderRows } from '@/lib/orderStages';

const PERIODS = [['TODAY', 'Today'], ['YESTERDAY', 'Yesterday'], ['WEEK', 'This Week'], ['MONTH', 'This Month'], ['CUSTOM', 'Custom'], ['ALL', 'All Time']];
const TYPES = [['ALL', 'All'], ['ORIGINAL', 'Original Service'], ['RESERVICE', 'Re-Service'], ['WARRANTY', 'Warranty']];
const STAGES = [
  { key: 'accepted', label: 'Service Accepted', st: ['CREATED'], icon: FileText },
  { key: 'tech-assigned', label: 'Technician Assigned', st: ['ASSIGNED'], icon: UserPlus },
  { key: 'tech-accepted', label: 'Technician Accepted', st: ['IN_DIAGNOSIS'], icon: CheckCheck },
  { key: 'repair', label: 'Under Repair', st: ['IN_REPAIR'], icon: Wrench },
  { key: 'work-pending', label: 'Work Pending', st: ['QUOTED', 'APPROVED'], icon: AlertTriangle },
  { key: 'qc', label: 'Quality Check Pending', st: ['QUALITY_CHECK', 'QC_PENDING'], icon: ShieldCheck },
  { key: 'ready', label: 'Ready for Delivery', st: ['READY'], icon: CheckCircle2 },
  { key: 'invoice', label: 'Invoice Ready', st: ['INVOICE_GENERATED', 'INVOICE_READY'], icon: ReceiptText },
  { key: 'delivery', label: 'Delivery Processing', st: ['DELIVERED_PROCESSING'], icon: Car },
  { key: 'delivered', label: 'Delivered', st: ['DELIVERED'], icon: Boxes },
  { key: 'returned', label: 'Returned', st: ['RETURN_DELIVERY'], icon: RotateCcw, tone: '#E08E00' },
  { key: 'cancelled', label: 'Cancelled', st: ['CANCELLED'], icon: XCircle, tone: '#D92D20' },
];
const FINAL = ['DELIVERED', 'CANCELLED'];
const statusOf = (r) => String(r.ticketStatus || r.status || '').toUpperCase();
const typeOf = (r) => {
  const s = `${r.serviceType || ''} ${r.bookingType || ''} ${r.warrantyClaim || r.isWarranty ? 'WARRANTY' : ''}`.toUpperCase();
  if (s.includes('WARRANTY')) return 'WARRANTY';
  return r.reServiceOf || r.isReService || /RE[_ -]?SERVICE/.test(s) ? 'RESERVICE' : 'ORIGINAL';
};

function range(period, custom) {
  const now = new Date();
  const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'TODAY') return [t0, null];
  if (period === 'YESTERDAY') return [new Date(t0.getTime() - 86400000), t0];
  if (period === 'WEEK') return [new Date(t0.getTime() - t0.getDay() * 86400000), null];
  if (period === 'MONTH') return [new Date(now.getFullYear(), now.getMonth(), 1), null];
  if (period === 'CUSTOM' && custom.from) return [new Date(`${custom.from}T00:00:00`), custom.to ? new Date(new Date(`${custom.to}T00:00:00`).getTime() + 86400000) : null];
  return [null, null];
}

function Glance({ icon: Icon, label, value, tone, bg, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} className="flex items-center gap-3 rounded-2xl border p-4 text-left" style={{ background: bg, borderColor: `${tone}33` }}>
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white" style={{ color: tone }}><Icon className="h-6 w-6" /></span>
      <span className="min-w-0 flex-1"><span className="block text-[15px] font-bold text-[#111111]">{label}</span><span className="block text-[26px] font-extrabold leading-tight" style={{ color: tone }}>{value}</span></span>
      {onClick ? <ChevronRight className="h-5 w-5" style={{ color: tone }} /> : null}
    </Tag>
  );
}

export default function BookingDashboard() {
  const { bookings, tickets, options, loading, error, reload } = useOrderRows();
  const [period, setPeriod] = useState('TODAY');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [type, setType] = useState('ALL');
  const [stage, setStage] = useState(null);
  // Partner App "Custom Date Range" popup: typed DD-MM-YYYY dates, Apply validates.
  const [customOpen, setCustomOpen] = useState(false);
  const [fromText, setFromText] = useState('');
  const [toText, setToText] = useState('');
  const [customErr, setCustomErr] = useState('');
  const parseDmy = (s) => { const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(s).trim()); if (!m) return null; const d = new Date(`${m[3]}-${m[2]}-${m[1]}T00:00:00`); return Number.isNaN(d.getTime()) ? null : `${m[3]}-${m[2]}-${m[1]}`; };
  const toDmy = (iso) => (iso ? iso.split('-').reverse().join('-') : '');
  function applyCustom() {
    const f = parseDmy(fromText);
    const t = parseDmy(toText);
    if (!f || !t) { setCustomErr('Enter both dates as DD-MM-YYYY.'); return; }
    if (t < f) { setCustomErr('The end date is before the start date.'); return; }
    setCustom({ from: f, to: t });
    setPeriod('CUSTOM');
    setStage(null);
    setCustomOpen(false);
  }

  const rows = useMemo(() => buildOrderRows(bookings, tickets).filter((r) => r.ticketRef || r.ticketStatus), [bookings, tickets]);
  const typed = useMemo(() => rows.filter((r) => type === 'ALL' || typeOf(r) === type), [rows, type]);
  const [from, to] = range(period, custom);
  const inP = (d) => { const x = new Date(d || 0); return (!from || x >= from) && (!to || x < to); };
  const booked = typed.filter((r) => inP(r.createdAt));
  const happened = typed.filter((r) => inP(r.ticketUpdatedAt || r.updatedAt || r.createdAt));
  const count = (list, st) => list.filter((r) => st.includes(statusOf(r))).length;
  const delivered = count(happened, ['DELIVERED']);
  const cancelled = count(happened, ['CANCELLED']);
  const pending = booked.filter((r) => !FINAL.includes(statusOf(r))).length;
  const previous = from ? typed.filter((r) => new Date(r.createdAt || 0) < from && !FINAL.includes(statusOf(r))) : [];
  const stageCount = (s) => count(['DELIVERED', 'CANCELLED', 'RETURN_DELIVERY'].some((x) => s.st.includes(x)) ? happened : booked, s.st);
  const label = PERIODS.find(([k]) => k === period)?.[1];

  const list = stage === 'previous' ? previous
    : stage === 'pending' ? booked.filter((r) => !FINAL.includes(statusOf(r)))
    : stage ? (() => { const s = STAGES.find((x) => x.key === stage); return (['DELIVERED', 'CANCELLED', 'RETURN_DELIVERY'].some((x) => s.st.includes(x)) ? happened : booked).filter((r) => s.st.includes(statusOf(r))); })()
    : null;
  const stageLabel = stage === 'previous' ? 'Previous Pending Jobs' : stage === 'pending' ? 'Pending' : STAGES.find((x) => x.key === stage)?.label;
  const chip = (on) => cx('rounded-full border-[1.5px] px-4 py-2 text-[14px] font-bold transition', on ? 'border-[#035C6C] bg-[#035C6C] text-white' : 'border-[#E5E7EB] bg-white text-[#111111] hover:border-[#C7E6EA]');
  const H = ({ children }) => <h2 className="mb-3 mt-6 border-l-4 border-[#035C6C] pl-2.5 text-[20px] font-extrabold text-[#111111]">{children}</h2>;

  return (
    <div className="-mx-4 -my-5 min-h-[calc(100vh-4rem)] bg-white px-4 pb-10 pt-4 sm:-mx-6 sm:-my-6 sm:px-6">
      <div className="mx-auto max-w-[1100px]">
        <h1 className="text-center text-[24px] font-extrabold text-[#111111]">Booking Dashboard</h1>
        <p className="mt-1 text-center text-[15px] text-[#6B7280]">See {label?.toLowerCase()} bookings, completed jobs, and pending work.</p>
        {error ? <div className="mt-3"><ErrorBanner message={error} onRetry={reload} /></div> : null}

        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {PERIODS.map(([k, l]) => <button key={k} type="button" onClick={() => { if (k === 'CUSTOM') { setFromText(toDmy(custom.from)); setToText(toDmy(custom.to)); setCustomErr(''); setCustomOpen(true); return; } setPeriod(k); setStage(null); }} className={chip(period === k)}>{k === 'CUSTOM' && period === 'CUSTOM' && custom.from ? `${toDmy(custom.from)} – ${toDmy(custom.to)}` : l}</button>)}
        </div>
        {customOpen ? (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 px-6" role="presentation" onClick={() => setCustomOpen(false)}>
            <div role="dialog" aria-modal="true" aria-label="Custom Date Range" onClick={(e) => e.stopPropagation()} className="w-full max-w-[420px] rounded-3xl bg-white p-5">
              <p className="text-[16px] font-extrabold text-[#111111]">Custom Date Range</p>
              <p className="mt-1 text-[13px] text-[#6B7280]">Booking date, DD-MM-YYYY</p>
              {[['From', fromText, setFromText], ['To', toText, setToText]].map(([l, val, set]) => (
                <label key={l} className="mt-3 block">
                  <span className="mb-1 block text-[12.5px] font-bold text-[#6B7280]">{l}</span>
                  <input value={val} onChange={(e) => { set(e.target.value.replace(/[^0-9-]/g, '').slice(0, 10)); setCustomErr(''); }} placeholder="DD-MM-YYYY" inputMode="numeric" maxLength={10} aria-label={`${l} date`}
                    className="h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 text-[14px] outline-none focus:border-[#035C6C]" />
                </label>
              ))}
              {customErr ? <p className="mt-2 text-[13px] text-[#B3261E]">{customErr}</p> : null}
              <div className="mt-4 flex gap-2">
                <button type="button" onClick={() => setCustomOpen(false)} className="h-12 flex-1 rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] text-[14px] font-extrabold text-[#6B7280]">Cancel</button>
                <button type="button" onClick={applyCustom} className="h-12 flex-1 rounded-2xl bg-[#035C6C] text-[14px] font-extrabold text-white">Apply</button>
              </div>
            </div>
          </div>
        ) : null}
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TYPES.map(([k, l]) => <button key={k} type="button" onClick={() => setType(k)} className={cx('rounded-full border-[1.5px] px-4 py-2 text-[14px] font-bold', type === k ? 'border-[#035C6C] bg-[#E5F3F5] text-[#035C6C]' : 'border-[#E5E7EB] bg-white text-[#111111]')}>{l}</button>)}
        </div>

        <H>{label} at a Glance</H>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Glance icon={CalendarDays} label="Total Bookings" value={loading ? '…' : booked.length} tone="#035C6C" bg="#EEF7F8" />
          <Glance icon={CheckCircle2} label="Completed" value={loading ? '…' : delivered} tone="#15803D" bg="#EEF7F0" />
          <Glance icon={AlertCircle} label="Pending" value={loading ? '…' : pending} tone="#C2410C" bg="#FEF3F0" onClick={() => setStage('pending')} />
          <Glance icon={Settings} label="Under Repair" value={loading ? '…' : count(booked, ['IN_REPAIR'])} tone="#1C3D7A" bg="#EEF2FA" onClick={() => setStage('repair')} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="flex items-center gap-3 rounded-2xl border border-[#E5E7EB] px-4 py-3 text-[16px]"><Boxes className="h-5 w-5 text-[#035C6C]" /><span className="flex-1">Delivered</span><b className="text-[#035C6C]">{delivered}</b></div>
          <div className="flex items-center gap-3 rounded-2xl border border-[#E5E7EB] px-4 py-3 text-[16px]"><XCircle className="h-5 w-5 text-[#D92D20]" /><span className="flex-1">Cancelled</span><b className="text-[#D92D20]">{cancelled}</b></div>
        </div>
        {from ? (
          <button type="button" onClick={() => setStage('previous')} className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-[#F5D9A8] bg-[#FFF8EC] px-4 py-3 text-left">
            <Clock className="h-5 w-5 text-[#B45309]" /><span className="flex-1 text-[16px]"><b>Previous Pending Jobs</b> <span className="text-[#6B7280]">(booked earlier)</span></span><b className="text-[18px] text-[#B45309]">{previous.length}</b><ChevronRight className="h-5 w-5 text-[#B45309]" />
          </button>
        ) : null}

        <H>Need Attention</H>
        <div className="grid grid-cols-2 gap-3">
          <Glance icon={Wrench} label="Work Pending" value={count(booked, ['QUOTED', 'APPROVED'])} tone="#D92D20" bg="#FEF3F2" onClick={() => setStage('work-pending')} />
          <Glance icon={ShieldCheck} label="Quality Check" value={count(booked, ['QUALITY_CHECK', 'QC_PENDING'])} tone="#B45309" bg="#FFF8EC" onClick={() => setStage('qc')} />
        </div>

        <H>Service Stages</H>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {STAGES.map((s) => (
            <button key={s.key} type="button" onClick={() => setStage(s.key)} className={cx('flex items-center gap-3 rounded-2xl border px-4 py-3 text-left transition hover:border-[#035C6C]', stage === s.key ? 'border-[#035C6C] bg-[#F3FAFB]' : 'border-[#E5E7EB]')}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3F4F6]" style={{ color: s.tone || '#035C6C' }}><s.icon className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-[#111111]">{s.label}</span>
              <b className="text-[18px]" style={{ color: s.tone || '#035C6C' }}>{loading ? '…' : stageCount(s)}</b>
              <ChevronRight className="h-4 w-4 text-[#475467]" />
            </button>
          ))}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <Link href="/shop-home/services/update-status/" className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-[#035C6C] text-[17px] font-extrabold text-white"><PencilLine className="h-5 w-5" />Update Status</Link>
          <Link href="/shop-home/reports/previous/" className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-[#035C6C] text-[17px] font-extrabold text-white"><BarChart3 className="h-5 w-5" />View Reports</Link>
        </div>
        <p className="mt-4 flex gap-2 rounded-2xl bg-[#EEF7F8] p-4 text-[14px] text-[#475467]"><Info className="mt-0.5 h-4 w-4 shrink-0 text-[#035C6C]" />Tap any stage to view matching bookings. Total, Pending and stages count bookings made in this period; Completed, Delivered and Cancelled count what happened in this period.</p>

        {list ? (
          <section className="mt-6">
            <div className="mb-3 flex items-center justify-between"><h2 className="text-[18px] font-extrabold text-[#111111]">{stageLabel} · {list.length}</h2><button type="button" onClick={() => setStage(null)} className="text-[14px] font-bold text-[#035C6C]">Close</button></div>
            {list.length ? (
              <BookingTilesGrid wide>{list.map((r) => <BookingTile key={r.id} row={r} variant={variantLabel(r, options)} hideActions />)}</BookingTilesGrid>
            ) : <p className="rounded-2xl bg-[#F9FAFB] py-8 text-center text-[14px] text-[#6B7280]">No bookings here.</p>}
          </section>
        ) : null}
      </div>
    </div>
  );
}
