'use client';

/**
 * /shop-home/sell/accessory/[?type=SPARE_PART] — Partner App "Add Accessory
 * Details" / "Add Spare Part Details" (SellStepDetailsScreen), then photos
 * (1–10) + optional video, price, quantity and who can buy, then Save as Draft
 * or Publish. Brand / model / colour come from the same master lists the app uses.
 */

import { useEffect, useMemo, useState } from 'react';
import { CloudUpload, Loader2, X } from 'lucide-react';

import { cx } from '@/components/site/ui';
import { SellButton, SellFooter, SellShell, useSellEmbed, useSellGo } from '@/components/shop-dashboard/SellStep';
import SellVideoPicker from '@/components/shop-dashboard/SellVideoPicker';
import { useSearchParams } from '@/lib/portalNavigation';
import { currentShopId, fetchAllBrands, fetchColors, fetchSellModels } from '@/lib/sellFlow';
import { createSellListing, startSellDraft, uploadSellPhoto } from '@/lib/sellListing';
import { newClientRef } from '@/lib/listingRules';
import { ACCESSORY_TYPES, ITEM_CONDITIONS, PART_QUALITY, PART_TYPES, accessoryErrors, buildAccessoryListing } from '@/lib/sellAccessory';
import { FULFIL, fulfilmentError, fulfilmentFields } from '@/lib/sellFulfilment';
import { notifyError, notifySuccess } from '@/lib/toast';

const input = 'mt-1.5 w-full rounded-xl border-[1.5px] border-pt-line bg-white px-3.5 py-2.5 text-[15px] font-semibold text-pt-ink outline-none focus:border-pt-primary disabled:bg-pt-page';
const chip = (on) => cx('rounded-xl border-[1.5px] px-4 py-2 text-[13.5px] font-semibold', on ? 'border-pt-primary bg-pt-tint text-pt-primary' : 'border-pt-line');

function Field({ id, label, required, hint, error, children }) {
  return (
    <div>
      <label htmlFor={id} className="block text-[13.5px] font-bold text-pt-ink">
        {label} {required ? <span className="text-pt-error">*</span> : null}
        {hint ? <span className="font-medium text-pt-muted"> {hint}</span> : null}
      </label>
      {children}
      {error ? <p className="mt-1 text-[12px] font-semibold text-pt-error">{error}</p> : null}
    </div>
  );
}

function Segmented({ label, options, value, onChange, error }) {
  return (
    <div className="sm:col-span-2">
      <p className="text-[13.5px] font-bold text-pt-ink">{label} <span className="text-pt-error">*</span></p>
      <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
        {options.map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={chip(value === v)}>{l}</button>
        ))}
      </div>
      {error ? <p className="mt-1 text-[12px] font-semibold text-pt-error">{error}</p> : null}
    </div>
  );
}

export default function AccessoryListingPage() {
  const go = useSellGo();
  const embed = useSellEmbed();
  // Embedded in the one-page Add Listing, the host passes the type; standalone, ?type= does.
  const typeParam = (useSearchParams().get('type') || '').toUpperCase();
  const part = (embed?.kind || typeParam) === 'SPARE_PART';
  const [a, setA] = useState({ accessoryType: '', accessoryName: '', partType: '', partName: '', partQuality: null, brandId: '', brandName: '', modelId: '', modelName: '', color: '', compatibleModels: '', itemCondition: null, description: '', photos: [], videoUrl: null, price: '', quantity: '1', clientRef: newClientRef() });
  const [brands, setBrands] = useState([]);
  const [models, setModels] = useState([]);
  const [colors, setColors] = useState([]);
  const [listErr, setListErr] = useState('');
  const [audiences, setAudiences] = useState([]);
  const [picked, setPicked] = useState([]);
  const [radius, setRadius] = useState('');
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(null);
  const [showErr, setShowErr] = useState(false);
  const set = (v) => setA((x) => ({ ...x, ...v }));
  const listingType = part ? 'SPARE_PART' : 'ACCESSORY';

  useEffect(() => {
    Promise.all([fetchAllBrands(), part ? [] : fetchColors()])
      .then(([b, c]) => { setBrands(b); setColors(c); })
      .catch(() => setListErr('Could not load brands and colours.'));
  }, [part]);
  useEffect(() => {
    setModels([]);
    if (!part || !a.brandId) return;
    fetchSellModels(a.brandId).then(setModels).catch(() => setListErr('Could not load models.'));
  }, [part, a.brandId]);

  const errs = useMemo(() => accessoryErrors({ ...a, listingType }), [a, listingType]);
  const fulErr = fulfilmentError({ audiences, picked, radius, quantity: a.quantity });
  const firstErr = Object.values(errs)[0] || fulErr;

  async function addPhotos(files) {
    setUploading(true);
    try {
      for (const f of Array.from(files || []).slice(0, 10 - a.photos.length)) {
        const url = await uploadSellPhoto(f, part ? 'spare-parts' : 'sell');
        if (url) setA((x) => ({ ...x, photos: [...x.photos, url].slice(0, 10) }));
      }
    } catch (e) {
      notifyError(e?.message || 'Could not upload the photo.');
    } finally {
      setUploading(false);
    }
  }

  async function submit(asDraft) {
    setShowErr(true);
    if (firstErr) return;
    setBusy(asDraft ? 'draft' : 'publish');
    try {
      const body = buildAccessoryListing({ ...a, listingType }, currentShopId(), fulfilmentFields({ audiences, picked, radius }));
      const res = await createSellListing(body, { clientRef: a.clientRef, status: asDraft ? 'DRAFT' : undefined });
      if (asDraft) {
        notifySuccess('Draft Saved. Publish it any time from My Listings → Draft.');
        go('/shop-home/sell/my-listings/?tab=DRAFT', { replace: true });
        return;
      }
      startSellDraft({ listed: { id: res?.id || null, title: body.title, price: body.price, image: body.imageUrl } });
      go('/shop-home/sell/listed/', { replace: true });
    } catch (e) {
      notifyError(e?.message || 'Could not save the listing.');
    } finally {
      setBusy(null);
    }
  }

  const e = showErr ? errs : {};
  const pickBrand = (id) => { const b = brands.find((x) => String(x.id) === id); set({ brandId: id, brandName: b?.name || '', modelId: '', modelName: '' }); };
  const pickModel = (id) => { const m = models.find((x) => String(x.id) === id); set({ modelId: id, modelName: m?.name || '' }); };

  return (
    <SellShell
      title={part ? 'Add Spare Part Details' : 'Add Accessory Details'}
      subtitle={part ? 'Sell a spare part' : 'Sell an accessory'}
      width="max-w-5xl"
      footer={
        <SellFooter width="max-w-5xl" caption={showErr && firstErr ? firstErr : uploading ? 'Uploading photo…' : listErr || null}>
          <SellButton variant="outline" className="whitespace-nowrap" onClick={() => submit(true)} loading={busy === 'draft'} disabled={Boolean(busy) || uploading}>Save as Draft</SellButton>
          <SellButton onClick={() => submit(false)} loading={busy === 'publish'} disabled={Boolean(busy) || uploading}>Publish</SellButton>
        </SellFooter>
      }
    >
      <section className="grid gap-4 rounded-xl border border-pt-line bg-white p-4 sm:grid-cols-2 sm:p-6">
        {part ? (
          <>
            <Field id="part-type" label="Part Type" required error={e.partType}>
              <select id="part-type" value={a.partType} onChange={(ev) => set({ partType: ev.target.value })} className={input}>
                <option value="">Select part type</option>
                {PART_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field id="part-name" label="Part Name" required error={e.partName}>
              <input id="part-name" maxLength={80} placeholder="e.g. OLED Display with Frame" value={a.partName} onChange={(ev) => set({ partName: ev.target.value })} className={input} />
            </Field>
          </>
        ) : (
          <>
            <Field id="acc-type" label="Accessory Type" required error={e.accessoryType}>
              <select id="acc-type" value={a.accessoryType} onChange={(ev) => set({ accessoryType: ev.target.value })} className={input}>
                <option value="">Select accessory type</option>
                {ACCESSORY_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field id="acc-name" label="Accessory Name" required error={e.accessoryName}>
              <input id="acc-name" maxLength={80} placeholder="e.g. 20W USB-C Fast Charger" value={a.accessoryName} onChange={(ev) => set({ accessoryName: ev.target.value })} className={input} />
            </Field>
          </>
        )}
        <Field id="acc-brand" label="Brand" required={part} hint={part ? null : '(Optional)'} error={e.brandId}>
          <select id="acc-brand" value={a.brandId} onChange={(ev) => pickBrand(ev.target.value)} className={input}>
            <option value="">Select brand</option>
            {brands.map((b) => <option key={b.id} value={String(b.id)}>{b.name}</option>)}
          </select>
        </Field>
        {part ? (
          <Field id="part-model" label="Model" required error={e.modelId}>
            <select id="part-model" value={a.modelId} disabled={!a.brandId} onChange={(ev) => pickModel(ev.target.value)} className={input}>
              <option value="">Select model</option>
              {models.map((m) => <option key={m.id} value={String(m.id)}>{m.name}</option>)}
            </select>
          </Field>
        ) : (
          <Field id="acc-color" label="Color" hint="(Optional)">
            <select id="acc-color" value={a.color} onChange={(ev) => set({ color: ev.target.value })} className={input}>
              <option value="">Select color</option>
              {colors.map((c) => <option key={c.id || c.name} value={c.name}>{c.name}</option>)}
            </select>
          </Field>
        )}
        <div className="sm:col-span-2">
          {part ? (
            <Field id="part-desc" label="Description" required error={e.compatibleModels}>
              <input id="part-desc" maxLength={160} placeholder="Describe the part" value={a.compatibleModels} onChange={(ev) => set({ compatibleModels: ev.target.value })} className={input} />
            </Field>
          ) : (
            <Field id="acc-compat" label="Compatible With" hint="(Optional)">
              <input id="acc-compat" maxLength={160} placeholder="e.g. iPhone 13 / 14 / 15" value={a.compatibleModels} onChange={(ev) => set({ compatibleModels: ev.target.value })} className={input} />
            </Field>
          )}
        </div>
        {part ? <Segmented label="Part Quality" options={PART_QUALITY} value={a.partQuality} onChange={(v) => set({ partQuality: v })} error={e.partQuality} /> : null}
        <Segmented label="Condition Type" options={ITEM_CONDITIONS} value={a.itemCondition} onChange={(v) => set({ itemCondition: v })} error={e.itemCondition} />
        {!part ? (
          <div className="sm:col-span-2">
            <Field id="acc-desc" label="Description" hint="(Optional)">
              <textarea id="acc-desc" rows={3} maxLength={1000} value={a.description} onChange={(ev) => set({ description: ev.target.value })} className={input} />
            </Field>
          </div>
        ) : null}
      </section>

      <section className="space-y-5 rounded-xl border border-pt-line bg-white p-4 sm:p-6">
        <div>
          <p className="text-[13.5px] font-bold text-pt-ink">Add Photos (1 – 10) <span className="text-pt-error">*</span></p>
          <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
            {a.photos.map((u, i) => (
              <div key={u} className="relative aspect-square overflow-hidden rounded-xl border border-pt-line">
                {/* eslint-disable-next-line @next/next/no-img-element -- uploaded photo URL. */}
                <img src={u} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
                {i === 0 ? <span className="absolute left-1.5 top-1.5 rounded-md bg-pt-primary px-1.5 text-[10.5px] font-bold text-white">Cover</span> : null}
                <button type="button" aria-label="Remove photo" onClick={() => set({ photos: a.photos.filter((x) => x !== u) })} className="absolute right-1.5 top-1.5 rounded-full bg-white/90 p-1"><X className="h-3.5 w-3.5" /></button>
              </div>
            ))}
            {a.photos.length < 10 ? (
              <label className={cx('flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed border-pt-primary/40 text-[12px] font-semibold text-pt-primary', uploading ? 'cursor-wait' : 'cursor-pointer')}>
                {uploading ? <Loader2 className="h-6 w-6 animate-spin" /> : <CloudUpload className="h-6 w-6" />}
                Add photo
                <input type="file" accept="image/*" multiple className="sr-only" disabled={uploading} onChange={(ev) => { addPhotos(ev.target.files); ev.target.value = ''; }} />
              </label>
            ) : null}
          </div>
          {e.photos ? <p className="mt-1 text-[12px] font-semibold text-pt-error">{e.photos}</p> : null}
        </div>
        <SellVideoPicker value={a.videoUrl} onChange={(v) => set({ videoUrl: v })} disabled={uploading} />
      </section>

      <section className="rounded-xl border border-pt-line bg-white p-4 sm:p-6">
        <div className="grid max-w-[460px] grid-cols-2 gap-3">
          <Field id="acc-price" label="Selling Price (Fixed)" required error={e.price}>
            <input id="acc-price" inputMode="decimal" placeholder="₹" value={a.price} onChange={(ev) => set({ price: ev.target.value.replace(/[^\d.]/g, '') })} className={input} />
          </Field>
          <Field id="acc-qty" label="Stock Quantity" required>
            <input id="acc-qty" inputMode="numeric" value={a.quantity} onChange={(ev) => set({ quantity: ev.target.value.replace(/\D/g, '') })} className={input} />
          </Field>
        </div>
        <p className="mt-4 text-[13.5px] font-bold text-pt-ink">Order Fulfillment</p>
        <p className="text-[12.5px] text-pt-muted">Who buys and how they get the item</p>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Buyer type">
          {[['CUSTOMER', 'Customers'], ['SHOP', 'Shops']].map(([k, l]) => {
            const on = audiences.includes(k);
            return <button key={k} type="button" aria-pressed={on} onClick={() => setAudiences((x) => (on ? x.filter((y) => y !== k) : [...x, k]))} className={chip(on)}>{l}</button>;
          })}
        </div>
        {audiences.length ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-2" role="group" aria-label="How they buy">
            {audiences.flatMap((k) => FULFIL[k]).map((f) => {
              const on = picked.includes(f.key);
              return (
                <button key={f.key} type="button" aria-pressed={on} onClick={() => setPicked((x) => (on ? x.filter((y) => y !== f.key) : [...x, f.key]))} className={cx('rounded-xl border-[1.5px] p-3 text-left', on ? 'border-pt-primary bg-pt-tint' : 'border-pt-line')}>
                  <span className="block text-[13.5px] font-bold text-pt-ink">{f.title}</span>
                  <span className="block text-[12px] text-pt-muted">{f.sub}</span>
                </button>
              );
            })}
          </div>
        ) : null}
        {picked.includes('HOME') && audiences.includes('CUSTOMER') ? (
          <div className="mt-3 max-w-[220px]">
            <Field id="acc-radius" label="Delivery radius (KM)">
              <input id="acc-radius" inputMode="numeric" value={radius} onChange={(ev) => setRadius(ev.target.value.replace(/[^\d.]/g, ''))} className={input} />
            </Field>
          </div>
        ) : null}
        {showErr && fulErr ? <p className="mt-2 text-[12.5px] font-semibold text-pt-error">{fulErr}</p> : null}
      </section>
    </SellShell>
  );
}
