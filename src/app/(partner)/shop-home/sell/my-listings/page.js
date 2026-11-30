'use client';

/**
 * /shop-home/sell/my-listings/ — My Listings (Partner app SellMyListingsScreen).
 *
 * Data (lib/buySellApi.js listingService):
 *   v2      GET /shop/marketplace/products?status=ALL (all pages) + GET /shop/buy-orders (open orders)
 *   legacy  GET /marketplace/products?type=SELL&status=… filtered to this shop (no orders)
 * Actions: PUT edit / price, PATCH status (activate, pause, publish, mark sold incl.
 * partial quantity), DELETE — each only when lib/listingRules.js allows it; the
 * server re-checks. Listings held by an open order (or RESERVED) are locked.
 * Tabs: All · Active · Order · Sold, plus Draft / Inactive when they hold rows.
 * ?tab=DRAFT etc. selects a tab (the price step's "Save as Draft" links here).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from '@/components/PortalLink';
import { useRouter, useSearchParams } from '@/lib/portalNavigation';
import {
  ArrowRight,
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Layers,
  ChevronRight,
  Copy,
  Eye,
  Filter,
  LayoutGrid,
  MoreVertical,
  Package,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Send,
  ShoppingCart,
  Tag,
  Trash2,
  Boxes,
} from 'lucide-react';

import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import StatusBadge from '@/components/shop-dashboard/StatusBadge';
import {
  ConfirmDialog,
  DetailsDialog,
  EditDialog,
  PriceDialog,
  SoldDialog,
  rupees,
  shortDate,
} from '@/components/shop-dashboard/listings/ListingDialogs';
import { buySellErrorMessage, detectSellApiMode, listingService } from '@/lib/buySellApi';
import { LISTING_STATUS } from '@/lib/buySellStatus';
import {
  SORTS,
  filterListings,
  listingActions,
  listingBrand,
  listingRef,
  normalizeListing,
  normalizeStatus,
  openOrderIndex,
  paginate,
  sortListings,
  tabCounts,
  visibleTabs,
} from '@/lib/listingRules';
import { currentSellerIds, enrichListings } from '@/lib/sellFlow';
import { groupByBatch } from '@/lib/bulkListing';
import { notifyError, notifySuccess } from '@/lib/toast';

const PAGE_SIZE = 12;
const ADD_HREF = '/shop-home/sell/select-brand';
const CATEGORIES = [
  { key: 'ALL', label: 'All' },
  { key: 'DEVICE', label: 'Devices' },
  { key: 'SPARE_PART', label: 'Spare Parts' },
  { key: 'ACCESSORY', label: 'Accessories' },
];

/* ------------------------------------------------------------------ pieces */

const STATS = [
  { tab: 'ALL', label: 'Total Listings', icon: Tag, card: 'from-[#E5F3F5] to-[#F4FAFB]', dot: 'bg-[#035C6C]' },
  { tab: 'ACTIVE', label: 'Active Listings', icon: Play, card: 'from-[#E3F6EA] to-[#F3FBF6]', dot: 'bg-[#16A34A]' },
  { tab: 'ORDER', label: 'Reserved / Order', icon: ShoppingCart, card: 'from-[#FFF1E0] to-[#FFF8F0]', dot: 'bg-[#F59E0B]' },
  { tab: 'SOLD', label: 'Sold Listings', icon: CheckCircle2, card: 'from-[#F1EAFE] to-[#F8F4FF]', dot: 'bg-[#8B5CF6]' },
];

function StatTile({ stat, value, active, onClick }) {
  const Icon = stat.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'flex items-center gap-3 rounded-2xl border bg-gradient-to-r p-4 text-left transition hover:-translate-y-0.5 sm:gap-4 sm:p-5',
        stat.card,
        active ? 'border-[#035C6C]/40 ring-2 ring-[#035C6C]/15' : 'border-[#ECECEC]',
      )}
    >
      <span className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white sm:h-12 sm:w-12', stat.dot)}>
        <Icon className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[22px] font-extrabold leading-tight text-[#111111] sm:text-[26px]">{value ?? '—'}</span>
        <span className="block truncate text-[13px] text-[#475467] sm:text-[14px]">{stat.label}</span>
      </span>
      <span className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/80 text-[#035C6C] sm:flex">
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </span>
    </button>
  );
}

function Select({ icon: Icon, label, value, options, onChange }) {
  return (
    <label className="relative flex h-11 min-w-0 items-center gap-2 rounded-full border border-[#ECECEC] bg-white pl-3.5 pr-8 text-[13.5px] text-[#111111] focus-within:border-[#035C6C]">
      <Icon className="h-4 w-4 shrink-0 text-[#475467]" aria-hidden="true" />
      <span className="whitespace-nowrap font-semibold">{label}:</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="min-w-0 cursor-pointer appearance-none truncate bg-transparent font-semibold outline-none" aria-label={label}>
        {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-[#475467]" aria-hidden="true" />
    </label>
  );
}

const DOT = { ACTIVE: 'bg-[#16A34A]', RESERVED: 'bg-[#F59E0B]', ORDER: 'bg-[#F59E0B]', SOLD: 'bg-[#8B5CF6]', DRAFT: 'bg-[#98A2B3]', INACTIVE: 'bg-[#F59E0B]' };
const PILL = { ORDER: 'bg-[#FFF1E0] text-[#B45309]', SOLD: 'bg-[#F1EAFE] text-[#6D28D9]', ACTIVE: 'bg-[#E3F6EA] text-[#15803D]' };

function CardButton({ icon: Icon, label, onClick, rule, tone = 'outline' }) {
  if (rule === false || rule === undefined) return null;
  const disabled = rule !== true;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={disabled ? rule : undefined}
      className={cx(
        'inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50',
        tone === 'primary' && 'bg-[#DDF3F2] text-[#035C6C] hover:bg-[#C9ECEA]',
        tone === 'danger' && 'border border-red-200 text-[#B91C1C] hover:bg-red-50',
        tone === 'outline' && 'border border-[#ECECEC] text-[#111111] hover:bg-[#F3F3F3]',
      )}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </button>
  );
}

function Kebab({ items }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const shown = items.filter((i) => i.rule !== false && i.rule !== undefined);
  if (!shown.length) return null;
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label="More actions" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="rounded-full p-1.5 text-[#111111] hover:bg-[#F3F3F3]">
        <MoreVertical className="h-4 w-4" />
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-52 rounded-2xl border border-[#ECECEC] bg-white p-1.5 shadow-[0_12px_32px_rgba(16,24,40,0.12)]">
          {shown.map((i) => {
            const disabled = i.rule !== true;
            return (
              <button
                key={i.label}
                type="button"
                role="menuitem"
                disabled={disabled}
                title={disabled ? i.rule : undefined}
                onClick={() => { setOpen(false); i.onClick(); }}
                className={cx('flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13.5px] font-medium hover:bg-[#F3F3F3] disabled:cursor-not-allowed disabled:opacity-50', i.danger ? 'text-[#B91C1C]' : 'text-[#111111]')}
              >
                <i.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {i.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function ListingCard({ l, order, rules, open }) {
  const s = normalizeStatus(l.status);
  const onOrder = rules.locked;
  const badgeKey = onOrder && s !== 'SOLD' ? 'ORDER' : s;
  const variant = [l.storageLabel, l.ramLabel && (/ram/i.test(l.ramLabel) ? l.ramLabel : `${l.ramLabel} RAM`), l.color].filter(Boolean).join(' • ');
  const dateLine =
    s === 'SOLD' ? ['Sold on', l.updatedAt] : onOrder ? ['Reserved on', order?.createdAt || l.updatedAt] : s === 'DRAFT' || s === 'INACTIVE' ? ['Last updated', l.updatedAt] : ['Listed on', l.createdAt || l.updatedAt];

  // Up to three main buttons per state; the rest live in the ⋮ menu.
  let buttons;
  if (s === 'DRAFT') {
    buttons = [
      { icon: Pencil, label: 'Edit', rule: rules.edit, onClick: () => open('edit', l) },
      { icon: Send, label: 'Publish', rule: rules.publish, tone: 'primary', onClick: () => open('publish', l) },
      { icon: Trash2, label: 'Delete', rule: rules.delete, tone: 'danger', onClick: () => open('delete', l) },
    ];
  } else if (s === 'SOLD' || onOrder) {
    buttons = [
      ...(order
        ? [{ icon: ShoppingCart, label: 'View Order', rule: true, onClick: () => open('order', l, order) }]
        : [{ icon: Eye, label: 'View Details', rule: true, onClick: () => open('details', l) }]),
      ...(s !== 'SOLD' ? [{ icon: CheckCircle2, label: 'Mark Sold', rule: rules.markSold, tone: 'primary', onClick: () => open('sold', l) }] : []),
    ];
  } else if (s === 'INACTIVE') {
    buttons = [
      { icon: Pencil, label: 'Edit', rule: rules.edit, onClick: () => open('edit', l) },
      { icon: Tag, label: 'Update Price', rule: rules.price, onClick: () => open('price', l) },
      { icon: Play, label: 'Activate', rule: rules.activate, tone: 'primary', onClick: () => open('activate', l) },
    ];
  } else {
    buttons = [
      { icon: Pencil, label: 'Edit', rule: rules.edit, onClick: () => open('edit', l) },
      { icon: Tag, label: 'Update Price', rule: rules.price, onClick: () => open('price', l) },
      { icon: Pause, label: 'Pause', rule: rules.pause, onClick: () => open('pause', l) },
    ];
  }

  const menu = [
    { icon: Eye, label: 'View details', rule: true, onClick: () => open('details', l) },
    ...(s === 'ACTIVE' || s === 'INACTIVE' ? [{ icon: CheckCircle2, label: 'Mark as sold', rule: rules.markSold, onClick: () => open('sold', l) }] : []),
    { icon: Pencil, label: 'Move to draft', rule: rules.moveToDraft, onClick: () => open('draft', l) },
    { icon: Trash2, label: 'Delete listing', rule: s === 'DRAFT' ? false : rules.delete, danger: true, onClick: () => open('delete', l) },
  ];

  return (
    <article className="flex flex-col rounded-2xl border border-[#ECECEC] bg-white p-3.5">
      <div className="flex items-center gap-2">
        {badgeKey === 'ORDER' || PILL[badgeKey] ? (
          <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold', PILL[badgeKey] || PILL.ORDER)}>
            <span className={cx('h-2 w-2 rounded-full', DOT[badgeKey])} />
            {badgeKey === 'ORDER' ? 'Reserved' : LISTING_STATUS[badgeKey]?.label}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <span className={cx('h-2 w-2 rounded-full', DOT[badgeKey] || 'bg-[#98A2B3]')} />
            <StatusBadge map={LISTING_STATUS} status={s} />
          </span>
        )}
        {order ? (
          <button type="button" onClick={() => open('order', l, order)} className="ml-auto truncate rounded-full border border-[#ECECEC] bg-[#F8F8F8] px-2 py-0.5 text-[11.5px] font-semibold text-[#035C6C] hover:bg-[#E5F3F5]" title="Open buyer order">
            Order #{String(order.orderNumber || String(order.id).slice(0, 8)).replace(/^#+/, '')}
          </button>
        ) : null}
        <div className={order ? '' : 'ml-auto'}>
          <Kebab items={menu} />
        </div>
      </div>

      <button type="button" onClick={() => open('details', l)} className="mt-2 flex h-40 items-center justify-center overflow-hidden rounded-xl bg-[#F3F3F3]" aria-label={`View ${l.title}`}>
        {l.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- hosted listing / catalog photo
          <img src={l.image} alt="" loading="lazy" className="h-full w-full object-contain p-2" />
        ) : (
          <Package className="h-10 w-10 text-[#035C6C]/50" aria-hidden="true" />
        )}
      </button>

      <h3 className="mt-3 line-clamp-1 text-[16px] font-extrabold text-[#111111]" title={l.title}>
        {l.brandName && !String(l.title || '').toLowerCase().startsWith(l.brandName.toLowerCase()) ? `${l.brandName} ` : ''}
        {l.title}
      </h3>
      {variant ? <p className="mt-0.5 truncate text-[13px] text-[#475467]">Variant: {variant}</p> : null}
      <p className="flex items-center gap-1 text-[13px] text-[#475467]">
        Listing ID:
        <span className="font-mono text-[12.5px]" title={l.id}>{listingRef(l.id)}…</span>
        <button
          type="button"
          aria-label="Copy full listing ID"
          title="Copy full listing ID"
          onClick={() => navigator.clipboard?.writeText(String(l.id)).then(() => notifySuccess('Listing ID copied.'), () => {})}
          className="rounded p-0.5 text-[#98A2B3] hover:bg-[#F3F3F3] hover:text-[#035C6C]"
        >
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </p>

      <dl className="mt-2.5 space-y-1.5 text-[13px] text-[#475467]">
        <div className="flex items-center gap-2"><Boxes className="h-4 w-4 shrink-0" aria-hidden="true" /><dt>{s === 'SOLD' ? 'Sold:' : 'Available:'}</dt><dd className="font-semibold text-[#111111]">{s === 'SOLD' ? l.soldQuantity || l.quantity : `${l.available ?? l.quantity}${l.quantity > (l.available ?? l.quantity) ? ` of ${l.quantity}` : ''}`}</dd></div>
        <div className="flex items-center gap-2"><Tag className="h-4 w-4 shrink-0" aria-hidden="true" /><dt>{s === 'SOLD' ? 'Sold Price:' : 'Price:'}</dt><dd className="font-semibold text-[#111111]">{rupees(l.price)}</dd></div>
        <div className="flex items-center gap-2"><Calendar className="h-4 w-4 shrink-0" aria-hidden="true" /><dt>{dateLine[0]}:</dt><dd className="font-semibold text-[#111111]">{shortDate(dateLine[1])}</dd></div>
      </dl>

      <div className="mt-auto flex gap-2 pt-3.5">
        {buttons.map((b) => <CardButton key={b.label} {...b} />)}
      </div>
    </article>
  );
}

/** Bulk batch (rows sharing a batchId) — Partner app "Bulk · N Variants / Items"; expands to the normal cards. */
function GroupCard({ g, expanded, onToggle }) {
  const first = g.listings[0];
  const price = g.lo == null ? '—' : g.lo === g.hi ? rupees(g.lo) : `From ${rupees(g.lo)} – ${rupees(g.hi)}`;
  return (
    <article className="flex flex-col rounded-2xl border border-[#035C6C]/25 bg-white p-3.5">
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E5F3F5] px-2.5 py-0.5 text-xs font-semibold text-[#035C6C]">
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          {g.label}
        </span>
        <span className="ml-auto">
          {g.status === 'MIXED' ? <span className="rounded-full bg-[#F3F3F3] px-2.5 py-0.5 text-xs font-semibold text-[#666666]">Mixed</span> : <StatusBadge map={LISTING_STATUS} status={g.status} />}
        </span>
      </div>
      <div className="mt-2 flex h-40 items-center justify-center overflow-hidden rounded-xl bg-[#F3F3F3]">
        {first?.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- hosted listing / catalog photo
          <img src={first.image} alt="" loading="lazy" className="h-full w-full object-contain p-2" />
        ) : (
          <Package className="h-10 w-10 text-[#035C6C]/50" aria-hidden="true" />
        )}
      </div>
      <h3 className="mt-3 line-clamp-1 text-[16px] font-extrabold text-[#111111]">{g.title}</h3>
      <dl className="mt-2.5 space-y-1.5 text-[13px] text-[#475467]">
        <div className="flex items-center gap-2"><Boxes className="h-4 w-4 shrink-0" aria-hidden="true" /><dt>Total quantity:</dt><dd className="font-semibold text-[#111111]">{g.qty}</dd></div>
        <div className="flex items-center gap-2"><Tag className="h-4 w-4 shrink-0" aria-hidden="true" /><dt>Price:</dt><dd className="font-semibold text-[#111111]">{price}</dd></div>
      </dl>
      <div className="mt-auto pt-3.5">
        <button type="button" onClick={onToggle} aria-expanded={expanded} className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#ECECEC] px-2 py-2 text-[13px] font-semibold text-[#111111] hover:bg-[#F3F3F3]">
          {expanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
          {expanded ? 'Hide items' : `View ${g.listings.length} items`}
        </button>
      </div>
    </article>
  );
}

function Pager({ page, totalPages, onPage }) {
  if (totalPages <= 1) return null;
  const nums = [];
  const push = (n) => nums[nums.length - 1] !== n && nums.push(n);
  for (let n = 1; n <= totalPages; n += 1) {
    if (n <= 5 || n === totalPages || Math.abs(n - page) <= 1) push(n);
    else if (nums[nums.length - 1] !== '…') nums.push('…');
  }
  const btn = 'flex h-10 min-w-[2.5rem] items-center justify-center rounded-xl border px-2 text-sm font-semibold transition disabled:opacity-40';
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center gap-1.5">
      <button type="button" className={cx(btn, 'border-[#ECECEC] bg-white')} onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
      {nums.map((n, i) =>
        n === '…' ? <span key={`e${i}`} className="px-1 text-[#98A2B3]">…</span> : (
          <button key={n} type="button" onClick={() => onPage(n)} aria-current={n === page ? 'page' : undefined} className={cx(btn, n === page ? 'border-[#035C6C] bg-[#035C6C] text-white' : 'border-[#ECECEC] bg-white text-[#111111] hover:bg-[#F3F3F3]')}>{n}</button>
        ),
      )}
      <button type="button" className={cx(btn, 'border-[#ECECEC] bg-white')} onClick={() => onPage(page + 1)} disabled={page >= totalPages} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
    </nav>
  );
}

function SkeletonCards() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-[420px] animate-pulse rounded-2xl border border-[#ECECEC] bg-[#F8F8F8]" />)}
    </div>
  );
}

/* -------------------------------------------------------------------- page */

export default function MyListingsPage() {
  const params = useSearchParams();
  const router = useRouter();
  const [mode, setMode] = useState(null);
  const [rows, setRows] = useState(null); // null = loading
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(() => String(params?.get('tab') || 'ALL').toUpperCase());
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('ALL');
  const [brand, setBrand] = useState('ALL');
  const [sort, setSort] = useState('LATEST');
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null); // { kind, listing }
  const [busy, setBusy] = useState(false);
  const [openBatch, setOpenBatch] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const m = await detectSellApiMode();
      setMode(m);
      const [{ rows: raw }, open] = await Promise.all([
        listingService.fetchAll(m, { sellerIds: currentSellerIds() }),
        listingService.openOrders(m),
      ]);
      const enriched = await enrichListings(raw.map(normalizeListing));
      setOrders(open);
      setRows(enriched);
    } catch (err) {
      setRows((cur) => cur ?? []);
      setError(buySellErrorMessage(err, 'Could not load your listings.'));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const orderIdx = useMemo(() => openOrderIndex(orders), [orders]);
  const all = useMemo(() => rows || [], [rows]);
  const counts = useMemo(() => tabCounts(all, orderIdx), [all, orderIdx]);
  const tabs = visibleTabs(counts);
  const brands = useMemo(() => [...new Set(all.map(listingBrand).filter(Boolean))].sort(), [all]);

  // A tab that disappeared (e.g. last draft published) falls back to All.
  useEffect(() => {
    if (rows && !tabs.some((t) => t.key === tab)) setTab('ALL');
  }, [rows, tabs, tab]);
  useEffect(() => setPage(1), [tab, q, category, brand, sort]);

  const filtered = useMemo(() => sortListings(filterListings(all, { tab, orderIdx, category, brand, q }), sort), [all, tab, orderIdx, category, brand, q, sort]);
  // Batches are grouped after search/filter, so a search inside a batch shows just the matching items.
  const entries = useMemo(() => groupByBatch(filtered), [filtered]);
  const view = paginate(entries, page, PAGE_SIZE);

  const open = (kind, listing, order) =>
    kind === 'order' && order?.id ? router.push(`/shop-home/sell/orders/view?id=${encodeURIComponent(order.id)}`) : setDialog({ kind, listing });
  const close = () => !busy && setDialog(null);

  async function run(fn, success) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      notifySuccess(success);
      setDialog(null);
      await load();
    } catch (err) {
      notifyError(buySellErrorMessage(err, 'That change could not be saved.'));
      // A stale card (e.g. a buyer just ordered it) is refreshed so the next try shows the real state.
      if (err?.status === 409) load();
    } finally {
      setBusy(false);
    }
  }

  const d = dialog;
  const l = d?.listing;
  const id = l?.id;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-extrabold text-[#111111] sm:text-[30px]">My Listings</h1>
          <p className="mt-0.5 text-[14px] text-[#475467]">Manage your products and listings.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/shop-home/sell/bulk" className="inline-flex items-center gap-2 rounded-xl border border-[#035C6C] px-4 py-3 text-[15px] font-bold text-[#035C6C] hover:bg-[#E5F3F5]">
            <Layers className="h-5 w-5" aria-hidden="true" />
            Bulk Listing
          </Link>
          <Link href={ADD_HREF} className="inline-flex items-center gap-2 rounded-xl bg-[#035C6C] px-5 py-3 text-[15px] font-bold text-white hover:bg-[#024A57]">
            <Plus className="h-5 w-5" aria-hidden="true" />
            Add Listing
          </Link>
        </div>
      </div>

      {mode === 'legacy' ? (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Your marketplace server is on an older version: drafts, partial sales and buyer orders are unavailable until it is updated.
        </p>
      ) : null}
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {STATS.map((s) => <StatTile key={s.tab} stat={s} value={rows ? counts[s.tab] : null} active={tab === s.tab} onClick={() => setTab(s.tab)} />)}
      </div>

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Listing status">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cx(
              'shrink-0 rounded-2xl border px-5 py-2.5 text-[14px] transition',
              tab === t.key ? 'border-[#035C6C] bg-[#E5F3F5] font-bold text-[#024A57]' : 'border-[#ECECEC] bg-white font-semibold text-[#111111] hover:bg-[#F3F3F3]',
            )}
          >
            {t.label} ({rows ? counts[t.key] : '…'})
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
        <label className="flex h-11 flex-1 items-center gap-2 rounded-full border border-[#ECECEC] bg-white px-4 focus-within:border-[#035C6C]">
          <Search className="h-4 w-4 shrink-0 text-[#98A2B3]" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by product name, listing ID, variant..." aria-label="Search listings" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#98A2B3]" />
        </label>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Select icon={Filter} label="Category" value={category} options={CATEGORIES} onChange={setCategory} />
          <Select icon={Tag} label="Status" value={tab} options={tabs.map((t) => ({ key: t.key, label: t.label }))} onChange={setTab} />
          <Select icon={LayoutGrid} label="Brand" value={brand} options={[{ key: 'ALL', label: 'All' }, ...brands.map((b) => ({ key: b, label: b }))]} onChange={setBrand} />
          <Select icon={ArrowUpDown} label="Sort" value={sort} options={SORTS.map((s) => ({ key: s.key, label: s.key === 'LATEST' ? 'Latest' : s.label }))} onChange={setSort} />
        </div>
      </div>

      {rows === null ? (
        <SkeletonCards />
      ) : view.total === 0 ? (
        <div className="rounded-3xl border border-[#ECECEC] bg-[#F8F8F8]">
          <EmptyState
            icon={Package}
            title={all.length ? 'No listings match' : 'No listings yet'}
            description={all.length ? 'Try another tab, filter or search.' : 'List a device, spare part or accessory to start selling.'}
            action={all.length ? null : <Link href={ADD_HREF} className="rounded-xl bg-[#035C6C] px-4 py-2.5 text-sm font-semibold text-white">Add Listing</Link>}
          />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {view.rows.flatMap((e) =>
            e.kind === 'single'
              ? [<ListingCard key={e.listing.id} l={e.listing} order={orderIdx.get(e.listing.id)} rules={listingActions(e.listing, { mode, orderIdx })} open={open} />]
              : [
                  <GroupCard key={e.batchId} g={e} expanded={openBatch === e.batchId} onToggle={() => setOpenBatch((b) => (b === e.batchId ? null : e.batchId))} />,
                  ...(openBatch === e.batchId
                    ? e.listings.map((row) => <ListingCard key={row.id} l={row} order={orderIdx.get(row.id)} rules={listingActions(row, { mode, orderIdx })} open={open} />)
                    : []),
                ],
          )}
        </div>
      )}

      {rows && view.total ? (
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="text-sm text-[#475467]">Showing {view.from} – {view.to} of {view.total} {entries.length === filtered.length ? 'listings' : `entries (${filtered.length} listings)`}</p>
          <Pager page={view.page} totalPages={view.totalPages} onPage={setPage} />
        </div>
      ) : null}

      {d?.kind === 'details' ? <DetailsDialog listing={l} order={orderIdx.get(id)} onClose={close} /> : null}
      {d?.kind === 'price' ? (
        <PriceDialog listing={l} busy={busy} onClose={close} onSave={(price) => run(() => listingService.update(mode, id, { price }), 'Price updated.')} />
      ) : null}
      {d?.kind === 'edit' ? (
        <EditDialog
          listing={l}
          busy={busy}
          onClose={close}
          onSave={(body, { publish } = {}) =>
            Object.keys(body).length
              ? run(() => listingService.update(mode, id, body), publish ? 'Listing published.' : 'Changes saved.')
              : setDialog(null)
          }
        />
      ) : null}
      {d?.kind === 'sold' ? (
        <SoldDialog
          listing={l}
          allowPartial={listingActions(l, { mode, orderIdx }).partialSale === true}
          busy={busy}
          onClose={close}
          onSave={(n) =>
            run(() => listingService.setStatus(mode, id, 'SOLD', n), n ? `${n} sold · ${Number(l.available ?? l.quantity) - n} left in stock.` : 'Marked as sold.')
          }
        />
      ) : null}
      {d?.kind === 'pause' ? (
        <ConfirmDialog title="Pause listing?" message="Buyers won’t see this listing until you activate it again." confirmLabel="Pause" busy={busy} onClose={close} onConfirm={() => run(() => listingService.setStatus(mode, id, 'INACTIVE'), 'Listing paused.')} />
      ) : null}
      {d?.kind === 'activate' ? (
        <ConfirmDialog title="Activate listing?" message="This listing will be visible to buyers again." confirmLabel="Activate" busy={busy} onClose={close} onConfirm={() => run(() => listingService.setStatus(mode, id, 'ACTIVE'), 'Listing is live.')} />
      ) : null}
      {d?.kind === 'publish' ? (
        <ConfirmDialog title="Publish listing?" message="This draft will go live in the NearGFix marketplace." confirmLabel="Publish" busy={busy} onClose={close} onConfirm={() => run(() => listingService.setStatus(mode, id, 'ACTIVE'), 'Listing published.')} />
      ) : null}
      {d?.kind === 'draft' ? (
        <ConfirmDialog title="Move to draft?" message="Buyers won’t see this listing until you publish it again." confirmLabel="Move to Draft" busy={busy} onClose={close} onConfirm={() => run(() => listingService.setStatus(mode, id, 'DRAFT'), 'Moved to drafts.')} />
      ) : null}
      {d?.kind === 'delete' ? (
        <ConfirmDialog
          danger
          title="Delete listing?"
          message={`“${l.title}” will be removed from the marketplace and any open enquiries closed. This can’t be undone.`}
          confirmLabel="Delete"
          busy={busy}
          onClose={close}
          onConfirm={() => run(() => listingService.remove(mode, id), 'Listing deleted.')}
        />
      ) : null}
    </div>
  );
}
