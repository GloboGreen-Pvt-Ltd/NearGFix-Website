'use client';

/**
 * Sell Home — the Partner App OwnerSellHubScreen on the web, in its order:
 *   1. "Sell" + shop name
 *   2. the admin "Sell" banners (fetchSellBanners), else the app's built-in
 *      "Buy & Sell with NearGFix" banner → Add Listing
 *   3. quick actions with live counters (SellQuickAccess)
 *   4. Recent Listings — this shop's latest listings (fetchMySellListings), See All → My Listings
 * Fluid width with 24px side padding; no mock data.
 */

import { useEffect, useState } from 'react';
import Link from '@/components/PortalLink';
import { Check, ChevronRight, LayoutGrid, Package, Plus, Search, Smartphone, Tag, Users, X } from 'lucide-react';

import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import SellQuickAccess from '@/components/shop-dashboard/SellQuickAccess';
import PromoBanner from '@/components/shop-dashboard/PromoBanner';
import { DEVICE_CATEGORIES, sortDeviceCategories } from '@/lib/siteContent';
import { fetchMaster } from '@/lib/buyFlow';
import { resolveMediaUrl } from '@/lib/deviceImage';
import { fetchMySellListings, sellCategoryArt } from '@/lib/sellFlow';

const START_HREF = '/shop-home/sell/add-listing';
const RECENT_LIMIT = 6; // app: listMyListings size 6
const RECENT_GRID = 'grid grid-cols-1 gap-4 md:grid-cols-2 min-[1800px]:grid-cols-3';

/** Brand + model, without doubling the brand when the model name already starts with it. */
function listingName(p) {
  const brand = String(p.brandName || '').trim();
  const model = String(p.modelName || p.title || '').trim();
  if (!model) return brand || 'Listed device';
  return !brand || model.toLowerCase().startsWith(brand.toLowerCase()) ? model : `${brand} ${model}`;
}



const formatPrice = (price) => (price != null && price !== '' && Number.isFinite(Number(price)) ? `₹${Number(price).toLocaleString('en-IN')}` : '—');


/* -------------------------------------------------------------------------- */
/* 2. Sell banner / fallback hero                                              */
/* -------------------------------------------------------------------------- */



const STATUS = {
  ACTIVE: { label: 'Active', cls: 'bg-pt-success', check: true },
  RESERVED: { label: 'Reserved', cls: 'bg-pt-primary' },
  ORDER: { label: 'Reserved', cls: 'bg-pt-primary' },
  SOLD: { label: 'Sold', cls: 'bg-pt-ink' },
  COMPLETED: { label: 'Sold', cls: 'bg-pt-ink' },
  DRAFT: { label: 'Draft', cls: 'bg-pt-muted' },
  INACTIVE: { label: 'Inactive', cls: 'bg-pt-muted' },
};
const statusOf = (s) => {
  const k = String(s || 'ACTIVE').toUpperCase();
  return STATUS[k] || { label: k.charAt(0) + k.slice(1).toLowerCase().replace(/_/g, ' '), cls: 'bg-pt-muted' };
};
const conditionLine = (p) => p.conditionLabel || [p.storageLabel, p.ramLabel, p.color].filter(Boolean).join(' · ');

function RecentCard({ p }) {
  const [broken, setBroken] = useState(false);
  const st = statusOf(p.status);
  const name = listingName(p);
  const cond = conditionLine(p);
  return (
    <Link href="/shop-home/sell/my-listings" className="flex min-w-0 items-center gap-3 rounded-xl border border-pt-line bg-white p-2.5 shadow-[0_2px_10px_rgba(3,92,108,0.06)] transition hover:border-pt-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pt-primary sm:gap-4">
      <span className="relative flex aspect-[5/3] w-[42%] max-w-[250px] shrink-0 items-center justify-center overflow-hidden rounded-[14px] bg-pt-page">
        {p.image && !broken ? (
          // eslint-disable-next-line @next/next/no-img-element -- listing photo.
          <img src={p.image} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />
        ) : (
          <Package className="h-8 w-8 text-pt-primary/60" aria-hidden="true" />
        )}
        <span className={cx('absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white sm:text-[12.5px]', st.cls)}>
          {st.check ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
          {st.label}
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[14px] font-semibold leading-snug text-pt-ink sm:text-[16px]" title={name}>{name}</span>
        {cond ? <span className="mt-0.5 block truncate text-[12px] text-pt-muted sm:text-[14px]">{cond}</span> : null}
        <span className="mt-1 block truncate text-[17px] font-semibold text-pt-primary sm:text-[20px]">{formatPrice(p.price)}</span>
      </span>
    </Link>
  );
}

/** Category image: master-data image, then the app art, then an icon. */
function CategoryArt({ c }) {
  const srcs = [resolveMediaUrl(c.imageUrl), sellCategoryArt(c.code), sellCategoryArt(c.name)].filter(Boolean);
  const [i, setI] = useState(0);
  if (i >= srcs.length) return <Smartphone className="h-8 w-8 text-pt-muted" aria-hidden="true" />;
  // eslint-disable-next-line @next/next/no-img-element -- category art from master data / CDN.
  return <img src={srcs[i]} alt="" onError={() => setI((n) => n + 1)} className="h-full w-full object-contain" />;
}

function shopNameFromSession() {
  try {
    return JSON.parse(window.localStorage.getItem('ggfix_shop_owner') || '{}')?.shopName || '';
  } catch {
    return '';
  }
}

export default function SellHome() {
  const [shopName, setShopName] = useState('');
  const [listings, setListings] = useState(null); // null = loading
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => setShopName(shopNameFromSession()), []);
  useEffect(() => {
    let alive = true;
    setListings(null);
    setError('');
    fetchMySellListings()
      .then((rows) => alive && setListings(Array.isArray(rows) ? rows : []))
      .catch((err) => alive && setError(err.message || 'Could not load your listings.'));
    return () => { alive = false; };
  }, [reloadKey]);

  const [query, setQuery] = useState('');
  const [categories, setCategories] = useState(() => (Array.isArray(DEVICE_CATEGORIES) ? DEVICE_CATEGORIES : []));
  useEffect(() => {
    fetchMaster('/master/device-categories')
      .then((rows) => {
        if (!Array.isArray(rows) || !rows.length) return;
        const list = sortDeviceCategories(rows.filter((c) => c.isActive !== false));
        if (Array.isArray(list) && list.length) setCategories(list);
      })
      .catch(() => {});
  }, []);
  const q = query.trim().toLowerCase();
  // Search filters this shop's listings (name, condition, price).
  const matching = (listings || []).filter((p) => !q || [listingName(p), conditionLine(p), String(p.price ?? '')].some((s) => String(s).toLowerCase().includes(q)));
  const recent = matching.slice(0, q ? 24 : RECENT_LIMIT);

  return (
    <div className="w-full space-y-3 bg-white px-4 py-5 sm:space-y-4 sm:px-6 sm:py-6">
      {/* Same toolbar as Buy Home: title, search, primary action. */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-2 min-w-0">
          <h1 className="text-pt-title text-pt-ink">Sell</h1>
          <p className="text-pt-label text-pt-muted">{shopName ? `List and sell devices · ${shopName}` : 'List and sell devices'}</p>
        </div>
        <label className="order-last flex h-10 w-full min-w-0 items-center gap-2.5 rounded-xl border border-pt-line bg-pt-page px-3.5 transition focus-within:border-pt-primary focus-within:ring-4 focus-within:ring-pt-primary/10 sm:order-none sm:w-auto sm:flex-1">
          <Search className="h-4 w-4 shrink-0 text-[#98A2B3]" aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your listings..." aria-label="Search your listings" className="min-w-0 flex-1 bg-transparent text-pt-body text-pt-ink outline-none placeholder:text-[#98A2B3]" />
          {query ? <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="-m-1.5 shrink-0 p-1.5 text-[#98A2B3] hover:text-pt-ink"><X className="h-4 w-4" aria-hidden="true" /></button> : null}
        </label>
        <Link href={START_HREF} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-pt-primary px-4 text-pt-btn text-white hover:bg-pt-primary-hover"><Plus className="h-4 w-4" aria-hidden="true" />Add Listing</Link>
      </div>

      <PromoBanner title="Sell Devices" accent="With Confidence" description="List refurbished devices, manage enquiries and fulfill customer orders with ease." cta="Start Selling" href={START_HREF} pills={[[Tag, 'Easy Listing'], [Users, 'Better Reach'], [Package, 'Quick Fulfillment']]} image="/images/sell-banner-products.webp" imageAlt="Phone, laptop, tablet, smartwatch and a marketplace app ready for resale" />

      {/* Category tiles (as on Buy Home): a category opens Sell a Device at its brands. */}
      <div aria-label="Sell by category" className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <Link href={START_HREF} className="group flex w-[84px] shrink-0 flex-col items-center">
          <span className="flex h-[72px] w-[72px] items-center justify-center rounded-xl border-[2.5px] border-pt-primary bg-white shadow-pt-card lg:h-[76px] lg:w-[76px]"><LayoutGrid className="h-8 w-8 text-pt-primary" aria-hidden="true" /></span>
          <span className="mt-1.5 text-center text-pt-meta font-semibold text-pt-primary">All</span>
        </Link>
        {categories.map((c) => (
          <Link key={c.code} href={`/shop-home/sell/select-brand/?category=${encodeURIComponent(c.code)}`} className="group flex w-[84px] shrink-0 flex-col items-center">
            <span className="flex h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-xl border border-[#F0F0F0] bg-white p-2 shadow-pt-card transition group-hover:border-pt-primary/40 lg:h-[76px] lg:w-[76px]">
              <CategoryArt c={c} />
            </span>
            <span className="mt-1.5 line-clamp-2 w-full text-center text-pt-meta font-semibold leading-tight text-pt-primary/90">{c.name}</span>
          </Link>
        ))}
      </div>

      <SellQuickAccess listings={listings} />

      <section aria-labelledby="sell-recent-title">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 id="sell-recent-title" className="text-pt-section text-pt-ink">{q ? 'Search Results' : 'Recent Listings'}</h2>
            <p className="text-pt-meta text-pt-muted">{q ? `${matching.length} listing${matching.length === 1 ? '' : 's'} match “${query.trim()}”` : 'Devices and parts you’ve listed'}</p>
          </div>
          {recent.length ? (
            <Link href="/shop-home/sell/my-listings" className="inline-flex shrink-0 items-center gap-0.5 text-pt-btn text-pt-primary">
              View All <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
        {error ? (
          <ErrorBanner message={error} onRetry={() => setReloadKey((k) => k + 1)} />
        ) : listings === null ? (
          <div className={RECENT_GRID} aria-hidden="true">
            {[0, 1, 2].map((i) => <div key={i} className="h-[128px] animate-pulse rounded-xl bg-[#F3F3F3]" />)}
          </div>
        ) : recent.length ? (
          <div className={RECENT_GRID}>{recent.map((p) => <RecentCard key={p.id} p={p} />)}</div>
        ) : (
          <div className="rounded-xl border border-pt-line bg-pt-page">
            <EmptyState icon={Package} tone="muted" title={q ? 'No matching listings' : 'No listings yet'} description={q ? 'Try another device name or price.' : 'Tap Add Listing to list your first device or part.'} />
          </div>
        )}
      </section>
    </div>
  );
}
