'use client';

/**
 * /shop-home/sell/accessory/ — Accessory listing (Partner App "Add Accessory Details"):
 * type, name, brand, color, compatible with, condition type, photos (1–10),
 * price, quantity, who can buy, then Save as Draft or Publish.
 */

import { useMemo, useState } from 'react';
import { CloudUpload, Loader2, X } from 'lucide-react';

import { cx } from '@/components/site/ui';
import { SellButton, SellFooter, SellShell } from '@/components/shop-dashboard/SellStep';
import { useRouter } from '@/lib/portalNavigation';
import { currentShopId } from '@/lib/sellFlow';
import { createSellListing, uploadSellPhoto } from '@/lib/sellListing';
import { newClientRef } from '@/lib/listingRules';
import { ACCESSORY_TYPES, ITEM_CONDITIONS, accessoryErrors, buildAccessoryListing } from '@/lib/sellAccessory';
import { FULFIL, fulfilmentError, fulfilmentFields } from '@/lib/sellFulfilment';
import { notifyError } from '@/lib/toast';

const input = 'mt-1.5 w-full rounded-2xl border-[1.5px] border-[#ECECEC] bg-white px-3.5 py-2.5 text-[15px] font-semibold text-[#111111] outline-none focus:border-[#035C6C]';
const chip = (on) => cx('rounded-xl border-[1.5px] px-4 py-2 text-[13.5px] font-semibold', on ? 'border-[#035C6C] bg-[#E5F3F5] text-[#035C6C]' : 'border-[#ECECEC]');

function Field({ id, label, required, hint, error, children }) {
  return (
    <div>
      <label htmlFor={id} className="block text-[13.5px] font-bold text-[#111111]">
        {label} {required ? <span className="text-[#B91C1C]">*</span> : null}
        {hint ? <span className="font-medium text-[#666666]"> {hint}</span> : null}
      </label>
      {children}
      {error ? <p className="mt-1 text-[12px] font-semibold text-[#B91C1C]">{error}</p> : null}
    </div>
  );
}

export default function AccessoryListingPage() {
  const router = useRouter();
  const [a, setA] = useState({ accessoryType: '', accessoryName: '', brandName: '', color: '', compatibleModels: '', itemCondition: null, description: '', photos: [], price: '', quantity: '1', clientRef: newClientRef() });
  const [audiences, setAudiences] = useState([]);
  const [picked, setPicked] = useState([]);
  const [radius, setRadius] = useState('');
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(null);
  const [showErr, setShowErr] = useState(false);
  const set = (v) => setA((x) => ({ ...x, ...v }));

  const errs = useMemo(() => accessoryErrors(a), [a]);
  const fulErr = fulfilmentError({ audiences, picked, radius, quantity: a.quantity });
  const firstErr = Object.values(errs)[0] || fulErr;

  async function addPhotos(files) {
    setUploading(true);
    try {
      for (const f of Array.from(files || []).slice(0, 10 - a.photos.length)) {
        const url = await uploadSellPhoto(f, 'sell');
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
      const body = buildAccessoryListing(a, currentShopId(), fulfilmentFields({ audiences, picked, radius }));
      await createSellListing(body, { clientRef: a.clientRef, status: asDraft ? 'DRAFT' : undefined });
      router.replace(asDraft ? '/shop-home/sell/my-listings/?tab=DRAFT' : '/shop-home/sell/listed/');
    } catch (e) {
      notifyError(e?.message || 'Could not save the listing.');
    } finally {
      setBusy(null);
    }
  }

  const e = showErr ? errs : {};
  return (
    <SellShell
      title="Add Accessory Details"
      subtitle="Sell an accessory"
      footer={
        <SellFooter caption={showErr && firstErr ? firstErr : uploading ? 'Uploading photo…' : null}>
          <SellButton variant="outline" className="whitespace-nowrap" onClick={() => submit(true)} loading={busy === 'draft'} disabled={Boolean(busy) || uploading}>Save as Draft</SellButton>
          <SellButton onClick={() => submit(false)} loading={busy === 'publish'} disabled={Boolean(busy) || uploading}>Publish</SellButton>
        </SellFooter>
      }
    >
      <section className="grid gap-4 rounded-[20px] border border-[#ECECEC] bg-white p-4 sm:grid-cols-2 sm:p-6">
        <Field id="acc-type" label="Accessory Type" required error={e.accessoryType}>
          <select id="acc-type" value={a.accessoryType} onChange={(ev) => set({ accessoryType: ev.target.value })} className={input}>
            <option value="">Select accessory type</option>
            {ACCESSORY_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </Field>
        <Field id="acc-name" label="Accessory Name" required error={e.accessoryName}>
          <input id="acc-name" maxLength={80} placeholder="e.g. 20W USB-C Fast Charger" value={a.accessoryName} onChange={(ev) => set({ accessoryName: ev.target.value })} className={input} />
        </Field>
        <Field id="acc-brand" label="Brand" hint="(Optional)">
          <input id="acc-brand" maxLength={60} placeholder="Select brand" value={a.brandName} onChange={(ev) => set({ brandName: ev.target.value })} className={input} />
        </Field>
        <Field id="acc-color" label="Color" hint="(Optional)">
          <input id="acc-color" maxLength={40} placeholder="Select color" value={a.color} onChange={(ev) => set({ color: ev.target.value })} className={input} />
        </Field>
        <div className="sm:col-span-2">
          <Field id="acc-compat" label="Compatible With" hint="(Optional)">
            <input id="acc-compat" maxLength={160} placeholder="e.g. iPhone 13 / 14 / 15" value={a.compatibleModels} onChange={(ev) => set({ compatibleModels: ev.target.value })} className={input} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <p className="text-[13.5px] font-bold text-[#111111]">Condition Type <span className="text-[#B91C1C]">*</span></p>
          <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Condition Type">
            {ITEM_CONDITIONS.map(([v, l]) => (
              <button key={v} type="button" role="radio" aria-checked={a.itemCondition === v} onClick={() => set({ itemCondition: v })} className={chip(a.itemCondition === v)}>{l}</button>
            ))}
          </div>
          {e.itemCondition ? <p className="mt-1 text-[12px] font-semibold text-[#B91C1C]">{e.itemCondition}</p> : null}
        </div>
        <div className="sm:col-span-2">
          <Field id="acc-desc" label="Description" hint="(Optional)">
            <textarea id="acc-desc" rows={3} maxLength={1000} value={a.description} onChange={(ev) => set({ description: ev.target.value })} className={input} />
          </Field>
        </div>
      </section>

      <section className="rounded-[20px] border border-[#ECECEC] bg-white p-4 sm:p-6">
        <p className="text-[13.5px] font-bold text-[#111111]">Add Photos (1 – 10) <span className="text-[#B91C1C]">*</span></p>
        <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
          {a.photos.map((u, i) => (
            <div key={u} className="relative aspect-square overflow-hidden rounded-2xl border border-[#ECECEC]">
              {/* eslint-disable-next-line @next/next/no-img-element -- uploaded photo URL. */}
              <img src={u} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
              {i === 0 ? <span className="absolute left-1.5 top-1.5 rounded-md bg-[#035C6C] px-1.5 text-[10.5px] font-bold text-white">Cover</span> : null}
              <button type="button" aria-label="Remove photo" onClick={() => set({ photos: a.photos.filter((x) => x !== u) })} className="absolute right-1.5 top-1.5 rounded-full bg-white/90 p-1"><X className="h-3.5 w-3.5" /></button>
            </div>
          ))}
          {a.photos.length < 10 ? (
            <label className={cx('flex aspect-square flex-col items-center justify-center gap-1 rounded-2xl border-[1.5px] border-dashed border-[#035C6C]/40 text-[12px] font-semibold text-[#035C6C]', uploading ? 'cursor-wait' : 'cursor-pointer')}>
              {uploading ? <Loader2 className="h-6 w-6 animate-spin" /> : <CloudUpload className="h-6 w-6" />}
              Add photo
              <input type="file" accept="image/*" multiple className="sr-only" disabled={uploading} onChange={(ev) => { addPhotos(ev.target.files); ev.target.value = ''; }} />
            </label>
          ) : null}
        </div>
        {e.photos ? <p className="mt-1 text-[12px] font-semibold text-[#B91C1C]">{e.photos}</p> : null}
      </section>

      <section className="rounded-[20px] border border-[#ECECEC] bg-white p-4 sm:p-6">
        <div className="grid max-w-[460px] grid-cols-2 gap-3">
          <Field id="acc-price" label="Price (₹)" required error={e.price}>
            <input id="acc-price" inputMode="decimal" value={a.price} onChange={(ev) => set({ price: ev.target.value.replace(/[^\d.]/g, '') })} className={input} />
          </Field>
          <Field id="acc-qty" label="Quantity" required>
            <input id="acc-qty" inputMode="numeric" value={a.quantity} onChange={(ev) => set({ quantity: ev.target.value.replace(/\D/g, '') })} className={input} />
          </Field>
        </div>
        <p className="mt-4 text-[13.5px] font-bold text-[#111111]">Who can buy?</p>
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
                <button key={f.key} type="button" aria-pressed={on} onClick={() => setPicked((x) => (on ? x.filter((y) => y !== f.key) : [...x, f.key]))} className={cx('rounded-2xl border-[1.5px] p-3 text-left', on ? 'border-[#035C6C] bg-[#E5F3F5]' : 'border-[#ECECEC]')}>
                  <span className="block text-[13.5px] font-bold text-[#111111]">{f.title}</span>
                  <span className="block text-[12px] text-[#666666]">{f.sub}</span>
                </button>
              );
            })}
          </div>
        ) : null}
        {picked.includes('HOME') && audiences.includes('CUSTOMER') ? (
          <div className="mt-3 max-w-[220px]">
            <Field id="acc-radius" label="Delivery radius (km)">
              <input id="acc-radius" inputMode="numeric" value={radius} onChange={(ev) => setRadius(ev.target.value.replace(/[^\d.]/g, ''))} className={input} />
            </Field>
          </div>
        ) : null}
        {showErr && fulErr ? <p className="mt-2 text-[12.5px] font-semibold text-[#B91C1C]">{fulErr}</p> : null}
      </section>
    </SellShell>
  );
}
