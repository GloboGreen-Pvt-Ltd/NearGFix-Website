'use client';

/**
 * /shop-home/sell/publish/ — Partner App SellStepPriceScreen ("Price & Publish",
 * Step 3 of 3): Selling Price (Fixed) + Stock Quantity stepper, Order Fulfillment
 * (Customer / Shop checkboxes, each with its own options and the Delivery radius),
 * Listing Summary (photos, Product / Condition / Media with Edit), Publish Listing.
 * Posts the same listing as before (buildDeviceListing + fulfilment fields), with
 * one idempotency key per draft so a double click can't list twice.
 */

import { useState } from 'react';
import { Check, Minus, Pencil, Plus } from 'lucide-react';

import { cx } from '@/components/site/ui';
import Link from '@/components/PortalLink';
import { SellButton, SellFooter, SellLoading, SellMissingDraft, SellShell, useSellEmbed, useSellGo } from '@/components/shop-dashboard/SellStep';
import SellStepper from '@/components/shop-dashboard/SellStepper';
import { SELL_STEP_HREF, currentShopId } from '@/lib/sellFlow';
import { buildDeviceListing, createSellListing, deviceSpecs, draftPhotoList, saveSellDraft, startSellDraft, useSellDraft } from '@/lib/sellListing';
import { newClientRef } from '@/lib/listingRules';
import { FULFIL, fulfilmentError, fulfilmentFields, withSellFulfilment } from '@/lib/sellFulfilment';
import { notifyError } from '@/lib/toast';

const WIDE = 'max-w-3xl';
const MAX_PRICE = 10000000;
const ITEM_LABEL = { NEW: 'New', USED: 'Used', REFURBISHED: 'Refurbished' };
const WORKING_LABEL = { WORKING: 'Working', DEAD: 'Dead / for parts', UNVERIFIED: 'Unverified' };
const AUDIENCES = [['CUSTOMER', 'Customer', 'NearGFix app buyers'], ['SHOP', 'Shop', 'Other shops']];
const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

function Section({ title, sub, children }) {
  return (
    <section className="rounded-xl border border-pt-line bg-white p-4 sm:p-6">
      <h2 className="text-[15.5px] font-semibold text-pt-ink sm:text-[17px]">{title}</h2>
      {sub ? <p className="mt-0.5 text-[12.5px] text-pt-muted">{sub}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}
const Row = ({ label, value }) => (value ? (
  <div className="flex gap-3 py-1 text-pt-label">
    <span className="w-[36%] shrink-0 font-normal text-pt-muted">{label}</span>
    <span className="min-w-0 flex-1 truncate font-medium text-pt-ink" title={typeof value === 'string' ? value : undefined}>{value}</span>
  </div>
) : null);
function Head({ title, href }) {
  const embed = useSellEmbed();
  return (
  <div className="mt-2 flex items-center border-t border-pt-line pt-2">
    <span className="flex-1 text-pt-label font-semibold text-pt-ink">{title}</span>
    {href && embed?.onEdit ? <button type="button" onClick={() => embed.onEdit(href)} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-pt-primary"><Pencil className="h-3.5 w-3.5" aria-hidden="true" />Edit</button> : href ? <Link href={href} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-pt-primary"><Pencil className="h-3.5 w-3.5" aria-hidden="true" />Edit</Link> : null}
  </div>
  );
}

/** App ChoiceCard: title + sub with a round check on the right. */
function ChoiceCard({ title, sub, on, onClick }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={onClick} className={cx('flex w-full items-center gap-3 rounded-lg border-[1.5px] px-3 py-2 text-left transition', on ? 'border-pt-success bg-pt-success-bg' : 'border-pt-line bg-white hover:border-pt-success/50')}>
      <span className="min-w-0 flex-1">
        <span className="block text-pt-label font-semibold text-pt-ink">{title}</span>
        <span className="block truncate text-pt-meta text-pt-muted">{sub}</span>
      </span>
      <span className={cx('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2', on ? 'border-pt-success bg-pt-success' : 'border-pt-line bg-white')}>{on ? <Check className="h-3 w-3 text-white" strokeWidth={3} /> : null}</span>
    </button>
  );
}

export default function PublishPage() {
  const go = useSellGo();
  const draft = useSellDraft();
  const [priceText, setPriceText] = useState(null); // null = untouched → draft
  const [qty, setQty] = useState(null);
  const [audiences, setAudiences] = useState(null);
  const [picked, setPicked] = useState(null);
  const [radius, setRadius] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showErr, setShowErr] = useState(false);

  const shell = { title: 'Price & Publish', subtitle: 'Step 3 of 3 • Set price & publish', width: WIDE };
  if (draft === undefined) return <SellShell {...shell}><SellLoading /></SellShell>;
  const photos = draft ? draftPhotoList(draft) : [];
  if (!draft?.device || !draft?.workingCondition || !photos.length) return <SellShell {...shell}><SellMissingDraft /></SellShell>;

  // Coming back keeps what was entered (draft.pricing = the app's pricing section).
  const pr = draft.pricing || {};
  const device = draft.device;
  const imei = String(device.imei || '').trim();
  const price = priceText ?? (pr.price ? String(pr.price) : '');
  const quantity = imei ? 1 : Number(qty ?? pr.quantity ?? 1);
  const aud = audiences ?? (pr.buyerType === 'BOTH' ? ['CUSTOMER', 'SHOP'] : pr.buyerType ? [pr.buyerType] : []);
  const keys = picked ?? (pr.fulfilmentKeys || []);
  const km = radius ?? (pr.deliveryRadiusKm ? String(pr.deliveryRadiusKm) : '');
  const savePricing = (patch) => saveSellDraft({ pricing: { ...pr, price: Number(price) || null, quantity, buyerType: aud.length === 2 ? 'BOTH' : aud[0] || null, fulfilmentKeys: keys, deliveryRadiusKm: km || null, ...patch } });

  const priceNum = Number(price);
  const priceErr = !(priceNum > 0) ? 'Enter the selling price' : priceNum > MAX_PRICE ? 'Price is too high' : null;
  const fulErr = fulfilmentError({ audiences: aud, picked: keys, radius: km, quantity: String(quantity) });
  const firstErr = priceErr || fulErr; // IMEI is checked on Condition & Description

  const toggleAudience = (k) => {
    const next = aud.includes(k) ? aud.filter((x) => x !== k) : [...aud, k];
    setAudiences(next);
    // Options of a buyer type that is switched off go with it.
    setPicked(keys.filter((key) => next.some((a) => FULFIL[a].some((f) => f.key === key))));
  };
  const toggleKey = (key) => setPicked(keys.includes(key) ? keys.filter((x) => x !== key) : [...keys, key]);

  const conditionLine = [ITEM_LABEL[draft.itemCondition], WORKING_LABEL[draft.workingCondition]].filter(Boolean).join(' · ');
  const specLine = [deviceSpecs(device), device.color].filter(Boolean).join(' · ');
  const title = `${device.modelName || draft.model?.name || 'Device'}${deviceSpecs(device) ? ` (${deviceSpecs(device)})` : ''}`;
  const fulLine = [aud.length === 2 ? 'Customers & shops' : aud[0] === 'SHOP' ? 'Shop buyers' : aud[0] ? 'Customers' : null, ...keys.map((k) => [...FULFIL.CUSTOMER, ...FULFIL.SHOP].find((f) => f.key === k)?.title)].filter(Boolean).join(' · ');

  async function publish() {
    setShowErr(true);
    savePricing();
    if (firstErr || busy) return;
    setBusy(true);
    const clientRef = draft.clientRef || newClientRef();
    if (!draft.clientRef) saveSellDraft({ clientRef });
    try {
      const ff = fulfilmentFields({ audiences: aud, picked: keys, radius: km });
      const body = buildDeviceListing(draft, priceNum, currentShopId());
      const res = await createSellListing({ ...body, fulfilmentOptions: ff.fulfilmentOptions, negotiable: false, quantity, imei: imei || null, assessmentJson: withSellFulfilment(body.assessmentJson, ff.sellFulfilment) }, { clientRef });
      startSellDraft({ listed: { id: res?.id || null, title, price: priceNum, image: photos[0], specs: [device.storageLabel, conditionLine].filter(Boolean).join(' · '), status: 'ACTIVE' } });
      go(SELL_STEP_HREF.listed, { replace: true });
    } catch (err) {
      notifyError(err?.message || 'Could not publish the listing.');
      setBusy(false);
    }
  }

  const input = 'h-10 w-full rounded-lg border-[1.5px] border-pt-line bg-white px-3 text-pt-body font-semibold text-pt-ink outline-none focus:border-pt-primary';
  return (
    <SellShell
      {...shell}
      footer={
        <SellFooter width={WIDE} caption={showErr && firstErr ? firstErr : null}>
          <SellButton onClick={publish} loading={busy} disabled={busy} icon={Check} className="bg-pt-success hover:bg-[#019466]">Publish Listing</SellButton>
        </SellFooter>
      }
    >
      <SellStepper step={3} />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <section className="space-y-4 rounded-xl border border-pt-line bg-white p-4 sm:p-5">
        <div>
          <h2 className="text-pt-sub text-pt-ink">Pricing &amp; Fulfillment</h2>
          <p className="text-pt-meta text-pt-muted">Set the price, stock and who can buy</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="pp-price" className="mb-1.5 block text-pt-label text-pt-ink">Selling Price (Fixed) <span className="text-pt-error">*</span></label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-pt-body font-semibold text-pt-ink">₹</span>
              <input id="pp-price" inputMode="numeric" placeholder="0" value={price} onChange={(ev) => setPriceText(ev.target.value.replace(/\D/g, '').slice(0, 8))} onBlur={() => savePricing()} className={cx(input, 'pl-7')} />
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-pt-label text-pt-ink">Stock Quantity <span className="text-pt-error">*</span>{imei ? <span className="font-normal text-pt-muted"> (1 · IMEI)</span> : null}</p>
            <div className="flex h-10 items-center justify-between rounded-lg border-[1.5px] border-pt-line px-1.5">
              <button type="button" aria-label="Decrease quantity" disabled={imei || quantity <= 1} onClick={() => setQty(Math.max(1, quantity - 1))} className="p-1.5 text-pt-ink disabled:text-[#C9CED6]"><Minus className="h-4 w-4" /></button>
              <span className="text-pt-body font-semibold text-pt-ink">{quantity}</span>
              <button type="button" aria-label="Increase quantity" disabled={Boolean(imei) || quantity >= 999} onClick={() => setQty(quantity + 1)} className="p-1.5 text-pt-ink disabled:text-[#C9CED6]"><Plus className="h-4 w-4" /></button>
            </div>
          </div>
          {showErr && priceErr ? <p className="col-span-2 text-pt-meta font-semibold text-pt-error">{priceErr}</p> : null}
        </div>

        <div className="border-t border-pt-line pt-3">
          <p className="mb-2 text-pt-label text-pt-ink">Order Fulfillment <span className="font-normal text-pt-muted">· who buys and how they get the item</span></p>
          <div className="grid grid-cols-2 gap-2">
            {AUDIENCES.map(([k, label, sub]) => {
              const on = aud.includes(k);
              return (
                <button key={k} type="button" role="checkbox" aria-checked={on} onClick={() => toggleAudience(k)} className={cx('flex items-center gap-2.5 rounded-lg border-[1.5px] px-3 py-2 text-left transition', on ? 'border-pt-success bg-pt-success-bg' : 'border-pt-line bg-white')}>
                  <span className={cx('flex h-4 w-4 shrink-0 items-center justify-center rounded border-2', on ? 'border-pt-success bg-pt-success' : 'border-pt-line bg-white')}>{on ? <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} /> : null}</span>
                  <span className="min-w-0">
                    <span className="block text-pt-label font-semibold text-pt-ink">{label}</span>
                    <span className="block truncate text-pt-meta text-pt-muted">{sub}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {['CUSTOMER', 'SHOP'].filter((k) => aud.includes(k)).map((k) => (
            <div key={k} className="mt-3">
              <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-pt-muted">{k === 'CUSTOMER' ? 'CUSTOMER OPTIONS' : 'SHOP OPTIONS'}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {FULFIL[k].map((f) => (
                  <div key={f.key} className={f.key === 'HOME' && keys.includes('HOME') ? 'sm:col-span-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_160px] sm:items-end' : ''}>
                    <ChoiceCard title={f.title} sub={f.sub} on={keys.includes(f.key)} onClick={() => toggleKey(f.key)} />
                    {f.key === 'HOME' && keys.includes('HOME') ? (
                      <div>
                        <label htmlFor="pp-radius" className="mb-1 block text-pt-meta font-medium text-pt-ink">Delivery radius (KM) <span className="text-pt-error">*</span></label>
                        <input id="pp-radius" inputMode="numeric" placeholder="e.g. 10" value={km} onChange={(ev) => setRadius(ev.target.value.replace(/\D/g, '').slice(0, 3))} className={input} />
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ))}
          {aud.length && !keys.length ? <p className="mt-1 text-pt-meta text-pt-muted">Select at least one option to publish.</p> : null}
          {showErr && fulErr ? <p className="mt-1 text-pt-meta font-semibold text-pt-error">{fulErr}</p> : null}
        </div>
      </section>

      <section className="rounded-xl border border-pt-line bg-white p-4 sm:p-5">
        <h2 className="text-pt-sub text-pt-ink">Listing Summary</h2>
        <p className="text-pt-meta text-pt-muted">Check everything before you publish</p>
        <div className="mt-3 flex items-center gap-3">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-pt-card text-pt-ink">{title}</span>
            {specLine ? <span className="block truncate text-pt-meta text-pt-muted">{specLine}</span> : null}
          </span>
          <span className="shrink-0 text-pt-sub font-semibold text-pt-primary">{priceNum > 0 ? rupees(priceNum) : 'No price yet'}</span>
        </div>
        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
          {photos.map((u, i) => (
            <span key={u} className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-[#F3F3F3]">
              {/* eslint-disable-next-line @next/next/no-img-element -- uploaded photo URL. */}
              <img src={u} alt="" className="h-full w-full object-cover" />
              {i === 0 ? <span className="absolute inset-x-0 bottom-0 bg-pt-primary text-center text-[8.5px] font-semibold text-white">COVER</span> : null}
            </span>
          ))}
        </div>
        <Head title="Product" href={SELL_STEP_HREF.variant} />
        <Row label="Item" value={title} />
        <Row label="Model number" value={device.modelNumber || draft.model?.modelNumber} />
        <Row label="IMEI" value={imei} />
        <Head title="Condition" href={SELL_STEP_HREF.description} />
        <Row label="Condition" value={conditionLine} />
        <Row label="Description" value={draft.deviceDescription || '—'} />
        <Row label="Defects" value={(draft.issues || []).map((i) => i.name).filter(Boolean).join(', ')} />
        <Row label="In the box" value={(draft.accessories || []).map((a) => a.label).join(', ')} />
        <Head title="Media" href={SELL_STEP_HREF.description} />
        <Row label="Photos" value={`${photos.length} photo${photos.length === 1 ? '' : 's'}${draft.videoUrl ? ' + video' : ''}`} />
        <Row label="Stock" value={`${quantity} unit${quantity === 1 ? '' : 's'}`} />
        <Row label="Fulfilment" value={fulLine || '—'} />
      </section>
      </div>
    </SellShell>
  );
}
