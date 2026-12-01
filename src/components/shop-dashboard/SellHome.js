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
import { ArrowRight, Check, ChevronLeft, ChevronRight, Package } from 'lucide-react';

import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import SellQuickAccess from '@/components/shop-dashboard/SellQuickAccess';
import { BANNER_INTERVAL_MS } from '@/lib/siteContent';
import { fetchMySellListings, fetchSellBanners, sellCategoryArt } from '@/lib/sellFlow';

const START_HREF = '/shop-home/sell/add-listing';
const RECENT_LIMIT = 6; // app: listMyListings size 6
const RECENT_GRID = 'grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4';

/** Brand + model, without doubling the brand when the model name already starts with it. */
function listingName(p) {
  const brand = String(p.brandName || '').trim();
  const model = String(p.modelName || p.title || '').trim();
  if (!model) return brand || 'Listed device';
  return !brand || model.toLowerCase().startsWith(brand.toLowerCase()) ? model : `${brand} ${model}`;
}



const formatPrice = (price) => (price != null && price !== '' && Number.isFinite(Number(price)) ? `₹${Number(price).toLocaleString('en-IN')}` : '—');

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/* -------------------------------------------------------------------------- */
/* 2. Sell banner / fallback hero                                              */
/* -------------------------------------------------------------------------- */

/** The admin's Sell banner(s). Each image keeps its own aspect ratio — never cropped. */
function SellBanner({ banners, startHref, onBroken }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = banners.length;
  const current = Math.min(index, count - 1);

  useEffect(() => {
    if (count < 2 || paused || prefersReducedMotion()) return undefined;
    const t = setTimeout(() => setIndex((i) => (i + 1) % count), BANNER_INTERVAL_MS);
    return () => clearTimeout(t);
  }, [count, current, paused]);

  // All slides share one grid cell, so the frame is as tall as the tallest
  // image at full width and every slide shows whole.
  const slides = banners.map((b, i) => (
    <div
      key={b.id || b.src}
      aria-hidden={i === current ? undefined : 'true'}
      className={cx(
        'col-start-1 row-start-1 flex items-center transition-opacity duration-700 motion-reduce:transition-none',
        i === current ? 'opacity-100' : 'pointer-events-none opacity-0',
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- admin banner from the media service, not an app asset. */}
      <img
        src={b.src}
        alt={i === current ? 'Sell on NearGFix' : ''}
        loading={i === 0 ? 'eager' : 'lazy'}
        decoding="async"
        onError={() => onBroken(b.id)}
        className="block h-auto w-full"
      />
    </div>
  ));
  const frame = 'grid overflow-hidden rounded-[20px] border border-[#ECECEC] bg-[#F8F8F8]';

  return (
    <section aria-label="Sell offers" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      {startHref ? (
        <Link href={startHref} aria-label="Start selling" className={cx(frame, 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#035C6C] focus-visible:ring-offset-2')}>
          {slides}
        </Link>
      ) : (
        <div className={frame}>{slides}</div>
      )}
      {count > 1 ? (
        <div className="mt-2.5 flex items-center justify-center gap-1.5">
          {banners.map((b, i) => (
            <button
              key={b.id || b.src}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Show banner ${i + 1} of ${count}`}
              aria-current={i === current ? 'true' : undefined}
              className={cx('h-1.5 rounded-full transition-all', i === current ? 'w-[18px] bg-[#035C6C]' : 'w-1.5 bg-[#ECECEC] hover:bg-[#98A2B3]')}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** Shown only when no Sell banner is published (the app's designed hero). */

/** The app's built-in Sell banner (shown until an admin "Sell" banner exists). */
function AppBanner() {
  return (
    <Link href={START_HREF} aria-label="Start selling" className="relative flex min-h-[168px] items-center overflow-hidden rounded-[22px] bg-[#035C6C] p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#035C6C] focus-visible:ring-offset-2 sm:min-h-[220px] sm:p-8 lg:min-h-[260px] lg:px-14">
      <span aria-hidden="true" className="absolute -right-[60px] -top-[40px] h-[240px] w-[240px] rounded-full bg-[#01AC77]/35 sm:h-[340px] sm:w-[340px] lg:right-[2%] lg:h-[420px] lg:w-[420px]" />
      <span aria-hidden="true" className="absolute -bottom-[80px] right-[18%] h-[180px] w-[180px] rounded-full bg-white/5 lg:h-[260px] lg:w-[260px]" />
      <span className="relative z-10 min-w-0 flex-1">
        <span className="block text-[22px] font-extrabold leading-[1.2] text-white sm:text-[32px] lg:text-[44px]">Buy &amp; Sell</span>
        <span className="block text-[22px] font-extrabold leading-[1.2] text-white sm:text-[32px] lg:text-[44px]">with <span className="text-[#5BE3A8]">NearGFix</span></span>
        <span className="mt-1.5 block text-[11.5px] leading-snug text-white/90 sm:text-[15px] lg:text-[18px]">List Devices, Manage Orders &amp; Deliver to Customers</span>
        <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[12.5px] font-extrabold text-[#111111] sm:mt-5 sm:px-6 sm:py-3 sm:text-[16px] lg:text-[20px]">
          Start Selling <ArrowRight className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
        </span>
      </span>
      {/* eslint-disable-next-line @next/next/no-img-element -- app Sell art on cdn.neargfix.com. */}
      <img src={sellCategoryArt('MOBILE')} alt="" className="relative z-10 h-[130px] w-[34%] max-w-[360px] object-contain sm:h-[180px] lg:h-[240px]" />
    </Link>
  );
}

const STATUS = {
  ACTIVE: { label: 'Active', cls: 'bg-[#01AC77]', check: true },
  RESERVED: { label: 'Reserved', cls: 'bg-[#035C6C]' },
  ORDER: { label: 'Reserved', cls: 'bg-[#035C6C]' },
  SOLD: { label: 'Sold', cls: 'bg-[#111111]' },
  COMPLETED: { label: 'Sold', cls: 'bg-[#111111]' },
  DRAFT: { label: 'Draft', cls: 'bg-[#666666]' },
  INACTIVE: { label: 'Inactive', cls: 'bg-[#666666]' },
};
const statusOf = (s) => {
  const k = String(s || 'ACTIVE').toUpperCase();
  return STATUS[k] || { label: k.charAt(0) + k.slice(1).toLowerCase().replace(/_/g, ' '), cls: 'bg-[#666666]' };
};
const conditionLine = (p) => p.conditionLabel || [p.storageLabel, p.ramLabel, p.color].filter(Boolean).join(' · ');

function RecentCard({ p }) {
  const [broken, setBroken] = useState(false);
  const st = statusOf(p.status);
  const name = listingName(p);
  const cond = conditionLine(p);
  return (
    <Link href="/shop-home/sell/my-listings" className="flex min-w-0 items-center gap-3 rounded-[18px] border border-[#ECECEC] bg-white p-2.5 shadow-[0_2px_10px_rgba(3,92,108,0.06)] transition hover:border-[#035C6C]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#035C6C] sm:gap-4">
      <span className="relative flex aspect-[5/3] w-[42%] max-w-[250px] shrink-0 items-center justify-center overflow-hidden rounded-[14px] bg-[#F8F8F8]">
        {p.image && !broken ? (
          // eslint-disable-next-line @next/next/no-img-element -- listing photo.
          <img src={p.image} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />
        ) : (
          <Package className="h-8 w-8 text-[#035C6C]/60" aria-hidden="true" />
        )}
        <span className={cx('absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white sm:text-[12.5px]', st.cls)}>
          {st.check ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
          {st.label}
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[14px] font-extrabold leading-snug text-[#111111] sm:text-[16px]" title={name}>{name}</span>
        {cond ? <span className="mt-0.5 block truncate text-[12px] text-[#666666] sm:text-[14px]">{cond}</span> : null}
        <span className="mt-1 block truncate text-[17px] font-extrabold text-[#035C6C] sm:text-[20px]">{formatPrice(p.price)}</span>
      </span>
    </Link>
  );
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
  const [banners, setBanners] = useState(null); // null = loading
  const [brokenBanners, setBrokenBanners] = useState([]);
  const [listings, setListings] = useState(null); // null = loading
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => setShopName(shopNameFromSession()), []);
  useEffect(() => {
    let alive = true;
    fetchSellBanners().then((rows) => alive && setBanners(rows));
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    let alive = true;
    setListings(null);
    setError('');
    fetchMySellListings()
      .then((rows) => alive && setListings(Array.isArray(rows) ? rows : []))
      .catch((err) => alive && setError(err.message || 'Could not load your listings.'));
    return () => { alive = false; };
  }, [reloadKey]);

  const liveBanners = (banners || []).filter((b) => !brokenBanners.includes(b.id));
  const recent = (listings || []).slice(0, RECENT_LIMIT);

  return (
    <div className="w-full space-y-5 px-4 py-5 sm:space-y-6 sm:px-6 sm:py-6">
      <header>
        <h1 className="text-[24px] font-extrabold tracking-tight text-[#111111] sm:text-[30px]">Sell</h1>
        {shopName ? <p className="text-[14px] text-[#666666] sm:text-[16px]">{shopName}</p> : null}
      </header>

      {banners === null ? (
        <div className="h-[168px] w-full animate-pulse rounded-[22px] bg-[#F3F3F3] sm:h-[220px] lg:h-[260px]" aria-hidden="true" />
      ) : liveBanners.length ? (
        <SellBanner banners={liveBanners} startHref={START_HREF} onBroken={(id) => setBrokenBanners((ids) => [...ids, id])} />
      ) : (
        <AppBanner />
      )}

      <SellQuickAccess listings={listings} />

      <section aria-labelledby="sell-recent-title">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 id="sell-recent-title" className="text-[18px] font-extrabold tracking-tight text-[#111111] sm:text-[22px]">Recent Listings</h2>
            <p className="text-[12.5px] text-[#666666] sm:text-[14px]">Devices and parts you&apos;ve listed</p>
          </div>
          {recent.length ? (
            <Link href="/shop-home/sell/my-listings" className="inline-flex shrink-0 items-center gap-0.5 text-[14px] font-extrabold text-[#035C6C] sm:text-[16px]">
              See All <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
        {error ? (
          <ErrorBanner message={error} onRetry={() => setReloadKey((k) => k + 1)} />
        ) : listings === null ? (
          <div className={RECENT_GRID} aria-hidden="true">
            {[0, 1, 2].map((i) => <div key={i} className="h-[128px] animate-pulse rounded-[18px] bg-[#F3F3F3]" />)}
          </div>
        ) : recent.length ? (
          <div className={RECENT_GRID}>{recent.map((p) => <RecentCard key={p.id} p={p} />)}</div>
        ) : (
          <div className="rounded-[18px] border border-[#ECECEC] bg-[#F8F8F8]">
            <EmptyState icon={Package} tone="muted" title="No listings yet" description="Tap Add Listing to list your first device or part." />
          </div>
        )}
      </section>
    </div>
  );
}
