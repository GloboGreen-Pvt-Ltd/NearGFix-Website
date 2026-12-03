'use client';

/**
 * /shop-home/services/marketplace — Buy, the Partner app's Buy tab
 * (OwnerBuyListingScreen) on the web.
 *
 * Feed (lib/buyFlow.js): nearby peer listings from customers and shops within
 * 20 km of this shop (GET /marketplace/buy/nearby, nearest first) followed by
 * catalogue products (GET /marketplace/products?status=ACTIVE), without this
 * shop's own rows; seller names and cities from GET /shops.
 *
 * Top to bottom: header with the cart (badge = total quantity), search +
 * Filters (sort: Recommended / Nearest / price; seller: all / shops /
 * customers), category cards (the admin's BUY Category Menu, else the device
 * categories), the admin's "Buy" banners (else the app's Nearby Deals card),
 * the trust strip, then — while nothing narrows the list — the app's Flash
 * Deals and Trending Near You rails above the full grid.
 *
 * Categories: a listing carries its own categoryId; a catalogue product is
 * placed by its model's categoryId (the app leaves products under All only).
 * ?category=<CODE> preselects one — read from window.location so the static
 * export needs no Suspense boundary, kept in the URL with replaceState.
 *
 * Card actions, as in the app: View Details (the details page); Add to cart
 * for a catalogue product (POST /customer/cart); Contact for a peer listing.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from '@/components/PortalLink';
import { useRouter } from '@/lib/portalNavigation';
import {
  BadgeCheck,
  BadgePercent,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Laptop,
  LayoutGrid,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Lock,
  Truck,
  ShoppingCart,
  SlidersHorizontal,
  Smartphone,
  Store,
  Tablet,
  Watch,
  Wrench,
  X,
  Zap,
  CheckCircle2,
  FileText,
  UserRound,
} from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import BuyOpsPanel from '@/components/shop-dashboard/BuyOpsPanel';
import BuyBanner from '@/components/shop-dashboard/BuyBanner';
import {
  BUY_HREF,
  BUY_RADIUS_KM,
  addToCart,
  awaitingQuote,
  cartQuantity,
  contactPhoneOf,
  fetchBuyBanners,
  fetchMaster,
  formatRupees,
  getCart,
  isSparePart,
  loadBuyFeed,
  placeOf,
  priceOf,
  rememberBuyItem,
  sellerLabel,
  telHref,
} from '@/lib/buyFlow';
import { loadCatalog, resolveMediaUrl } from '@/lib/deviceImage';
import { sellCategoryArt } from '@/lib/sellFlow';
import { DEVICE_CATEGORIES, sortDeviceCategories } from '@/lib/siteContent';
import { notifyError, notifySuccess, toast } from '@/lib/toast';

const CATEGORY_ICONS = {
  MOBILE: Smartphone,
  TABLET: Tablet,
  LAPTOP: Laptop,
  SMARTWATCHES: Watch,
  AUDIO_DEVICE: Headphones,
};

// Soft per-category card tints (All first), cycled by position.
const TINTS = ['bg-pt-page', 'bg-[#EEF7FF]', 'bg-[#F5EFFF]', 'bg-[#FFF0F2]', 'bg-pt-warning-bg', 'bg-pt-page', 'bg-pt-page'];

// The app's trust strip.
const BENEFITS = [
  { icon: ShieldCheck, title: 'Verified Sellers', subtitle: '100% Trusted', card: 'from-[#E5F3F5] to-[#CFF2DA]', chip: 'from-pt-primary to-pt-primary', text: 'text-pt-primary-hover' },
  { icon: BadgePercent, title: 'Best Prices', subtitle: 'Great Discounts', card: 'from-[#EEF5FF] to-[#D6E7FF]', chip: 'from-[#5EA2FF] to-[#1570EF]', text: 'text-[#175CD3]' },
  { icon: RotateCcw, title: 'Easy Returns', subtitle: '7 Days Policy', card: 'from-[#FFF6EA] to-[#FFE3BF]', chip: 'from-[#FDB022] to-[#F79009]', text: 'text-pt-warning' },
  { icon: BadgeCheck, title: 'Warranty', subtitle: 'Brand Warranty', card: 'from-[#F5EFFF] to-[#E4D6FF]', chip: 'from-[#A48AFB] to-[#7F56D9]', text: 'text-[#6941C6]' },
  { icon: Lock, title: 'Secure Payments', subtitle: 'Safe checkout', card: 'from-[#E8FAF8] to-[#C8F1EC]', chip: 'from-[#2ED3B7] to-[#0E9384]', text: 'text-[#107569]' },
  { icon: Truck, title: 'Fast Delivery', subtitle: 'Quick doorstep handover', card: 'from-[#FFF0F3] to-[#FFD9E1]', chip: 'from-[#FD6F8E] to-[#E31B54]', text: 'text-[#C01048]' },
];

const STAGES = [
  { key: 'ALL', label: 'All' },
  { key: 'QUOTE', label: 'For Quote' },
  { key: 'PROGRESS', label: 'In Progress' },
  { key: 'DONE', label: 'Completed' },
];

const SORTS = [
  { value: 'default', label: 'Recommended' },
  { value: 'nearest', label: 'Nearest first' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
];

// Customer sell requests now live in their own section (Customer Sell Requests / Customer Requests).
const SELLERS = [
  { value: 'ALL', label: 'All Sellers' },
  { value: 'SHOP', label: 'Shops' },
];

// Spares tile art (local asset; Spares is a synthetic tab with no master-data image).
const SPARES_ART = '/images/category-spares.png';
const CONTROL = 'rounded-xl border border-pt-line bg-pt-page';
const RAIL_SIZE = 10;

const prefersReducedMotion = () => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

/** `src` is one URL or a list tried in order — a broken photo falls through to the next, then the icon. */
function Img({ src, fallbackIcon: Fallback, className = 'h-full w-full', iconClassName = 'h-10 w-10' }) {
  const list = (Array.isArray(src) ? src : [src]).filter(Boolean);
  const listKey = list.join('|');
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [listKey]);
  const current = list[index];
  if (!current) return <Fallback className={cx(iconClassName, 'text-pt-primary/50')} aria-hidden="true" />;
  // eslint-disable-next-line @next/next/no-img-element -- remote catalog photos, not app assets Next can optimize.
  return <img src={current} alt="" loading="lazy" onError={() => setIndex((i) => i + 1)} className={cx('object-contain object-center', className)} />;
}

const fallbackIconFor = (item) => (isSparePart(item) ? Wrench : CATEGORY_ICONS[item.categoryCode] || Smartphone);

/* -------------------------------------------------------------------------- */
/* Banner                                                                      */
/* -------------------------------------------------------------------------- */

/** Six trust cards (2 × 3): tinted gradient, solid icon chip beside the text, faint watermark icon. */
function Benefits() {
  return (
    <section aria-label="Why buy here" className="grid flex-1 grid-cols-2 gap-2.5">
      {BENEFITS.map(({ icon: Icon, title, subtitle, card, chip, text }) => (
        <div key={title} className={cx('relative flex items-center gap-3 overflow-hidden rounded-xl bg-gradient-to-br px-3.5 py-3', card)}>
          <Icon className={cx('pointer-events-none absolute -bottom-3 -right-3 h-16 w-16 opacity-[0.12]', text)} aria-hidden="true" />
          <span className={cx('relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-pt-card', chip)}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="relative min-w-0">
            <span className="block truncate text-pt-body font-semibold text-pt-ink">{title}</span>
            <span className={cx('block truncate text-pt-meta font-semibold', text)}>{subtitle}</span>
          </span>
        </div>
      ))}
    </section>
  );
}

/** One horizontally scrolling row with prev/next buttons (swipe on touch). */
function HScroll({ children, label }) {
  const ref = useRef(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const update = () => {
    const el = ref.current;
    if (!el) return;
    const next = { start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 };
    // Only set when it changes, so re-checking after a render can't loop.
    setEdge((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
  };
  useEffect(() => {
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  });
  const go = (dir) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: 'smooth' });
  const btn =
    'absolute top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-pt-line bg-white text-pt-ink shadow-pt-card transition hover:border-pt-primary hover:text-pt-primary sm:flex';
  return (
    <div className="relative">
      {!edge.start ? (
        <button type="button" onClick={() => go(-1)} aria-label={`Scroll ${label} left`} className={cx(btn, '-left-3')}>
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
      ) : null}
      <div ref={ref} onScroll={update} className="flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:thin]">
        {children}
      </div>
      {!edge.end ? (
        <button type="button" onClick={() => go(1)} aria-label={`Scroll ${label} right`} className={cx(btn, '-right-3')}>
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Cards                                                                       */
/* -------------------------------------------------------------------------- */

function PriceTag({ item, className }) {
  if (awaitingQuote(item)) return <span className={cx('font-semibold text-pt-warning', className)}>Awaiting quote</span>;
  const price = priceOf(item);
  return <span className={cx('font-semibold text-pt-primary-hover', className)}>{price > 0 ? formatRupees(price) : '—'}</span>;
}

function SellerBadge({ item }) {
  const customer = item.sellerType === 'CUSTOMER';
  return (
    <span className={cx('rounded-full px-2 py-0.5 text-pt-meta font-semibold uppercase tracking-wide shadow-sm', customer ? 'bg-[#EEF4FF] text-[#3538CD]' : 'bg-white text-pt-primary-hover')}>
      {customer ? 'Customer' : 'Shop'}
    </span>
  );
}

/** The browsing card — the app's list card: photo, seller, name, condition, place, distance, price and two actions. */
/**
 * App OwnerBuyHomeScreen HomeLeadCard: one tap target (opens Product Details / the listing);
 * photo · name · colour | RAM | storage • condition · status tag + city • distance · price or (Open for Quote).
 */
function BuyCard({ item, onOpen, tag }) {
  const name = item.productName || 'Device';
  const specs = [[item.color, item.ramLabel, item.storageLabel].filter(Boolean).join(' | '), item.condition].filter(Boolean).join('  •  ');
  const km = item.distanceKm != null ? Number(item.distanceKm) : null;
  const dist = km != null && Number.isFinite(km) && km > 0 ? `${km < 10 ? Math.round(km * 10) / 10 : Math.round(km)} km` : null;
  const place = [item.city || item.state || null, dist].filter(Boolean).join(' • ');
  const price = Number(item.expectedPrice) > 0 ? formatRupees(item.expectedPrice) : null;
  const t = tag || (String(item.sellerType || '').toUpperCase() === 'CUSTOMER' ? { text: 'For Customer', cls: 'bg-[#FFF1E0] text-[#B45309]', Icon: UserRound } : { text: 'Shop Listing', cls: 'bg-[#E7F6EE] text-[#0B6B4B]', Icon: Store });
  const TagIcon = t.Icon || FileText;
  return (
    <button type="button" onClick={onOpen} aria-label={name} className="flex w-full items-center gap-3 rounded-xl border border-pt-line bg-white p-3 text-left shadow-pt-card transition hover:border-pt-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pt-primary">
      <span className="flex h-[104px] w-[104px] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white">
        <Img src={item.images} fallbackIcon={fallbackIconFor(item)} className="h-[88%] w-[88%]" iconClassName="h-8 w-8" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-pt-sub font-semibold text-pt-ink" title={name}>{name}</span>
        {specs ? <span className="mt-0.5 block truncate text-pt-meta text-[#4B5563]">{specs}</span> : null}
        <span className="mt-1.5 flex min-w-0 items-center gap-2">
          <span className={cx('inline-flex max-w-[58%] shrink-0 items-center gap-1 rounded-[7px] px-2 py-0.5 text-pt-meta font-semibold', t.cls)}>
            <TagIcon className="h-3 w-3 shrink-0" strokeWidth={2.2} aria-hidden="true" /><span className="truncate">{t.text}</span>
          </span>
          {isSparePart(item) ? <span className="shrink-0 rounded-[7px] bg-pt-warning-bg px-1.5 py-0.5 text-pt-meta font-semibold text-pt-warning">Spare part</span> : null}
          {place ? <span className="flex min-w-0 items-center gap-1 text-pt-meta text-pt-muted"><MapPin className="h-3 w-3 shrink-0" aria-hidden="true" /><span className="truncate">{place}</span></span> : null}
        </span>
        <span className="mt-1.5 block truncate">
          {price ? <span className="text-pt-section font-semibold text-pt-primary">{price}</span> : <span className="text-pt-label font-bold text-[#E08A00]">(Open for Quote)</span>}
        </span>
      </span>
    </button>
  );
}

/** A rail card — the app's Deal / Trending card. A catalogue product gets a quick "+" (add to cart). */
function RailCard({ item, onOpen, onAdd, adding }) {
  const name = item.productName || 'Untitled';
  const sub = [item.condition, item.description].filter(Boolean).join(' · ');
  return (
    <div className="relative w-[150px] shrink-0 snap-start">
      <button
        type="button"
        onClick={onOpen}
        className="flex h-full w-full flex-col overflow-hidden rounded-xl border border-pt-line bg-white text-left transition hover:border-pt-line"
      >
        <span className="flex h-20 w-full items-center justify-center bg-pt-page p-2">
          <Img src={item.images} fallbackIcon={fallbackIconFor(item)} iconClassName="h-9 w-9" />
        </span>
        <span className="flex flex-1 flex-col p-3">
          <span className="line-clamp-2 text-pt-label font-bold leading-snug text-pt-ink">{name}</span>
          {sub ? <span className="mt-0.5 truncate text-pt-meta text-pt-muted">{sub}</span> : null}
          <span className="mt-1 truncate text-pt-meta font-semibold text-pt-muted">{sellerLabel(item)}</span>
          <span className="mt-auto flex items-end justify-between gap-2 pt-2">
            <PriceTag item={item} className="text-pt-body" />
            {item.distanceKm != null ? (
              <span className="flex shrink-0 items-center gap-0.5 text-pt-meta text-pt-muted">
                <Navigation className="h-3 w-3" aria-hidden="true" />
                {item.distanceKm} km
              </span>
            ) : null}
          </span>
        </span>
      </button>
      {item.source === 'product' ? (
        <button
          type="button"
          onClick={onAdd}
          disabled={adding}
          aria-label={`Add ${name} to cart`}
          className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-pt-primary text-white shadow-sm transition hover:bg-pt-primary-hover disabled:opacity-60"
        >
          {adding ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
        </button>
      ) : null}
    </div>
  );
}

function Rail({ title, items, onViewAll, renderItem }) {
  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-pt-card font-semibold tracking-tight text-pt-ink">{title}</h2>
        <button type="button" onClick={onViewAll} className="inline-flex items-center gap-0.5 text-pt-label font-bold text-pt-primary hover:underline">
          View all
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="flex snap-x gap-3 overflow-x-auto pb-1 [scrollbar-width:thin]">{items.map(renderItem)}</div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Page                                                                        */
/* -------------------------------------------------------------------------- */

export default function MarketplacePage() {
  const router = useRouter();
  const gridRef = useRef(null);
  const [categories, setCategories] = useState(() => (Array.isArray(DEVICE_CATEGORIES) ? DEVICE_CATEGORIES : []));
  const [items, setItems] = useState([]);
  const [customerRequests, setCustomerRequests] = useState([]);
  const [located, setLocated] = useState(true);
  const [catalog, setCatalog] = useState({ brands: new Map(), modelsById: new Map() });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [active, setActive] = useState('ALL');
  const [query, setQuery] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [sellerFilter, setSellerFilter] = useState('ALL');
  const [sort, setSort] = useState('default');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [banners, setBanners] = useState([]);
  const [cartCount, setCartCount] = useState(0);
  const [ops, setOps] = useState(null); // { quotes, purchases } from BuyOpsPanel (same APIs as the app)
  const [stage, setStage] = useState('ALL');
  const [addingId, setAddingId] = useState(null);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('category');
    if (code) setActive(code.toUpperCase());
  }, []);

  // Category cards = the BUY rows of the admin's Category Menu (active, by
  // sortOrder, with their own images), each matched to its device category by
  // name ("Buy Mobile" -> Mobile). null = not loaded / failed, in which case
  // the device categories themselves are the cards.
  const [buyMenu, setBuyMenu] = useState(null);
  useEffect(() => {
    fetchMaster('/master/category-menu')
      .then((rows) => {
        if (!Array.isArray(rows)) return;
        setBuyMenu(
          rows
            .filter((r) => String(r.categoryType).toUpperCase() === 'BUY' && r.isActive !== false)
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
        );
      })
      .catch(() => {});
    fetchMaster('/master/device-categories')
      .then((rows) => {
        if (!Array.isArray(rows) || !rows.length) return;
        const list = sortDeviceCategories(rows.filter((c) => c.isActive !== false));
        if (Array.isArray(list) && list.length) setCategories(list);
      })
      .catch(() => {});
    fetchBuyBanners().then(setBanners);
    getCart()
      .then((rows) => setCartCount(cartQuantity(rows)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    loadBuyFeed()
      .then(async (feed) => {
        const cat = await loadCatalog(feed.items.map((it) => it.brandId).filter(Boolean));
        if (!alive) return;
        // Shop listings browse here; customer sell requests are quoted from Customer Requests.
        setItems(feed.items.filter((it) => it.sellerType !== 'CUSTOMER'));
        setCustomerRequests(feed.items.filter((it) => it.sellerType === 'CUSTOMER' && it.source === 'listing'));
        setLocated(feed.located);
        setCatalog(cat);
      })
      .catch((err) => alive && setError(err.message || 'Failed to load listings'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  function selectCategory(code) {
    setActive(code);
    setBrandFilter('');
    const url = new URL(window.location.href);
    if (code === 'ALL') url.searchParams.delete('category');
    else url.searchParams.set('category', code);
    window.history.replaceState(null, '', url);
  }

  // Brand, model name, category and a photo for each row from the master catalogue.
  const rows = useMemo(() => {
    const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase();
    return items.map((it) => {
      const model = it.modelId ? catalog.modelsById.get(String(it.modelId)) : null;
      const brandId = it.brandId || model?.brandId || null;
      const brand = brandId ? catalog.brands.get(String(brandId)) : null;
      // A listing's categoryId may be the device category's id, code or name;
      // when it matches nothing, its model's category places it instead.
      const matchCategory = (v) =>
        v == null || v === ''
          ? null
          : categories.find((c) => sameId(c.id, v) || sameId(c.code, v) || sameId(c.name, v)) || null;
      const category = matchCategory(it.categoryId) || matchCategory(it.categoryCode) || matchCategory(it.category) || matchCategory(model?.categoryId);
      const modelImage = resolveMediaUrl(model?.imageUrl) || (model?.imageBase64 ? `data:image/png;base64,${model.imageBase64}` : null);
      // Seller photo first, then any extra photos, then the catalogue model photo.
      const images = [...new Set([it.productImage, ...(Array.isArray(it.extraImageUrls) ? it.extraImageUrls : []), modelImage].filter(Boolean))];
      return {
        ...it,
        brandId,
        brandName: brand?.name || null,
        modelName: model?.name || null,
        categoryCode: category?.code || null,
        image: images[0] || null,
        images,
      };
    });
  }, [items, catalog, categories]);

  const counts = useMemo(() => {
    const c = { ALL: rows.length };
    rows.forEach((r) => {
      if (r.categoryCode) c[r.categoryCode] = (c[r.categoryCode] || 0) + 1;
    });
    return c;
  }, [rows]);

  const inCategory = useMemo(() => rows.filter((r) => active === 'ALL' || (active === 'SPARES' ? isSparePart(r) : !isSparePart(r) && r.categoryCode === active)), [rows, active]);

  // Brand options come from what's actually listed in this category.
  const brandOptions = useMemo(() => {
    const m = new Map();
    inCategory.forEach((r) => r.brandId && r.brandName && m.set(String(r.brandId), r.brandName));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [inCategory]);

  // The app's search: every word must appear somewhere on the card.
  const visible = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = inCategory.filter((r) => {
      if (brandFilter && String(r.brandId) !== brandFilter) return false;
      if (sellerFilter !== 'ALL' && (r.sellerType === 'CUSTOMER' ? 'CUSTOMER' : 'SHOP') !== sellerFilter) return false;
      if (!terms.length) return true;
      const hay = [
        r.productName, r.condition, r.description, r.shopName, r.city, r.state, r.address, r.brandName, r.modelName,
        isSparePart(r) ? 'spare part spares' : null,
        r.sellerType === 'CUSTOMER' ? 'customer' : 'shop',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
    if (sort === 'price_asc') return [...list].sort((a, b) => priceOf(a) - priceOf(b));
    if (sort === 'price_desc') return [...list].sort((a, b) => priceOf(b) - priceOf(a));
    if (sort === 'nearest') return [...list].sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9));
    return list; // Recommended: nearby listings (nearest first), then catalogue products
  }, [inCategory, query, brandFilter, sellerFilter, sort]);

  const browsing = active !== 'ALL' || Boolean(brandFilter) || Boolean(query.trim());
  const flashDeals = visible.slice(0, RAIL_SIZE);
  const trending = visible.some((r) => r.distanceKm != null)
    ? [...visible].sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9)).slice(0, RAIL_SIZE)
    : [];

  const activeCategory = categories.find((c) => c.code === active);
  const brandName = brandOptions.find(([id]) => id === brandFilter)?.[1];
  const sectionName = activeCategory?.name || brandName || (query.trim() ? 'Search results' : 'All Items');
  const activeFilters = (brandFilter ? 1 : 0) + (sellerFilter !== 'ALL' ? 1 : 0) + (sort !== 'default' ? 1 : 0);
  const menuTabs = useMemo(() => {
    if (!buyMenu) return null;
    const norm = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
    return buyMenu.map((m) => {
      const label = String(m.menuName || '').replace(/^\s*buy\s+/i, '').trim() || m.menuName;
      const device = categories.find((c) => norm(c.name) === norm(label) || norm(c.code) === norm(label).replace(/ /g, '_'));
      return { code: device?.code || `MENU_${m.id}`, name: label, imageUrl: device?.imageUrl || device?.iconUrl || m.imageUrl };
    });
  }, [buyMenu, categories]);
  // App: the BUY category menu when the admin set one up, else every device category.
  // App rail: All, the device categories, then Spares (spare-part listings only).
  const tabs = [{ code: 'ALL', name: 'All', imageUrl: null }, ...(menuTabs?.length ? menuTabs : categories).filter((c) => c.code !== 'SPARES'), { code: 'SPARES', name: 'Spares', imageUrl: null }];

  // A ?category= link to a category that isn't on the Buy menu (e.g. a switched-off one) falls back to All.
  useEffect(() => {
    if (menuTabs?.length && active !== 'ALL' && active !== 'SPARES' && !menuTabs.some((t) => t.code === active)) setActive('ALL');
  }, [menuTabs, active]);

  function clearFilters() {
    setBrandFilter('');
    setSellerFilter('ALL');
    setSort('default');
  }

  function browseAll() {
    setQuery('');
    selectCategory('ALL');
    gridRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  }

  function openDetails(item) {
    rememberBuyItem(item);
    // App: a customer's sell request opens Product Details / its quotation; shop listings the listing page.
    if (String(item.sellerType || '').toUpperCase() === 'CUSTOMER' && item.id) router.push(`/shop-home/buy/requests/view/?id=${encodeURIComponent(item.id)}`);
    else router.push(BUY_HREF.details);
  }

  async function quickAdd(item) {
    if (item.source !== 'product') {
      openDetails(item); // peer listings: contact the seller from the details page
      return;
    }
    setAddingId(item._key);
    try {
      await addToCart(item.id, 1);
      setCartCount((c) => c + 1);
      notifySuccess(`${item.productName || 'Item'} added to cart`);
    } catch (err) {
      notifyError(err, 'Could not add — try adding it from the details page.');
    } finally {
      setAddingId(null);
    }
  }

  function contact(item) {
    const phone = contactPhoneOf(item);
    if (phone) {
      window.location.href = telHref(phone);
      return;
    }
    toast(
      item.sellerType === 'CUSTOMER'
        ? 'This customer has not shared a phone number. Open View Details to see the listing.'
        : 'No contact phone available for this seller.',
      { id: `nophone:${item._key}` },
    );
  }

  const selectCls = cx(CONTROL, 'h-11 px-3 text-pt-body font-semibold text-pt-ink focus:border-pt-primary focus:outline-none');
  const cardProps = (item) => ({
    item,
    onOpen: () => openDetails(item),
    onAdd: () => quickAdd(item),
    onContact: () => contact(item),
    adding: addingId === item._key,
  });

  // App stageOf: For Quote (no accepted quote), In Progress (accepted / purchase running), Completed. Shop listings: All only.
  const quoteBy = new Map((ops?.quotes || []).map((q) => [String(q.listingId), q]));
  const buyBy = new Map((ops?.purchases || []).map((x) => [String(x.listingId || ''), x]));
  const isCustomer = (it) => String(it.sellerType || '').toUpperCase() === 'CUSTOMER';
  const stageOf = (it) => {
    if (!isCustomer(it)) return null;
    const b = buyBy.get(String(it.id));
    const st = String(b?.status || '').toUpperCase();
    if (b) return st === 'COMPLETED' ? 'DONE' : st === 'CANCELLED' ? null : 'PROGRESS';
    return String(quoteBy.get(String(it.id))?.quotationStatus || '').toUpperCase() === 'ACCEPTED' ? 'PROGRESS' : 'QUOTE';
  };
  // Customer requests carry the category id (sometimes only the code / name).
  const activeCat = categories.find((c) => String(c.code || '').toUpperCase() === active);
  const inActiveCat = (it) => String(it.categoryCode || '').toUpperCase() === active || (activeCat && [it.categoryId, it.category?.id].some((v) => v && String(v) === String(activeCat.id))) || (activeCat && String(it.categoryName || '').toLowerCase() === String(activeCat.name || '').toLowerCase());
  const needle = query.trim().toLowerCase();
  const leadsShown = customerRequests.filter((it) => (active === 'ALL' || (active === 'SPARES' ? isSparePart(it) : !isSparePart(it) && inActiveCat(it))) && (!needle || `${it.title || ''} ${it.productName || ''} ${it.description || ''}`.toLowerCase().includes(needle)));
  const feed = [...visible, ...leadsShown.filter((l) => !visible.some((v) => v._key === l._key)).map((l) => {
    // App card photo: the catalogue model image, then the customer's own photo.
    const m = l.modelId ? catalog.modelsById.get(String(l.modelId)) : null;
    const modelImg = resolveMediaUrl(m?.imageUrl) || (m?.imageBase64 ? `data:image/png;base64,${m.imageBase64}` : null);
    const own = resolveMediaUrl(l.productImage) || l.productImage || null;
    // Details page (app): the customer's own photo first, the catalogue photo after it.
    const extras = [...(Array.isArray(l.extraImageUrls) ? l.extraImageUrls : []), modelImg].filter((u) => u && u !== own);
    return { ...l, _key: l._key || `lead-${l.id}`, images: [...new Set([modelImg, own].filter(Boolean))], image: own || modelImg, extraImageUrls: [...new Set(extras)] };
  })];
  // App feed order: newest first (Recommended); the price sorts apply to the whole list.
  const when = (it) => new Date(it.createdAt || 0).getTime() || 0;
  const priceN = (it) => Number(it.expectedPrice) || 0;
  if (sort === 'price_asc') feed.sort((x, y) => priceN(x) - priceN(y));
  else if (sort === 'price_desc') feed.sort((x, y) => priceN(y) - priceN(x));
  else if (sort !== 'nearest') feed.sort((x, y) => when(y) - when(x));
  const stageCount = (k) => (k === 'ALL' ? feed.length : feed.filter((it) => stageOf(it) === k).length);
  const staged = stage === 'ALL' ? feed : feed.filter((it) => stageOf(it) === stage);
  const stageTag = (it) => {
    if (!isCustomer(it)) return null;
    const b = buyBy.get(String(it.id));
    if (b) return String(b.status).toUpperCase() === 'COMPLETED' ? { text: 'Completed', cls: 'bg-pt-success-bg text-pt-success', Icon: CheckCircle2 } : { text: 'Order in progress', cls: 'bg-[#FFF4E0] text-[#B45309]', Icon: ShoppingCart };
    const q = String(quoteBy.get(String(it.id))?.quotationStatus || '').toUpperCase();
    if (q === 'ACCEPTED') return { text: 'Quote Accepted', cls: 'bg-pt-success-bg text-pt-success', Icon: CheckCircle2 };
    if (q) return { text: 'Quote Sent', cls: 'bg-[#E8F4FB] text-[#0788C9]', Icon: FileText };
    return { text: 'For Customer', cls: 'bg-[#FFF1E0] text-[#B45309]', Icon: UserRound };
  };

  return (
    <div className="-m-4 min-h-full space-y-3 bg-white p-4 sm:-m-6 sm:space-y-4 sm:p-5 lg:p-6">
      {/* ---- Header ------------------------------------------------------ */}
      {/* Title, search, Filters and My Cart share one toolbar row. */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-2 min-w-0">
            <h1 className="text-pt-title font-semibold leading-tight tracking-tight text-pt-ink sm:text-[28px]">Buy</h1>
            <p className="text-pt-label text-pt-muted">Source devices and spares</p>
          </div>
          <label className={cx(CONTROL, 'order-last flex h-10 w-full min-w-0 items-center gap-2.5 px-3.5 transition sm:order-none sm:w-auto sm:flex-1 focus-within:border-pt-primary focus-within:ring-4 focus-within:ring-pt-primary/10')}>
            <Search className="h-4 w-4 shrink-0 text-[#98A2B3]" aria-hidden="true" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search mobiles, spares, accessories..."
              aria-label="Search marketplace"
              className="min-w-0 flex-1 bg-transparent text-pt-body text-pt-ink outline-none placeholder:text-[#98A2B3]"
            />
            {query ? (
              <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="-m-1.5 shrink-0 p-1.5 text-[#98A2B3] hover:text-pt-ink">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </label>
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            className={cx(
              CONTROL,
              'inline-flex h-10 shrink-0 items-center gap-2 px-3 text-pt-label font-bold transition sm:px-3.5',
              filtersOpen || activeFilters ? 'border-pt-primary bg-pt-page text-pt-primary-hover' : 'text-pt-ink hover:border-pt-primary',
            )}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Filters</span>
            {activeFilters ? <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-pt-primary px-1 text-pt-meta text-white">{activeFilters}</span> : null}
          </button>
          <Link
            href={BUY_HREF.cart}
            aria-label={`My cart${cartCount ? `, ${cartCount} item${cartCount === 1 ? '' : 's'}` : ''}`}
            className="relative inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-pt-line bg-white px-3.5 text-pt-label font-bold text-pt-ink transition hover:border-pt-primary hover:text-pt-primary"
          >
            <ShoppingCart className="h-5 w-5" aria-hidden="true" />
            <span className="hidden sm:inline">My Cart</span>
            {cartCount ? (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-[#D92D20] px-1 text-pt-meta font-semibold text-white">
                {cartCount > 9 ? '9+' : cartCount}
              </span>
            ) : null}
          </Link>
        </div>

        {filtersOpen ? (
          <div className={cx(CONTROL, 'flex flex-wrap items-end gap-3 p-4')}>
            <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-pt-meta font-bold uppercase tracking-wide text-pt-muted">
              Sort by
              <select value={sort} onChange={(e) => setSort(e.target.value)} className={selectCls}>
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-pt-meta font-bold uppercase tracking-wide text-pt-muted">
              Brand
              <select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)} className={selectCls}>
                <option value="">All brands</option>
                {brandOptions.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="flex min-w-[240px] flex-1 flex-col gap-1">
              <legend className="mb-1 text-pt-meta font-bold uppercase tracking-wide text-pt-muted">Seller</legend>
              <div className="flex gap-1.5">
                {SELLERS.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    aria-pressed={sellerFilter === s.value}
                    onClick={() => setSellerFilter(s.value)}
                    className={cx(
                      'h-11 flex-1 rounded-lg border px-2 text-pt-label font-bold transition',
                      sellerFilter === s.value ? 'border-pt-primary bg-pt-tint text-pt-primary-hover' : 'border-pt-line bg-white text-pt-ink hover:border-pt-line',
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </fieldset>
            <button
              type="button"
              onClick={clearFilters}
              disabled={!activeFilters}
              className="h-11 rounded-xl px-4 text-pt-body font-bold text-pt-primary-hover transition hover:bg-pt-page disabled:cursor-not-allowed disabled:text-[#98A2B3] disabled:hover:bg-transparent"
            >
              Clear all
            </button>
          </div>
        ) : null}
      </div>

      <BuyBanner banners={banners} onBrowse={browseAll} />

      {/* ---- Category cards ----------------------------------------------
          Fixed-size tiles spread edge to edge when they fit (space-between
          falls back to start once they overflow, so narrow screens scroll).
          A short menu stays left-aligned rather than flinging two tiles to
          opposite ends. */}
      <div
        role="tablist"
        aria-label="Categories"
        className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((c, i) => {
          const selected = active === c.code;
          const Fallback = c.code === 'ALL' ? LayoutGrid : c.code === 'SPARES' ? Wrench : CATEGORY_ICONS[c.code] || Smartphone;
          return (
            <button
              key={c.code}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => selectCategory(c.code)}
              className="group flex w-[84px] shrink-0 flex-col items-center"
            >
              <span className={cx('flex h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-xl bg-white p-2 shadow-pt-card transition lg:h-[76px] lg:w-[76px]', selected ? 'border-[2.5px] border-pt-primary' : 'border border-[#F0F0F0] group-hover:border-pt-primary/40')}>
                <Img src={[c.code === 'SPARES' ? SPARES_ART : null, resolveMediaUrl(c.imageUrl), sellCategoryArt(c.code), sellCategoryArt(c.name)].filter(Boolean)} fallbackIcon={Fallback} iconClassName={cx('h-8 w-8', c.code === 'ALL' && 'text-pt-primary')} />
              </span>
              <span className={cx('mt-1.5 line-clamp-2 w-full text-center text-pt-meta leading-tight', selected ? 'font-semibold text-pt-primary' : 'font-semibold text-pt-primary/90')}>{c.name}</span>
            </button>
          );
        })}
      </div>

      <BuyOpsPanel requests={customerRequests} loading={loading} onOps={setOps} />

      {error ? <ErrorBanner message={error} onRetry={() => setReloadKey((k) => k + 1)} /> : null}

      {/* ---- Section header + products ------------------------------------ */}
      <section ref={gridRef} className="scroll-mt-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-pt-section font-semibold tracking-tight text-pt-ink sm:text-pt-section">Top Listings</h2>
          <Link href="/shop-home/buy/requests?tab=ALL" className="ml-auto inline-flex items-center gap-1 text-pt-body font-semibold text-pt-primary sm:text-pt-sub">View All <ChevronRight className="h-4 w-4" aria-hidden="true" /></Link>
          <select
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            aria-label="Filter by brand"
            disabled={!brandOptions.length}
            className={cx(selectCls, 'h-10 min-w-[150px] disabled:cursor-not-allowed disabled:text-[#98A2B3]')}
          >
            <option value="">Brand</option>
            {brandOptions.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="tablist" aria-label="Listing status" className="flex max-w-full gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {STAGES.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={stage === t.key} onClick={() => setStage(t.key)} className={cx('shrink-0 rounded-full border px-3.5 py-1.5 text-pt-label font-bold transition', stage === t.key ? 'border-pt-primary bg-pt-primary text-white' : 'border-pt-line bg-white text-pt-ink hover:border-pt-primary/40')}>
              {t.label} ({loading ? '…' : stageCount(t.key)})
            </button>
          ))}
        </div>
        {!loading && !error ? (
          <p className="flex items-center gap-1.5 text-pt-meta text-pt-muted">
            <MapPin className="h-3.5 w-3.5 text-pt-primary" aria-hidden="true" />
            {located
              ? `Listings within ${BUY_RADIUS_KM} km of your shop, plus shop catalogue items.`
              : "Add your shop's location to see the listings nearest to you."}
          </p>
        ) : null}
        </div>

        {loading ? (
          <div className="flex gap-3 overflow-hidden">
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} className="h-[300px] w-[240px] shrink-0 animate-pulse rounded-xl border border-pt-line bg-pt-page" />
            ))}
          </div>
        ) : error ? null : staged.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl border border-pt-line bg-pt-page px-4 py-14 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-xl bg-pt-page text-pt-primary">
              <Store className="h-8 w-8" aria-hidden="true" />
            </span>
            <p className="mt-4 text-pt-sub font-semibold text-pt-ink">
              {query || activeFilters
                ? 'No items match your search'
                : `No ${brandName ? `${brandName} ` : ''}${activeCategory ? `${activeCategory.name.toLowerCase()} ` : ''}products available`}
            </p>
            <p className="mt-1 max-w-md text-pt-body text-pt-muted">
              {query || activeFilters ? 'Try a different search term, brand or filter.' : 'Listings from customers & shops and shop catalogue items will show up here.'}
            </p>
            {query || activeFilters ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  clearFilters();
                }}
                className="mt-4 rounded-xl border border-pt-line bg-white px-4 py-2 text-pt-body font-bold text-pt-primary-hover transition hover:bg-pt-page"
              >
                Clear search &amp; filters
              </button>
            ) : null}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {staged.map((it) => <BuyCard key={it._key} {...cardProps(it)} tag={stageTag(it)} />)}
          </div>
        )}
      </section>
    </div>
  );
}
