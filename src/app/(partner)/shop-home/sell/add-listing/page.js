'use client';

/**
 * /shop-home/sell/add-listing/ — Partner App SellListingTypeScreen ("Add New
 * Listing", step 1 of Device · Details · Price · Publish): Choose Type (Device /
 * Spare Part / Accessory) → Next. Device then picks its category (live
 * categories, the app's Sell art) and continues to brand selection; Spare Part
 * and Accessory open their details form. "Bulk listing (many units)" opens Bulk.
 */

import { useEffect, useState } from 'react';
import Link from '@/components/PortalLink';
import { ArrowRight, Boxes, CircleCheck, Headphones, ShoppingCart, Smartphone, Wrench } from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { SellButton, SellFooter, SellLoading, SellShell } from '@/components/shop-dashboard/SellStep';
import SellStepper from '@/components/shop-dashboard/SellStepper';
import { useRouter } from '@/lib/portalNavigation';
import { resolveMediaUrl } from '@/lib/deviceImage';
import { fetchSellCategories, sellBrandHref, sellCategoryArt, sortSellCategories } from '@/lib/sellFlow';

const GREEN = '#01AC77';
const TYPES = [
  { key: 'DEVICE', title: 'Device', sub: '(Mobile, Laptop etc.)', Icon: ShoppingCart },
  { key: 'SPARE_PART', title: 'Spare Part', Icon: Wrench, href: '/shop-home/sell/accessory?type=SPARE_PART' },
  { key: 'ACCESSORY', title: 'Accessory', Icon: Headphones, href: '/shop-home/sell/accessory' },
];
const WIDE = 'max-w-none';

function TypeTile({ t, on, onPick }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick} className="relative flex h-[118px] flex-col items-center justify-center rounded-2xl p-2 transition sm:h-[150px]" style={{ border: on ? `2px solid ${GREEN}` : '1px solid #E6EAEE', backgroundColor: on ? '#E6F7F0' : '#fff' }}>
      {on ? <CircleCheck className="absolute right-2 top-2 h-[18px] w-[18px]" style={{ color: GREEN }} aria-hidden="true" /> : null}
      <t.Icon className="h-[34px] w-[34px] sm:h-10 sm:w-10" style={{ color: GREEN }} strokeWidth={1.8} aria-hidden="true" />
      <span className="mt-2 text-[14px] font-extrabold text-[#111111] sm:text-[15px]">{t.title}</span>
      {t.sub ? <span className="mt-0.5 text-[10.5px] text-[#6B7280] sm:text-[12px]">{t.sub}</span> : null}
    </button>
  );
}

function CategoryTile({ c, on, onPick }) {
  // Master-data image first, then the app's Sell art; the next one when an image fails to load.
  const sources = [resolveMediaUrl(c.imageUrl || c.iconUrl), sellCategoryArt(c.code), sellCategoryArt(c.name)].filter((u, i, a) => u && a.indexOf(u) === i);
  const [idx, setIdx] = useState(0);
  const src = sources[idx];
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick} className="relative flex flex-col items-center rounded-2xl p-3 transition" style={{ border: on ? `2px solid ${GREEN}` : '1px solid #E6EAEE', backgroundColor: on ? '#E6F7F0' : '#fff' }}>
      {on ? <CircleCheck className="absolute right-2 top-2 h-[18px] w-[18px]" style={{ color: GREEN }} aria-hidden="true" /> : null}
      <span className="flex aspect-square w-full max-w-[120px] items-center justify-center">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- category art on cdn.neargfix.com / master data.
          <img src={src} alt="" onError={() => setIdx((i) => i + 1)} className="h-full w-full object-contain" />
        ) : (
          <Smartphone className="h-10 w-10" style={{ color: GREEN }} aria-hidden="true" />
        )}
      </span>
      <span className="mt-2 line-clamp-2 text-center text-[13.5px] font-extrabold text-[#111111]">{c.name || c.code}</span>
    </button>
  );
}

export default function AddListingPage() {
  const router = useRouter();
  const [type, setType] = useState(null);
  const [step, setStep] = useState('type'); // 'type' | 'category'
  const [cats, setCats] = useState(null);
  const [cat, setCat] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (step !== 'category') return;
    setError('');
    fetchSellCategories()
      .then((list) => setCats(sortSellCategories(list || [])))
      .catch(() => setError('Could not load categories.'));
  }, [step, reload]);

  function next() {
    if (step === 'category') {
      if (cat) router.push(sellBrandHref(cat));
      return;
    }
    const t = TYPES.find((x) => x.key === type);
    if (!t) return;
    if (t.href) router.push(t.href);
    else setStep('category');
  }

  const footer = (
    <SellFooter width={WIDE} caption={step === 'category' ? (cat ? null : 'Select a category') : type ? null : 'Choose what you are selling'}>
      {step === 'category' ? <SellButton variant="outline" onClick={() => { setStep('type'); setCat(null); }}>Back</SellButton> : null}
      <SellButton onClick={next} disabled={step === 'category' ? !cat : !type} icon={ArrowRight}>Next</SellButton>
    </SellFooter>
  );

  return (
    <SellShell title="Add New Listing" subtitle={step === 'category' ? 'Device · Select category' : 'Choose what you are selling'} width={WIDE} footer={footer}>
      <SellStepper step={1} />
      {step === 'type' ? (
        <>
          <h2 className="pt-2 text-[16px] font-extrabold text-[#111111] sm:text-[18px]">Choose Type</h2>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3" role="radiogroup" aria-label="Choose Type">
            {TYPES.map((t) => <TypeTile key={t.key} t={t} on={type === t.key} onPick={() => setType(t.key)} />)}
          </div>
          <div className="flex justify-center pt-2">
            <Link href="/shop-home/sell/bulk" className="inline-flex items-center gap-1.5 p-1.5 text-[13px] font-extrabold text-[#035C6C]">
              <Boxes className="h-4 w-4" aria-hidden="true" /> Bulk listing (many units)
            </Link>
          </div>
        </>
      ) : (
        <>
          <h2 className="pt-2 text-[16px] font-extrabold text-[#111111] sm:text-[18px]">Select Category</h2>
          {error ? <ErrorBanner message={error} onRetry={() => setReload((k) => k + 1)} /> : null}
          {cats === null && !error ? (
            <SellLoading />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5 2xl:grid-cols-6" role="radiogroup" aria-label="Category">
              {(cats || []).map((c) => <CategoryTile key={c.code} c={c} on={cat === c.code} onPick={() => setCat(c.code)} />)}
            </div>
          )}
          {cats && !cats.length && !error ? <p className="text-[13px] text-[#6B7280]">No categories are available for selling yet.</p> : null}
        </>
      )}
    </SellShell>
  );
}
