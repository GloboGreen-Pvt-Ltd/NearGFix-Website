'use client';

/**
 * /shop-home/sell/add-listing/ — "Add New Listing" on ONE progressive page (the
 * Book Service pattern): each section opens when the one before it is chosen,
 * and chosen sections fold into a "value + Change" summary.
 *
 *   Device:              Type → Category → Brand → Model → Device Details (colour /
 *                        RAM / storage) → Condition & Images → Pricing, Review & Publish
 *   Spare Part/Accessory: Type → Details, Images, Pricing & Publish
 *
 * The data model is unchanged: the same sessionStorage sell draft
 * (lib/sellListing.js) the step pages use, started when a model is picked (as
 * select-model did). The Details / Condition / Publish / Accessory sections ARE
 * the existing step pages, rendered inside SellEmbedContext (components/
 * shop-dashboard/SellStep.js), so their fields, validations, uploads, pricing
 * rules and publish payload are exactly the standalone pages'. Those pages
 * still work on their own routes.
 *
 * Changing an earlier choice clears everything that depends on it (a new
 * category clears brand, model and the draft; a new model restarts the draft).
 */

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { useRouter } from '@/lib/portalNavigation';
import { ArrowLeft, ArrowLeftRight, ArrowRight, Boxes, Check, Pencil, CircleCheck, ClipboardCheck, FileText, Headphones, IndianRupee, LayoutGrid, Search, ShoppingCart, SlidersHorizontal, Smartphone, Tag, Wrench } from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { SellEmbedContext, SellLoading, SellShell, SellThumb, SellTile } from '@/components/shop-dashboard/SellStep';
import { resolveMediaUrl } from '@/lib/deviceImage';
import {
  SELL_STEP_HREF,
  fetchCategoryBrands,
  fetchSellCategories,
  fetchSellModels,
  modelImageSrc,
  sellCategoryArt,
  sortSellCategories,
} from '@/lib/sellFlow';
import { clearSellDraft, deviceSpecs, draftPhotoList, readSellDraft, startSellDraft } from '@/lib/sellListing';

import SelectVariantPage from '../select-variant/page';
import ConditionPage from '../condition/page';
import PublishPage from '../publish/page';
import AccessoryListingPage from '../accessory/page';

const TYPES = [
  { key: 'DEVICE', title: 'Device', sub: 'Mobile, Laptop etc.', Icon: ShoppingCart, art: () => [sellCategoryArt('MOBILE'), sellCategoryArt('LAPTOP')] },
  { key: 'SPARE_PART', title: 'Spare Part', sub: 'Screens, batteries…', Icon: Wrench, art: () => ['/images/category-spares.png'] },
  { key: 'ACCESSORY', title: 'Accessory', sub: 'Chargers, cases…', Icon: Headphones, art: () => [sellCategoryArt('AUDIO')] },
];
const DEVICE_STEPS = [
  ['type', 'Type'],
  ['category', 'Category'],
  ['brand', 'Brand'],
  ['model', 'Model'],
  ['details', 'Details'],
  ['condition', 'Condition & Images'],
  ['publish', 'Price & Publish'],
];
const OTHER_STEPS = [
  ['type', 'Type'],
  ['item', 'Details & Publish'],
];
const ITEM_LABEL = { NEW: 'New', USED: 'Used', REFURBISHED: 'Refurbished' };
const WORKING_LABEL = { WORKING: 'Working', DEAD: 'Dead / for parts', UNVERIFIED: 'Unverified' };
const scrollTo = (key) =>
  window.requestAnimationFrame(() => document.getElementById(`al-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));

/* ------------------------------------------------------------------ pieces */

const STEP_ICON = { type: LayoutGrid, category: Boxes, brand: Tag, model: Smartphone, details: SlidersHorizontal, condition: ClipboardCheck, publish: IndianRupee, item: FileText };

function Stepper({ steps, active, reached }) {
  return (
    <ol className="flex w-full overflow-x-auto rounded-xl border border-pt-line bg-[#F1F3F5] p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Listing steps">
      {steps.map(([key, label], i) => {
        const done = i < reached && i !== active;
        const on = i === active;
        const Icon = STEP_ICON[key] || LayoutGrid;
        return (
          <li key={key} aria-current={on ? 'step' : undefined}
            className={cx('relative flex min-w-[112px] flex-1 flex-col items-center gap-1.5 rounded-lg px-2 py-3 text-center sm:py-4', on ? 'bg-pt-tint text-pt-primary after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-full after:bg-pt-primary' : done ? 'text-pt-ink' : 'text-pt-muted')}>
            <span className="relative">
              <Icon className="h-6 w-6 sm:h-7 sm:w-7" strokeWidth={1.7} aria-hidden="true" />
              {done ? <span className="absolute -right-2 -top-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-pt-success text-white"><Check className="h-2.5 w-2.5" strokeWidth={3.5} aria-hidden="true" /></span> : null}
            </span>
            <span className={cx('whitespace-nowrap text-pt-label sm:text-pt-sub', on ? 'font-semibold' : 'font-medium')}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Type card art: product image, else the type icon. */
function TypeArt({ x }) {
  const [broken, setBroken] = useState([]);
  const srcs = x.art().filter((u, i) => u && !broken.includes(i));
  return (
    <span className="flex h-24 min-w-0 flex-1 items-center justify-center gap-1 sm:h-32">
      {srcs.length
        ? srcs.map((u, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- category art (CDN / local asset).
          <img key={u} src={u} alt="" onError={() => setBroken((b) => [...b, i])} className="h-full max-w-[50%] flex-1 object-contain" />
        ))
        : <x.Icon className="h-10 w-10 text-pt-primary" strokeWidth={1.6} aria-hidden="true" />}
    </span>
  );
}

/** One section: its title row, then the open body or the folded summary. */
function Block({ id, n, title, sub, children }) {
  return (
    <section id={`al-${id}`} className="scroll-mt-24 rounded-xl border border-pt-line bg-white p-4 sm:p-6">
      <div className="mb-3 flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pt-tint text-[13px] font-bold text-pt-primary">{n}</span>
        <div className="min-w-0">
          <h2 className="text-pt-sub text-pt-ink sm:text-pt-section">{title}</h2>
          {sub ? <p className="text-pt-label font-normal text-pt-muted">{sub}</p> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

/** A chosen section, folded: image/icon, value, and Change to reopen it. */
function Picked({ id, n, title, value, detail, image, Icon, onChange, hide = false }) {
  if (hide) return null;
  return (
    <section id={`al-${id}`} className="scroll-mt-24 flex items-center gap-3 rounded-xl border-[1.5px] border-pt-primary/60 bg-pt-tint px-3 py-2.5">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-pt-primary text-white" aria-hidden="true">
        <Check className="h-3.5 w-3.5" strokeWidth={3} />
      </span>
      {image !== undefined ? <SellThumb src={image} fallbackIcon={Icon || Smartphone} className="h-10 w-10 rounded-lg bg-white p-1" iconClassName="h-5 w-5" /> : null}
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-pt-muted">
          <span className="sr-only">Step {n}: </span>
          {title}
        </p>
        <p className="truncate text-[14px] font-semibold text-pt-ink">{value}</p>
        {detail ? <p className="truncate text-[12px] text-pt-muted">{detail}</p> : null}
      </div>
      <button type="button" onClick={onChange} className="inline-flex h-8 shrink-0 items-center rounded-lg border border-[#C7E6EA] bg-white px-3 text-[12.5px] font-bold text-pt-primary transition hover:border-pt-primary">
        Change
      </button>
    </section>
  );
}

function SearchBox({ value, onChange, placeholder }) {
  return (
    <div className="mb-3 flex max-w-sm items-center gap-2 rounded-lg border border-pt-line bg-pt-page px-3 py-2 focus-within:border-pt-primary focus-within:bg-white">
      <Search className="h-4 w-4 shrink-0 text-pt-muted" aria-hidden="true" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="min-w-0 flex-1 bg-transparent text-[13.5px] text-pt-ink outline-none placeholder:text-pt-muted" />
    </div>
  );
}

function CategoryTile({ c, on, onPick }) {
  // Master-data image first, then the app's Sell art; the next one when an image fails to load.
  const sources = [resolveMediaUrl(c.imageUrl || c.iconUrl), sellCategoryArt(c.code), sellCategoryArt(c.name)].filter((u, i, a) => u && a.indexOf(u) === i);
  const [idx, setIdx] = useState(0);
  const src = sources[idx];
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick} className={cx('relative flex flex-col items-center rounded-xl border px-3 py-4 transition', on ? 'border-2 border-pt-primary bg-pt-tint' : 'border-pt-line bg-white hover:border-pt-primary/50')}>
      {on ? <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-pt-primary text-white"><Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" /></span> : null}
      <span className="flex h-20 w-20 items-center justify-center sm:h-24 sm:w-24">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- category art on cdn.neargfix.com / master data.
          <img src={src} alt="" onError={() => setIdx((i) => i + 1)} className="h-full w-full object-contain" />
        ) : (
          <Smartphone className="h-8 w-8 text-pt-primary" aria-hidden="true" />
        )}
      </span>
      <span className="mt-2 line-clamp-2 text-center text-[14px] font-semibold leading-tight text-pt-ink">{c.name || c.code}</span>
    </button>
  );
}

/** Loads a master list for an open section; null while loading. */
function useList(load, deps) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!load) return undefined;
    let alive = true;
    setRows(null);
    setError('');
    load()
      .then((l) => alive && setRows(l || []))
      .catch((e) => alive && setError(e?.message || 'Could not load the list.'));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reloads on the caller's own keys.
  }, [...deps, reload]);
  return { rows, error, retry: () => setReload((k) => k + 1) };
}

const GRID = 'grid grid-cols-3 gap-2 min-[480px]:grid-cols-4 sm:grid-cols-5 lg:grid-cols-7 xl:grid-cols-8';

/* -------------------------------------------------------------------- page */

export default function AddListingPage() {
  const router = useRouter();
  const [type, setType] = useState(null);
  const [cat, setCat] = useState(null);
  const [brand, setBrand] = useState(null);
  const [model, setModel] = useState(null);
  const [active, setActive] = useState('type'); // the open section
  const [reached, setReached] = useState(0); // index of the furthest section revealed
  const [query, setQuery] = useState('');
  const [, setRev] = useState(0); // re-read the draft for the folded summaries

  const steps = type && type !== 'DEVICE' ? OTHER_STEPS : DEVICE_STEPS;
  const idx = (key) => steps.findIndex(([k]) => k === key);
  const activeIdx = idx(active);

  // A new listing starts from a clean draft (the old add-listing → select-model did the same on model pick).
  useEffect(() => {
    clearSellDraft();
  }, []);

  const open = useCallback(
    (key, list = steps) => {
      const i = list.findIndex(([k]) => k === key);
      setActive(key);
      setReached(i);
      setQuery('');
      setRev((r) => r + 1);
      scrollTo(key);
    },
    [steps],
  );

  /* picks — each clears what depends on it */
  function pickType(t) {
    if (t !== type) {
      setCat(null);
      setBrand(null);
      setModel(null);
      clearSellDraft();
    }
    setType(t);
    open(t === 'DEVICE' ? 'category' : 'item', t === 'DEVICE' ? DEVICE_STEPS : OTHER_STEPS);
  }
  function pickCategory(c) {
    if (c.code !== cat?.code) {
      setBrand(null);
      setModel(null);
      clearSellDraft();
    }
    setCat(c);
    open('brand');
  }
  function pickBrand(b) {
    if (String(b.id) !== String(brand?.id)) {
      setModel(null);
      clearSellDraft();
    }
    setBrand(b);
    open('model');
  }
  function pickModel(m) {
    const draft = readSellDraft();
    // Same model again keeps the answers; a new one starts a fresh draft (as select-model did).
    if (String(m.id) !== String(model?.id) || !draft?.model) {
      startSellDraft({
        category: { id: cat?.id || null, code: String(cat?.code || '').toUpperCase(), name: cat?.name || '' },
        brand: { id: brand?.id, name: brand?.name || '' },
        model: { id: m.id, name: m.name, imageUrl: modelImageSrc(m) || null },
        mode: 'device',
      });
    }
    setModel(m);
    open('details');
  }

  /* embedded step pages: their "next step" opens our next section; anything else (Listed, My Listings) navigates */
  const embed = useMemo(
    () => ({
      kind: type,
      onNext: (href) => {
        if (href === SELL_STEP_HREF.description) return open('condition');
        if (href === SELL_STEP_HREF.publish) return open('publish');
        return false;
      },
      onEdit: (href) => open(href === SELL_STEP_HREF.variant ? 'details' : 'condition'),
      onPrev: (key) => {
        const i = steps.findIndex(([k]) => k === key);
        if (i > 0) open(steps[i - 1][0]);
      },
      stepOf: (key) => steps.findIndex(([k]) => k === key) + 1,
      total: steps.length,
    }),
    [type, open, steps],
  );

  /* master lists for the open section */
  const cats = useList(active === 'category' ? () => fetchSellCategories().then(sortSellCategories) : null, [active]);
  const brands = useList(active === 'brand' && cat ? () => fetchCategoryBrands(cat.code) : null, [active, cat?.code]);
  const models = useList(active === 'model' && brand ? () => fetchSellModels(brand.id, cat?.id) : null, [active, brand?.id, cat?.id]);
  const filter = (rows) => {
    const q = query.trim().toLowerCase();
    return q ? (rows || []).filter((r) => String(r.name || '').toLowerCase().includes(q)) : rows || [];
  };

  const draft = typeof window === 'undefined' ? null : readSellDraft();
  const device = draft?.device;
  const t = TYPES.find((x) => x.key === type);
  const visible = (key) => idx(key) !== -1 && idx(key) <= reached;
  const folded = (key) => visible(key) && key !== active;
  // From Condition on, the earlier picks fold into one device card (reference layout).
  const late = type === 'DEVICE' && (active === 'condition' || active === 'publish');
  const num = (key) => idx(key) + 1;

  const listBody = (list, render, empty) =>
    list.error ? (
      <ErrorBanner message={list.error} onRetry={list.retry} />
    ) : list.rows === null ? (
      <SellLoading />
    ) : filter(list.rows).length === 0 ? (
      <p className="py-4 text-center text-[13px] text-pt-muted">{query ? `Nothing matches “${query}”.` : empty}</p>
    ) : (
      render(filter(list.rows))
    );

  return (
    <SellShell title="Add New Listing" subtitle={t ? `${t.title} listing` : 'Choose what you are selling'} width="max-w-none" hideHeader>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => router.back()} aria-label="Back" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-pt-line bg-white text-pt-ink hover:bg-pt-page"><ArrowLeft className="h-5 w-5" aria-hidden="true" /></button>
        <div className="min-w-0">
          <h1 className="text-pt-title text-pt-ink">Add New Listing</h1>
          <p className="text-pt-body text-pt-muted">{t ? `${t.title} listing` : 'Choose what you are selling'}</p>
        </div>
      </div>
      <Stepper steps={steps} active={activeIdx} reached={reached} />

      {/* 1 · Type */}
      {folded('type') ? (
        late ? null : (
          <section id="al-type" className="scroll-mt-24 flex items-center gap-3 rounded-xl border border-[#C7E6EA] bg-pt-tint px-3 py-2.5 sm:px-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-pt-primary"><FileText className="h-5 w-5" aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-semibold text-pt-ink">Listing Type: {t?.title}</p>
              <p className="truncate text-[12px] text-pt-muted">{t?.sub}</p>
            </div>
            <button type="button" onClick={() => open('type')} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-pt-primary bg-white px-3 text-[13px] font-semibold text-pt-primary hover:bg-pt-tint">
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" /><span className="hidden min-[400px]:inline">Change Type</span><span className="min-[400px]:hidden">Change</span>
            </button>
          </section>
        )
      ) : (
        <>
        <Block id="type" n={1} title="Choose Type" sub="What are you selling?">
          <div className="grid grid-cols-3 gap-2 sm:gap-4" role="radiogroup" aria-label="Choose Type">
            {TYPES.map((x) => {
              const on = type === x.key;
              return (
                <button key={x.key} type="button" role="radio" aria-checked={on} onClick={() => pickType(x.key)} className={cx('relative flex flex-col items-stretch rounded-xl border p-3 text-center transition md:flex-row md:items-center md:gap-5 md:p-5 md:text-left', on ? 'border-[1.5px] border-pt-primary bg-pt-tint' : 'border-pt-line bg-white hover:border-pt-primary/50')}>
                  {on ? <CircleCheck className="absolute right-2.5 top-2.5 h-5 w-5 text-pt-primary" aria-hidden="true" /> : null}
                  <TypeArt x={x} />
                  <span aria-hidden="true" className="hidden h-28 w-px shrink-0 bg-pt-line md:block" />
                  <span className="mt-2 min-w-0 md:mt-0 md:w-[42%] md:shrink-0">
                    <x.Icon className="mx-auto hidden h-8 w-8 text-pt-primary md:mx-0 md:block" strokeWidth={1.6} aria-hidden="true" />
                    <span className="block text-pt-body font-semibold text-pt-ink md:mt-2 md:text-[20px]">{x.title}</span>
                    <span className="block text-pt-meta text-pt-muted md:text-pt-body">{x.sub}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <Link href="/shop-home/sell/bulk" className="mt-4 inline-flex items-center gap-2 text-pt-btn font-semibold text-pt-primary underline underline-offset-4">
            <Boxes className="h-5 w-5" aria-hidden="true" /> Bulk Listing (many units)
          </Link>
        </Block>
        <div className="flex justify-end">
          <button type="button" disabled={!type} onClick={() => pickType(type)} className="inline-flex h-12 min-w-[200px] items-center justify-center gap-2 rounded-xl bg-pt-primary px-6 text-pt-btn font-semibold text-white hover:bg-pt-primary-hover disabled:bg-pt-primary/50">Next <ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
        </div>
        </>
      )}

      {/* Spare Part / Accessory: the existing details form (its own fields, photos, price, Draft / Publish) */}
      {type && type !== 'DEVICE' && visible('item') ? (
        <Block id="item" n={2} title={type === 'SPARE_PART' ? 'Spare Part Details, Images & Pricing' : 'Accessory Details, Images & Pricing'} sub="Fill in the details, add photos, set the price, then publish">
          <SellEmbedContext.Provider value={embed}>
            <Suspense fallback={<SellLoading />}>
              <AccessoryListingPage key={type} />
            </Suspense>
          </SellEmbedContext.Provider>
        </Block>
      ) : null}

      {type === 'DEVICE' ? (
        <>
          {/* 2 · Category */}
          {folded('category') ? (
            <Picked hide={late} id="category" n={2} title="Category" value={cat?.name || cat?.code} image={resolveMediaUrl(cat?.imageUrl || cat?.iconUrl) || sellCategoryArt(cat?.code)} onChange={() => open('category')} />
          ) : visible('category') ? (
            <>
            <Block id="category" n={2} title="Select Category" sub="Choose the device category you want to list.">
              {listBody(
                cats,
                (rows) => (
                  <div className="grid grid-cols-2 gap-3 min-[560px]:grid-cols-3 md:grid-cols-4 xl:grid-cols-5" role="radiogroup" aria-label="Category">
                    {rows.map((c) => <CategoryTile key={c.code} c={c} on={cat?.code === c.code} onPick={() => pickCategory(c)} />)}
                  </div>
                ),
                'No categories are available for selling yet.',
              )}
            </Block>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => open('type')} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-pt-primary bg-white px-5 text-pt-btn font-semibold text-pt-primary hover:bg-pt-tint"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Back</button>
              <button type="button" disabled={!cat} onClick={() => pickCategory(cat)} className="inline-flex h-11 min-w-[140px] items-center justify-center gap-2 rounded-xl bg-pt-primary px-6 text-pt-btn font-semibold text-white hover:bg-pt-primary-hover disabled:bg-pt-primary/50">Next <ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
            </div>
            </>
          ) : null}

          {/* 3 · Brand */}
          {folded('brand') ? (
            <Picked hide={late} id="brand" n={3} title="Brand" value={brand?.name} image={resolveMediaUrl(brand?.imageUrl) || (brand?.imageBase64 ? `data:image/png;base64,${brand.imageBase64}` : null)} onChange={() => open('brand')} />
          ) : visible('brand') ? (
            <Block id="brand" n={3} title="Brand" sub={cat?.name ? `${cat.name} brands` : null}>
              <SearchBox value={query} onChange={setQuery} placeholder="Search brands" />
              {listBody(
                brands,
                (rows) => (
                  <div className={GRID}>
                    {rows.map((b) => (
                      <SellTile key={b.id} imageUrl={resolveMediaUrl(b.imageUrl) || (b.imageBase64 ? `data:image/png;base64,${b.imageBase64}` : null)} name={b.name} imageClassName="h-10" onClick={() => pickBrand(b)} />
                    ))}
                  </div>
                ),
                'No brands are linked to this category yet.',
              )}
            </Block>
          ) : null}

          {/* 4 · Model */}
          {folded('model') ? (
            <Picked hide={late} id="model" n={4} title="Model" value={model?.name} detail={brand?.name} image={modelImageSrc(model)} onChange={() => open('model')} />
          ) : visible('model') ? (
            <Block id="model" n={4} title="Model" sub={[brand?.name, cat?.name].filter(Boolean).join(' · ')}>
              <SearchBox value={query} onChange={setQuery} placeholder="Search models" />
              {listBody(
                models,
                (rows) => (
                  <div className={GRID}>
                    {rows.map((m) => <SellTile key={m.id} imageUrl={modelImageSrc(m)} name={m.name} fallbackIcon={Smartphone} imageClassName="h-16" onClick={() => pickModel(m)} />)}
                  </div>
                ),
                'No models are enabled for selling in master data.',
              )}
            </Block>
          ) : null}

          {/* 5 · Device Details (colour, RAM / storage) */}
          {folded('details') ? (
            <Picked hide={late} id="details" n={5} title="Device Details" value={[device?.color, deviceSpecs(device)].filter(Boolean).join(' · ') || model?.name} onChange={() => open('details')} />
          ) : visible('details') ? (
            <section id="al-details" className="scroll-mt-24">
              <SellEmbedContext.Provider value={embed}>
                <SelectVariantPage />
              </SellEmbedContext.Provider>
            </section>
          ) : null}

          {late ? (
            <section className="flex items-center gap-4 rounded-xl border border-pt-line bg-white p-4">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-pt-page">
                {modelImageSrc(model)
                  // eslint-disable-next-line @next/next/no-img-element -- catalogue model image.
                  ? <img src={modelImageSrc(model)} alt="" className="h-[88%] w-[88%] object-contain" />
                  : <Smartphone className="h-7 w-7 text-pt-muted" aria-hidden="true" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-pt-sub text-pt-ink sm:text-pt-section">{[brand?.name, model?.name].filter(Boolean).join(' ')}</p>
                <p className="truncate text-pt-body text-pt-muted">{[cat?.name, device?.color, deviceSpecs(device)].filter(Boolean).join('  •  ')}</p>
              </div>
              <button type="button" onClick={() => open('details')} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-pt-primary px-4 text-pt-btn font-semibold text-pt-primary hover:bg-pt-tint"><Pencil className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Change Device</span><span className="sm:hidden">Change</span></button>
            </section>
          ) : null}

          {/* 6–7 · Device Condition & Product Images */}
          {folded('condition') ? (
            <Picked
              id="condition"
              n={6}
              title="Condition & Images"
              value={[ITEM_LABEL[draft?.itemCondition], WORKING_LABEL[draft?.workingCondition]].filter(Boolean).join(' · ') || '—'}
              detail={`${draftPhotoList(draft).length} photo${draftPhotoList(draft).length === 1 ? '' : 's'}${draft?.videoUrl ? ' + video' : ''}${device?.imei ? ` · IMEI ${device.imei}` : ''}`}
              onChange={() => open('condition')}
            />
          ) : visible('condition') ? (
            <Block id="condition" n={6} title="Device Condition & Product Images" sub="Condition, device checks, IMEI / serial, photos (3–10) and an optional video">
              <SellEmbedContext.Provider value={embed}>
                <ConditionPage />
              </SellEmbedContext.Provider>
            </Block>
          ) : null}

          {/* 8–9 · Pricing, Review & Publish */}
          {visible('publish') ? (
            <Block id="publish" n={7} title="Pricing, Review & Publish" sub="Set the price and who can buy, check the summary, then publish">
              <SellEmbedContext.Provider value={embed}>
                <PublishPage />
              </SellEmbedContext.Provider>
            </Block>
          ) : null}
        </>
      ) : null}
    </SellShell>
  );
}
