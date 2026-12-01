'use client';

/**
 * /shop-home/sell/price/ — Sell your Gadget: the shop types its price, then
 * confirms (the Partner app's OwnerSellGadgetPriceScreen). There is no
 * pricing formula or quote API — the price is the owner's own.
 *
 *   Device       one POST /shop/marketplace/products (legacy /marketplace/products) (buildDeviceListing)
 *   Save as Draft  same POST with status DRAFT (v2 servers only) → My Listings · Draft
 *   Duplicates   one clientRef per draft (parts: <ref>-p<idx>) — a repeat submit replays, never duplicates
 *   Spare parts  one POST per part priced above 0 (buildSparePartListing);
 *                parts already listed are skipped if a retry follows a failure
 *
 * On success the draft is replaced by just { listed } — so Back can't post the
 * same listing again — and the Listed page opens.
 */

import { useEffect, useRef, useState } from 'react';
import { useRouter } from '@/lib/portalNavigation';
import { Check, IndianRupee, Tag, Wrench } from 'lucide-react';

import { cx } from '@/components/site/ui';
import {
  SellButton,
  SellFooter,
  SellIntro,
  SellLoading,
  SellMissingDraft,
  SellShell,
  SellThumb,
} from '@/components/shop-dashboard/SellStep';
import { SELL_STEP_HREF, currentShopId } from '@/lib/sellFlow';
import {
  buildDeviceListing,
  buildSparePartListing,
  createSellListing,
  deviceSpecs,
  draftCategoryCode,
  draftPhotoList,
  formatPrice,
  saveSellDraft,
  startSellDraft,
  toPrice,
  useSellDraft,
} from '@/lib/sellListing';
import { notifyError, notifySuccess } from '@/lib/toast';
import { detectSellApiMode } from '@/lib/buySellApi';
import { imeiError, newClientRef } from '@/lib/listingRules';
import { PART_QUALITY } from '@/lib/sellAccessory';
import { FULFIL, fulfilmentError, fulfilmentFields, withSellFulfilment } from '@/lib/sellFulfilment';

const firstOf = (obj) => Object.values(obj || {}).find(Boolean) || null;

function PriceInput({ id, value, onChange, large, label }) {
  const has = toPrice(value) > 0;
  return (
    <div
      className={cx(
        'flex items-center rounded-2xl border-[1.5px] px-3.5 transition focus-within:border-[#035C6C] focus-within:ring-4 focus-within:ring-[#035C6C]/10',
        has ? 'border-[#035C6C] bg-[#E5F3F5]' : 'border-[#ECECEC] bg-white',
      )}
    >
      <span className={cx('mr-1.5 font-extrabold text-[#111111]', large ? 'text-[20px]' : 'text-[15px]')}>₹</span>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="decimal"
        placeholder="0"
        aria-label={label}
        className={cx('min-w-0 flex-1 bg-transparent font-extrabold text-[#111111] outline-none placeholder:text-[#98A2B3]', large ? 'py-3 text-[20px]' : 'py-2 text-[15px]')}
      />
    </div>
  );
}

export default function PricePage() {
  const router = useRouter();
  const draft = useSellDraft();
  const [priceText, setPriceText] = useState('');
  const [partPrices, setPartPrices] = useState({}); // part index -> text
  const [posted, setPosted] = useState({}); // part index -> created listing
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [draftSupported, setDraftSupported] = useState(false);
  const [imeiText, setImeiText] = useState(null); // null = not edited yet (falls back to the draft's IMEI)
  // Who can buy and how (app SellStepPriceScreen): buyer type first, then that type's options.
  const [audiences, setAudiences] = useState([]);
  const [picked, setPicked] = useState([]);
  const [radius, setRadius] = useState('');
  const [qtyText, setQtyText] = useState('1');
  const [partQuality, setPartQuality] = useState(null); // app PART_QUALITY: required for spare parts
  const dialogRef = useRef(null);

  // "Save as Draft" only where the server keeps drafts (v2). Errors just hide the button.
  useEffect(() => {
    let alive = true;
    detectSellApiMode().then((m) => alive && setDraftSupported(m === 'v2')).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!confirming) return undefined;
    dialogRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && !submitting && setConfirming(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [confirming, submitting]);

  const parts = draft?.mode === 'parts' && Array.isArray(draft?.spareParts) && draft.spareParts.length ? draft.spareParts : null;
  const deviceReady = Boolean(draft?.mode !== 'parts' && draft?.device && draft?.descriptionType && (draft?.images || draftPhotoList(draft).length));
  const shell = { title: 'Sell your Gadget', subtitle: parts ? 'Spare parts' : draft?.model?.name };

  if (draft === undefined) return <SellShell {...shell}><SellLoading /></SellShell>;
  if (!parts && !deviceReady) return <SellShell {...shell}><SellMissingDraft /></SellShell>;

  const device = draft.device || {};
  const specs = deviceSpecs(device);
  const priceNum = toPrice(priceText);
  const priced = parts ? parts.map((part, idx) => ({ part, idx, price: toPrice(partPrices[idx]) })).filter((p) => p.price > 0) : [];
  const total = parts ? priced.reduce((s, p) => s + p.price, 0) : priceNum;
  // Optional IMEI / serial (Partner app rules): phones 15 digits, other devices 4–30 letters/digits/dashes.
  const isPhone = /MOBILE|PHONE/.test(draftCategoryCode(draft));
  const imei = String(imeiText ?? device.imei ?? '').trim();
  const imeiErr = parts ? null : imeiError(imei, { mobile: isPhone });
  const fulErr = fulfilmentError({ audiences, picked, radius, quantity: imei ? '1' : qtyText });
  const qualityErr = parts && !partQuality ? 'Select part quality' : null;
  const canSubmit = (parts ? priced.length > 0 : priceNum > 0) && !imeiErr && !fulErr && !qualityErr;
  const ff = fulfilmentFields({ audiences, picked, radius });
  const withFulfilment = (body, qty) => ({ ...body, fulfilmentOptions: ff.fulfilmentOptions, negotiable: ff.negotiable, quantity: qty, assessmentJson: withSellFulfilment(body.assessmentJson, ff.sellFulfilment) });
  const modalImage = parts ? firstOf(draft.partImages) : device.imageUrl;

  async function submit(asDraft = false) {
    if (submitting) return; // a fast double-click must not post twice
    setSubmitting(true);
    const shopId = currentShopId();
    // One idempotency key per draft, kept across retries and refreshes.
    const clientRef = draft.clientRef || newClientRef();
    if (!draft.clientRef) saveSellDraft({ clientRef });
    const opts = (ref) => ({ clientRef: ref, status: asDraft ? 'DRAFT' : undefined });
    const done = { ...posted };
    try {
      let listed;
      if (parts) {
        for (const p of priced) {
          if (done[p.idx]) continue;
          done[p.idx] = await createSellListing(withFulfilment(buildSparePartListing({ ...p.part, partQuality }, p.price, draft.partImages, shopId), 1), opts(`${clientRef}-p${p.idx}`));
          setPosted({ ...done });
        }
        const results = priced.map((p) => done[p.idx]);
        listed = {
          id: results[0]?.id || null,
          title: `Spare Parts (${results.length})`,
          price: total,
          image: firstOf(draft.partImages),
          count: results.length,
        };
      } else {
        // A listing with an IMEI is one physical unit (quantity 1).
        const res = await createSellListing({ ...withFulfilment(buildDeviceListing(draft, priceNum, shopId), imei ? 1 : Number(qtyText)), imei: imei || null }, opts(clientRef));
        listed = { id: res?.id || null, title: device.modelName || 'Device', price: priceNum, image: draftPhotoList(draft)[0] || device.imageUrl || null };
      }
      if (asDraft) {
        startSellDraft({});
        notifySuccess('Saved as draft. Publish it from My Listings when ready.');
        router.replace('/shop-home/sell/my-listings/?tab=DRAFT');
        return;
      }
      startSellDraft({ listed });
      router.replace(SELL_STEP_HREF.listed);
    } catch (err) {
      const detail = err?.message || 'Could not create the marketplace listing';
      const already = Object.keys(done).length;
      notifyError(
        `${parts && already ? `${already} of ${priced.length} parts listed. ` : ''}${err?.status ? `${detail} (HTTP ${err.status})` : detail}`,
      );
      setSubmitting(false);
      setConfirming(false);
    }
  }

  const footer = (
    <SellFooter caption={canSubmit ? null : imeiErr ? imeiErr : qualityErr && priced.length > 0 ? qualityErr : fulErr && (parts ? priced.length > 0 : priceNum > 0) ? fulErr : parts ? 'Price at least one part to continue' : 'Enter a price to continue'}>
      {draftSupported ? (
        <SellButton variant="outline" onClick={() => submit(true)} disabled={!canSubmit || submitting} loading={submitting && !confirming}>
          Save as Draft
        </SellButton>
      ) : null}
      <SellButton onClick={() => setConfirming(true)} disabled={!canSubmit || submitting}>
        {parts ? `Submit (${priced.length})` : 'Submit'}
      </SellButton>
    </SellFooter>
  );

  return (
    <>
      <SellShell {...shell} footer={footer}>
        <div className="flex justify-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E5F3F5] px-3.5 py-1.5 text-[11.5px] font-extrabold tracking-widest text-[#024A57]">
            <Tag className="h-3.5 w-3.5" aria-hidden="true" />
            SELL NOW FOR AMAZING PRICE
          </span>
        </div>

        {parts ? (
          <>
            <SellIntro title="Set part prices" caption="Enter a price for each part you want to list. Parts left at 0 are skipped." />
            <div className="space-y-2.5">
              {parts.map((p, idx) => {
                const listedAlready = Boolean(posted[idx]);
                return (
                  <div
                    key={`${p.groupKey}-${p.partName}-${idx}`}
                    className={cx(
                      'flex items-center gap-3 rounded-2xl border-[1.5px] bg-white p-3',
                      toPrice(partPrices[idx]) > 0 ? 'border-[#035C6C]' : 'border-[#ECECEC]',
                    )}
                  >
                    <SellThumb src={p.imageUrl} fit="cover" fallbackIcon={Wrench} className="h-[52px] w-[52px] rounded-xl bg-[#F3F3F3]" iconClassName="h-5 w-5" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-bold text-[#111111]">{p.partName}</p>
                      <p className="truncate text-[12.5px] text-[#666666]">{p.group}</p>
                      {listedAlready ? <p className="text-[11.5px] font-bold text-[#024A57]">Listed</p> : null}
                    </div>
                    <div className="w-32 shrink-0 sm:w-40">
                      {listedAlready ? (
                        <p className="text-right text-[15px] font-extrabold text-[#024A57]">₹{formatPrice(toPrice(partPrices[idx]))}</p>
                      ) : (
                        <PriceInput value={partPrices[idx] || ''} onChange={(v) => setPartPrices((s) => ({ ...s, [idx]: v }))} label={`Price for ${p.partName}`} />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center rounded-2xl bg-[#E5F3F5] p-3.5">
              <div className="flex-1">
                <p className="text-[11.5px] font-bold tracking-wider text-[#666666]">
                  TOTAL · {priced.length}/{parts.length} PRICED
                </p>
                <p className="text-[19px] font-extrabold text-[#024A57]">₹{formatPrice(total)}</p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#035C6C]">
                <IndianRupee className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
            </div>
          </>
        ) : (
          <section className="flex flex-col items-center rounded-[20px] border border-[#ECECEC] bg-white p-4 sm:p-6">
            <SellThumb src={device.imageUrl} className="mb-3 h-[150px] w-[150px] rounded-full bg-[#E5F3F5] p-5" iconClassName="h-11 w-11" />
            <p className="line-clamp-2 text-center text-[16px] font-extrabold text-[#111111]">{device.modelName || 'Device'}</p>
            {specs || device.color ? <p className="mt-0.5 text-center text-[13px] text-[#666666]">{[specs, device.color].filter(Boolean).join(' · ')}</p> : null}

            <div className="mt-5 w-full max-w-md">
              <label htmlFor="sell-price" className="block text-[13.5px] font-bold text-[#111111]">
                Your selling price
              </label>
              <p className="mb-2 mt-0.5 text-[12.5px] text-[#666666]">Buyers nearby will see this price.</p>
              <PriceInput id="sell-price" value={priceText} onChange={setPriceText} large />
              {priceNum > 0 ? <p className="mt-1.5 text-[12.5px] font-bold text-[#024A57]">Listing price: ₹{formatPrice(priceNum)}</p> : null}

              <label htmlFor="sell-imei" className="mt-4 block text-[13.5px] font-bold text-[#111111]">
                {isPhone ? 'IMEI number' : 'Serial number'} <span className="font-semibold text-[#666666]">(optional)</span>
              </label>
              <input
                id="sell-imei"
                value={imei}
                onChange={(e) => setImeiText(e.target.value)}
                inputMode={isPhone ? 'numeric' : 'text'}
                maxLength={isPhone ? 15 : 30}
                placeholder={isPhone ? '15-digit IMEI' : 'Serial number'}
                aria-invalid={Boolean(imeiErr)}
                aria-describedby="sell-imei-help"
                className={cx(
                  'mt-2 w-full rounded-2xl border-[1.5px] bg-white px-3.5 py-2.5 text-[15px] font-semibold text-[#111111] outline-none transition placeholder:font-normal placeholder:text-[#98A2B3] focus:border-[#035C6C] focus:ring-4 focus:ring-[#035C6C]/10',
                  imeiErr ? 'border-[#B91C1C]' : 'border-[#ECECEC]',
                )}
              />
              <p id="sell-imei-help" className={cx('mt-1.5 text-[12.5px]', imeiErr ? 'font-semibold text-[#B91C1C]' : 'text-[#666666]')}>
                {imeiErr || 'Helps buyers trust the device. A listing with an IMEI is a single unit.'}
              </p>
            </div>
          </section>
        )}
        <section className="rounded-[20px] border border-[#ECECEC] bg-white p-4 sm:p-6">
          {!parts ? (
            <div className="mb-4 max-w-[200px]">
              <label htmlFor="sell-qty" className="block text-[13.5px] font-bold text-[#111111]">Quantity</label>
              <input id="sell-qty" inputMode="numeric" value={imei ? '1' : qtyText} disabled={Boolean(imei)} onChange={(e) => setQtyText(e.target.value.replace(/\D/g, ''))} className="mt-2 w-full rounded-2xl border-[1.5px] border-[#ECECEC] bg-white px-3.5 py-2.5 text-[15px] font-semibold text-[#111111] outline-none focus:border-[#035C6C] disabled:bg-[#F8F8F8]" />
              {imei ? <p className="mt-1 text-[12px] text-[#666666]">A listing with an IMEI is one unit.</p> : null}
            </div>
          ) : null}
          {parts ? (
            <div className="mb-4">
              <p className="text-[13.5px] font-bold text-[#111111]">Part Quality <span className="text-[#B91C1C]">*</span></p>
              <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Part Quality">
                {PART_QUALITY.map(([v, l]) => (
                  <button key={v} type="button" role="radio" aria-checked={partQuality === v} onClick={() => setPartQuality(v)} className={cx('rounded-xl border-[1.5px] px-4 py-2 text-[13.5px] font-semibold', partQuality === v ? 'border-[#035C6C] bg-[#E5F3F5] text-[#035C6C]' : 'border-[#ECECEC]')}>{l}</button>
                ))}
              </div>
            </div>
          ) : null}
          <p className="text-[13.5px] font-bold text-[#111111]">Who can buy?</p>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Buyer type">
            {[['CUSTOMER', 'Customers'], ['SHOP', 'Shops']].map(([k, l]) => {
              const on = audiences.includes(k);
              return (
                <button key={k} type="button" aria-pressed={on} onClick={() => setAudiences((a) => (on ? a.filter((x) => x !== k) : [...a, k]))} className={cx('rounded-xl border-[1.5px] px-4 py-2 text-[13.5px] font-semibold', on ? 'border-[#035C6C] bg-[#E5F3F5] text-[#035C6C]' : 'border-[#ECECEC]')}>{l}</button>
              );
            })}
          </div>
          {audiences.length ? (
            <div className="mt-3 grid gap-2 sm:grid-cols-2" role="group" aria-label="How they buy">
              {audiences.flatMap((a) => FULFIL[a]).map((f) => {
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
              <label htmlFor="sell-radius" className="block text-[13px] font-bold text-[#111111]">Delivery radius (km)</label>
              <input id="sell-radius" inputMode="numeric" value={radius} onChange={(e) => setRadius(e.target.value.replace(/[^\d.]/g, ''))} className="mt-1.5 w-full rounded-2xl border-[1.5px] border-[#ECECEC] bg-white px-3.5 py-2 text-[15px] font-semibold outline-none focus:border-[#035C6C]" />
            </div>
          ) : null}
          {fulErr && audiences.length ? <p className="mt-2 text-[12.5px] font-semibold text-[#B91C1C]">{fulErr}</p> : null}
        </section>
      </SellShell>

      {confirming ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1E1E1E]/50 px-5 py-4" onMouseDown={() => !submitting && setConfirming(false)}>
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-sale-title"
            onMouseDown={(e) => e.stopPropagation()}
            className="max-h-full w-full max-w-[420px] overflow-y-auto overscroll-contain rounded-3xl bg-white p-5 outline-none"
          >
            <div className="flex flex-col items-center">
              <span className="flex h-[52px] w-[52px] items-center justify-center rounded-full bg-[#E5F3F5]">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#035C6C] text-white">
                  <Check className="h-5 w-5" strokeWidth={3} aria-hidden="true" />
                </span>
              </span>
              <h2 id="confirm-sale-title" className="mt-2 text-[18px] font-extrabold text-[#111111]">
                Confirm your sale
              </h2>
            </div>

            <div className="mt-4 flex items-center gap-3 rounded-2xl bg-[#F8F8F8] p-3">
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[16px] font-extrabold text-[#111111]">{parts ? `Spare Parts (${priced.length})` : device.modelName || 'Device'}</p>
                {parts ? (
                  <p className="mt-0.5 line-clamp-3 text-[12.5px] text-[#666666]">{priced.map((p) => p.part.partName).join(', ')}</p>
                ) : specs ? (
                  <p className="mt-0.5 text-[12.5px] text-[#666666]">{specs}</p>
                ) : null}
                <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#035C6C] px-2.5 py-1 text-[11px] font-extrabold text-white">
                  <Tag className="h-3 w-3" aria-hidden="true" />
                  BEST DEAL
                </span>
              </div>
              {modalImage ? <SellThumb src={modalImage} fit={parts ? 'cover' : 'contain'} className="h-[92px] w-[76px] rounded-lg" /> : null}
            </div>

            <p className="mt-3.5 text-[13.5px] leading-relaxed text-[#111111]">
              {parts
                ? `We'll list ${priced.length} spare part${priced.length === 1 ? '' : 's'} separately. Confirm to proceed.`
                : 'Should we proceed with selling this product? Please confirm.'}
            </p>
            <p className="mt-2 flex items-baseline gap-2">
              <span className="text-[13.5px] font-bold text-[#666666]">{parts ? 'Total' : 'Price'}</span>
              <span className="text-[19px] font-extrabold text-[#024A57]">₹{formatPrice(total)}</span>
            </p>

            <div className="mt-5 flex gap-2.5">
              <SellButton variant="outline" onClick={() => setConfirming(false)} disabled={submitting}>
                Cancel
              </SellButton>
              <SellButton onClick={() => submit(false)} loading={submitting}>
                Sell Now
              </SellButton>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
