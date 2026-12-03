'use client';

/**
 * Partner dashboard (reference design): Business overview KPIs, Repair / Buy / Sell banners,
 * Needs your attention, Recent orders & bookings, Employee availability, plan card and
 * Trending Buy Products. Every number comes from live data passed in or fetched here.
 */
import { useEffect, useRef, useState } from 'react';
import Link from '@/components/PortalLink';
import {
  ArrowRight, Box, CalendarDays, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock, CreditCard, Crown, ShoppingBag,
  Boxes, Package, Smartphone, Triangle, Truck, Users, Wallet, Wrench, Zap,
} from 'lucide-react';

import { cx } from '@/components/site/ui';
import { listShopStaff } from '@/lib/buySellApi';
import { fetchSubscriptionMe } from '@/lib/shopSubscription';
import { bookingRef, bookingsHref, pickupsHref } from '@/lib/orderStages';
import { readShopOwner } from '@/lib/shopAuth';
import { isOwnerSession } from '@/lib/shopAccess';

const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
const sameDay = (d, ref) => { const x = new Date(d || 0); return x.getFullYear() === ref.getFullYear() && x.getMonth() === ref.getMonth() && x.getDate() === ref.getDate(); };
const CARD = 'rounded-2xl border border-[#E5E7EB] bg-white';

function Trend({ today, yesterday }) {
  if (!yesterday) return <p className="text-[12.5px] text-[#6B7280]">{today ? 'New today' : '—'}</p>;
  const pct = Math.round(((today - yesterday) / yesterday) * 100);
  const up = pct >= 0;
  return (
    <p className="flex items-center gap-1 text-[12.5px] text-[#6B7280]">
      <Triangle className={cx('h-3 w-3 fill-current', up ? 'text-[#15803D]' : 'rotate-180 text-[#D92D20]')} />
      <b className={up ? 'text-[#15803D]' : 'text-[#D92D20]'}>{up ? '+' : ''}{pct}%</b> vs yesterday
    </p>
  );
}

function Kpi({ icon: Icon, tone, label, value, today, yesterday, href }) {
  return (
    <Link href={href} className={cx(CARD, 'flex items-center gap-4 p-4 transition hover:border-[#035C6C]')}>
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl" style={{ background: `${tone}1A`, color: tone }}><Icon className="h-7 w-7" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-bold text-[#111111]">{label}</span>
        <span className="block text-[28px] font-extrabold leading-tight text-[#111111]">{value}</span>
        <Trend today={today} yesterday={yesterday} />
      </span>
      <ChevronRight className="h-5 w-5 text-[#111111]" />
    </Link>
  );
}

export function OverviewKpis({ rows, tickets, loading, hero }) {
  // Read after mount: the page is prerendered, so the date and shop come from the viewer.
  const [ctx, setCtx] = useState(null);
  useEffect(() => setCtx({ now: new Date(), shop: readShopOwner()?.shopName || '' }), []);
  const now = ctx?.now || new Date(0);
  const shopName = ctx?.shop;
  const yest = new Date(now.getTime() - 86400000);
  const repair = rows.filter((r) => r.ticketRef || r.ticketStatus);
  const count = (fn, d) => repair.filter((r) => fn(r) && sameDay(fn(r), d)).length;
  const created = (r) => r.createdAt;
  const delivered = (r) => (String(r.ticketStatus || '').toUpperCase() === 'DELIVERED' ? r.ticketUpdatedAt || r.updatedAt : null);
  const pending = repair.filter((r) => !['DELIVERED', 'CANCELLED'].includes(String(r.ticketStatus || '').toUpperCase())).length;
  const paid = (d) => (tickets || []).filter((t) => t.paymentPaidAt && sameDay(t.paymentPaidAt, d)).reduce((s, t) => s + (Number(t.paymentAmount) || 0), 0);
  const v = (n) => (loading || !ctx ? '—' : n);
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-[28px] font-extrabold text-[#111111]">Business overview</h1>
          <p className="text-[14px] text-[#475467]">{ctx ? `${shopName ? `${shopName} • ` : ''}Today, ${now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ' '}</p>
        </div>
        <span className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 text-[15px] font-bold text-[#111111]"><CalendarDays className="h-5 w-5" />Today<ChevronDown className="h-4 w-4" /></span>
      </div>
      {hero ? <div className="mb-3">{hero}</div> : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Wrench} tone="#035C6C" label="New Bookings" value={v(count(created, now))} today={count(created, now)} yesterday={count(created, yest)} href={bookingsHref('all')} />
        <Kpi icon={CheckCircle2} tone="#15803D" label="Completed" value={v(count(delivered, now))} today={count(delivered, now)} yesterday={count(delivered, yest)} href={bookingsHref('delivered')} />
        <Kpi icon={Clock} tone="#E08E00" label="Pending Work" value={v(pending)} today={pending} yesterday={0} href={bookingsHref('active')} />
        <Kpi icon={Wallet} tone="#035C6C" label="Payments Received" value={v(inr(paid(now)))} today={paid(now)} yesterday={paid(yest)} href="/shop-home/reports/revenue/" />
      </div>
    </section>
  );
}

const BANNERS = [
  { title: 'Repair', text: 'Get device repairs, track progress and manage deliveries.', cta: 'Manage Repairs', href: '/shop-home/services/book-service/', image: '/images/card-repair.png' },
  { title: 'Buy', text: 'Purchase pre-owned devices from customers.', cta: 'Manage Buy', href: '/shop-home/services/marketplace/', image: '/images/card-buy.png' },
  { title: 'Sell', text: 'List, price and sell refurbished devices to customers.', cta: 'Manage Sell', href: '/shop-home/sell/select-brand/', image: '/images/card-sell.png' },
];
export function ServiceBanners() {
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
      {BANNERS.map((b) => (
        <div key={b.title} className="relative flex min-h-[160px] overflow-hidden rounded-2xl bg-gradient-to-br from-[#E8F6F7] to-[#F5FBFB] p-5">
          <div className="relative z-10 max-w-[60%]">
            <p className="text-[28px] font-extrabold text-[#035C6C]">{b.title}</p>
            <p className="mt-1 text-[14.5px] text-[#111111] text-left [text-align:left]">{b.text}</p>
            <Link href={b.href} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#035C6C] px-4 py-2.5 text-[14px] font-bold text-white hover:bg-[#024A57]">{b.cta}<ArrowRight className="h-4 w-4" /></Link>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- static illustration */}
          <img src={b.image} alt="" className="absolute bottom-0 right-2 h-[88%] max-w-[45%] object-contain" />
        </div>
      ))}
    </div>
  );
}

export function AttentionPanel({ rows, buyNew, readyCollection }) {
  const repair = rows.filter((r) => r.ticketRef || r.ticketStatus);
  const toAssign = repair.filter((r) => ['CREATED'].includes(String(r.ticketStatus || '').toUpperCase()) && !r.assignedTechnicianId).length;
  const pendingPay = repair.filter((r) => ['READY', 'INVOICE_GENERATED', 'INVOICE_READY', 'DELIVERED_PROCESSING'].includes(String(r.ticketStatus || '').toUpperCase())).length;
  const items = [
    { icon: Wrench, label: 'Repair bookings to assign', n: toAssign, hot: true, href: bookingsHref('active') },
    { icon: ShoppingBag, label: 'New device buy offers', n: buyNew, href: '/shop-home/buy/requests/' },
    { icon: Box, label: 'Orders ready for shop collection', n: readyCollection, href: pickupsHref('ready') },
    { icon: CreditCard, label: 'Pending payments', n: pendingPay, hot: true, href: bookingsHref('ready') },
  ];
  return (
    <section className={cx(CARD, 'p-4')}>
      <p className="mb-2 flex items-center gap-2 text-[18px] font-extrabold text-[#111111]"><Zap className="h-5 w-5 fill-[#FAA700] text-[#FAA700]" />Needs your attention</p>
      {items.map((it) => (
        <Link key={it.label} href={it.href} className="flex items-center gap-3 border-b border-[#F1F2F4] py-2.5 last:border-b-0 hover:bg-[#FAFBFB]">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#E5F3F5] text-[#035C6C]"><it.icon className="h-[18px] w-[18px]" /></span>
          <span className="flex-1 text-[14.5px] text-[#111111]">{it.label}</span>
          <span className={cx('rounded-full px-2.5 py-0.5 text-[13px] font-extrabold', it.hot && it.n ? 'bg-[#FDE7E7] text-[#C8211B]' : 'bg-[#E5F3F5] text-[#035C6C]')}>{String(it.n ?? 0).padStart(2, '0')}</span>
          <ChevronRight className="h-4 w-4 text-[#111111]" />
        </Link>
      ))}
    </section>
  );
}

const STATUS_TONE = {
  IN_REPAIR: ['In Repair', '#FFF4D6', '#B45309'], IN_DIAGNOSIS: ['Inspection', '#E0F2FE', '#0369A1'], CREATED: ['Order Placed', '#E5F3F5', '#035C6C'],
  ASSIGNED: ['Assigned', '#E5F3F5', '#035C6C'], QUOTED: ['Re-Estimated', '#FFF4D6', '#B45309'], APPROVED: ['Approved', '#EDE9FE', '#6D28D9'],
  READY: ['Ready for Delivery', '#E6F7F0', '#15803D'], INVOICE_GENERATED: ['Invoice Generated', '#EDE9FE', '#6D28D9'], INVOICE_READY: ['Invoice Ready', '#EDE9FE', '#6D28D9'],
  DELIVERED_PROCESSING: ['Out for Delivery', '#E0F2FE', '#0369A1'], DELIVERED: ['Delivered', '#E6F7F0', '#15803D'], CANCELLED: ['Cancelled', '#FDE7E7', '#C8211B'],
};
export function RecentOrdersTable({ rows, loading }) {
  const list = rows.filter((r) => r.ticketRef || r.ticketStatus).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, 5);
  return (
    <section className={cx(CARD, 'p-4')}>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[18px] font-extrabold text-[#111111]">Recent orders &amp; bookings</p>
        <Link href={bookingsHref('all')} className="inline-flex items-center gap-1 text-[14px] font-bold text-[#035C6C]">View All<ArrowRight className="h-4 w-4" /></Link>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-[13.5px]">
          <thead><tr className="bg-[#F5F7F8] text-left text-[#475467]"><th className="px-2 py-2 font-semibold">ID</th><th className="px-2 font-semibold">Type</th><th className="px-2 font-semibold">Device</th><th className="px-2 font-semibold">Customer</th><th className="px-2 text-right font-semibold">Amount</th><th className="px-2 font-semibold">Status</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={6} className="py-6 text-center text-[#6B7280]">Loading…</td></tr> : list.length === 0 ? <tr><td colSpan={6} className="py-6 text-center text-[#6B7280]">No bookings yet.</td></tr> : list.map((r) => {
              const st = String(r.ticketStatus || '').toUpperCase();
              const [label, bg, fg] = STATUS_TONE[st] || [st.replace(/_/g, ' '), '#F3F4F6', '#475467'];
              return (
                <tr key={r.id} className="border-b border-[#F1F2F4] last:border-b-0">
                  <td className="px-2 py-2 font-bold"><Link href={`/shop-home/services/bookings/view/details/?id=${encodeURIComponent(r.id)}`} className="hover:underline">{String(bookingRef(r) || '').replace(/^#/, '')}</Link></td>
                  <td className="px-2"><span className="inline-flex items-center gap-1.5"><Wrench className="h-4 w-4 text-[#035C6C]" />Repair</span></td>
                  <td className="max-w-[180px] truncate px-2">{r.deviceDisplayName || r.modelName || '—'}</td>
                  <td className="px-2">{r.customerName || '—'}</td>
                  <td className="px-2 text-right">{inr(r.finalAmount ?? r.estimateAmount ?? r.estimatedPrice)}</td>
                  <td className="px-2"><span className="rounded-full px-2.5 py-0.5 text-[12px] font-bold" style={{ background: bg, color: fg }}>{label}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function EmployeeAvailability() {
  const [staff, setStaff] = useState(null);
  useEffect(() => { listShopStaff().then((l) => setStaff(Array.isArray(l) ? l : l?.content || [])).catch(() => setStaff([])); }, []);
  const list = staff || [];
  const active = list.filter((t) => t.isActive !== false && t.active !== false);
  const present = active.filter((t) => t.checkedIn === true).length;
  const onDuty = active.filter((t) => t.checkedIn === true && (t.onDuty || t.busy || t.currentJobs > 0)).length;
  const cells = [['Total Staff', active.length, '#111111'], ['Present', present, '#15803D'], ['On Duty', onDuty, '#035C6C'], ['Available', Math.max(0, present - onDuty), '#1C3D7A'], ['Absent', Math.max(0, active.length - present), '#C8211B']];
  return (
    <section className={cx(CARD, 'flex flex-wrap items-center gap-4 p-4')}>
      <div className="min-w-0 flex-1">
        <p className="mb-2 flex items-center gap-2 text-[18px] font-extrabold text-[#111111]"><Users className="h-5 w-5 text-[#035C6C]" />Employee availability</p>
        <div className="flex flex-wrap">
          {cells.map(([l, n, c], i) => (
            <div key={l} className={cx('min-w-[90px] px-3', i && 'border-l border-[#E5E7EB]')}>
              <p className="text-[13.5px] text-[#475467]">{l}</p><p className="text-[22px] font-extrabold" style={{ color: c }}>{staff ? n : '—'}</p>
            </div>
          ))}
        </div>
      </div>
      <Link href="/shop-home/employee/team/" className="inline-flex items-center gap-1.5 rounded-xl border border-[#C7E6EA] bg-[#F3FAFB] px-4 py-2.5 text-[14px] font-bold text-[#035C6C]">Manage Staff<ArrowRight className="h-4 w-4" /></Link>
    </section>
  );
}

export function PlanCard() {
  const [me, setMe] = useState(null);
  useEffect(() => { fetchSubscriptionMe().then(setMe).catch(() => setMe({})); }, []);
  const s = me?.subscription || {};
  const name = s.planName || s.planCode || s.plan || (me ? 'No active plan' : '…');
  const until = s.endDate || s.expiresAt || s.validTill || s.currentPeriodEnd;
  return (
    <section className="flex flex-wrap items-center gap-4 rounded-2xl bg-gradient-to-r from-[#035C6C] to-[#0B6E7E] p-5 text-white">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15"><Crown className="h-6 w-6 fill-[#FAA700] text-[#FAA700]" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-[20px] font-extrabold">Your Plan: {String(name).replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}</p>
        {until ? <p className="text-[14px] text-white/85">Valid till {new Date(until).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p> : null}
      </div>
      {/* Subscription is owner-only; a shop login would be sent back to the dashboard. */}
      {isOwnerSession(readShopOwner()) ? <Link href="/shop-home/settings/subscription/" className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-[14px] font-bold text-[#035C6C]">Renew Plan<ArrowRight className="h-4 w-4" /></Link> : null}
    </section>
  );
}

export function TrendingBuy({ items }) {
  const ref = useRef(null);
  const scroll = (dir) => ref.current?.scrollBy({ left: dir * 280, behavior: 'smooth' });
  return (
    <section className={cx(CARD, 'p-4')}>
      <p className="flex items-center gap-2 text-[22px] font-extrabold text-[#111111]"><ShoppingBag className="h-6 w-6 text-[#035C6C]" />Trending Buy Products</p>
      <p className="mb-3 ml-8 text-[14px] text-[#475467]">Popular devices customers are buying now.</p>
      <div className="relative">
        <button type="button" aria-label="Previous" onClick={() => scroll(-1)} className="absolute -left-1 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[#E5E7EB] bg-white shadow"><ChevronLeft className="h-5 w-5" /></button>
        <div ref={ref} className="flex snap-x gap-3 overflow-x-auto px-8 pb-1 [scrollbar-width:none]">
          {(items || []).length === 0 ? <p className="py-8 text-[14px] text-[#6B7280]">No devices listed yet.</p> : items.map((it) => (
            <div key={it.key} className="flex w-[260px] shrink-0 snap-start items-center gap-3 rounded-2xl border border-[#E5E7EB] p-3">
              <span className="flex h-28 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F8F9FA]">
                {/* eslint-disable-next-line @next/next/no-img-element -- device photo */}
                {it.image ? <img src={it.image} alt="" className="h-full w-full object-contain" /> : <Smartphone className="h-8 w-8 text-[#035C6C]" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[15px] font-extrabold text-[#111111]">{it.title}</p>
                {it.tag ? <span className="mt-1 inline-block rounded-full bg-[#E6F7F0] px-2.5 py-0.5 text-[11.5px] font-bold text-[#15803D]">{it.tag}</span> : null}
                <p className="mt-1 text-[17px] font-extrabold text-[#111111]">{it.price || '—'}</p>
                <button type="button" onClick={it.onClick} className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-[#035C6C] px-3 py-1.5 text-[12.5px] font-bold text-white">Buy Now<ArrowRight className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
        <button type="button" aria-label="Next" onClick={() => scroll(1)} className="absolute -right-1 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[#E5E7EB] bg-white shadow"><ChevronRight className="h-5 w-5" /></button>
      </div>
    </section>
  );
}

/**
 * Dashboard banner (NearGFix Partner · Buy · Sell · Repair · Grow). Text, logo and icons are HTML so the
 * banner fills any width edge to edge; only the product photo is an image (object-cover, right side).
 * Height 160 / 220 / 280px.
 */
export function PartnerBanner() {
  const FEATURES = [[Package, 'List & Sell', 'Devices'], [Wrench, 'Manage', 'Repairs'], [Truck, 'Pickup &', 'Handover'], [Boxes, 'Inventory', '& Stock']];
  return (
    <div className="relative flex w-full flex-col overflow-hidden rounded-[22px] border border-[#E6EAEE] bg-gradient-to-r from-white via-[#F2F9F9] to-[#E3F1F2] sm:h-[220px] sm:flex-row lg:h-[280px]">
      <span aria-hidden="true" className="absolute -bottom-1/2 -left-[8%] h-full w-[70%] rounded-[50%] bg-[#0E8A92]/20" />
      <span aria-hidden="true" className="absolute -bottom-[70%] left-[12%] h-full w-[55%] rounded-[50%] bg-[#0E8A92]/35" />
      <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-center px-5 py-4 sm:py-0 sm:pr-[100px] md:pl-8 lg:pl-12">
        <div className="flex items-center gap-2">
          <img src="/logo.png" alt="" className="h-7 w-7 rounded-full md:h-9 md:w-9 lg:h-11 lg:w-11" />
          <span className="leading-tight">
            <span className="flex items-center gap-1.5 text-[15px] font-extrabold text-[#111111] md:text-[19px] lg:text-[23px]">NearGFix <span className="rounded-full bg-[#0E7C86] px-2 py-0.5 text-[10px] font-bold text-white md:text-[12px]">Partner</span></span>
            <span className="block text-[10px] font-semibold text-[#111111] md:text-[12px] lg:text-[14px]">Business Platform</span>
          </span>
        </div>
        <h2 className="mt-2 text-[22px] font-extrabold leading-tight text-[#111111] sm:text-[24px] md:mt-3 md:text-[28px] lg:text-[34px] xl:text-[40px]">Buy · Sell · Repair · Grow</h2>
        <p className="mt-1 text-left text-[13px] text-[#333333] [text-align:left] lg:text-[15px] xl:text-[16px]">Manage devices, orders, pickups and inventory for your shop — all in one platform.</p>
        <div className="mt-3 hidden flex-wrap gap-x-3 gap-y-2 lg:flex xl:gap-x-5">
          {FEATURES.map(([Icon, a, b]) => (
            <span key={a} className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E5F3F5] text-[#0E7C86] xl:h-10 xl:w-10"><Icon className="h-4 w-4 xl:h-5 xl:w-5" /></span>
              <span className="text-[12.5px] font-semibold leading-tight text-[#111111]">{a}<br />{b}</span>
            </span>
          ))}
        </div>
      </div>
      <div className="relative z-10 shrink-0 sm:h-full sm:max-w-[48%]">
        <img src="/images/partner-banner-photo.webp" alt="NearGFix Partner app on laptop and phone" className="relative z-10 block h-auto w-full shrink-0 object-contain sm:h-full sm:w-auto" />
        {/* Teal swoosh across the photo edge (as in the original artwork): one continuous banner, no fade. */}
        <span aria-hidden="true" className="absolute -left-[92px] -top-[15%] z-20 hidden h-[130%] w-[110px] rounded-[50%] border-r-[18px] border-[#0E8A92] bg-[#DCEEEF] sm:block" />
      </div>
    </div>
  );
}
