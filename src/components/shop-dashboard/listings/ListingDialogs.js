'use client';

/**
 * Dialogs for My Listings: confirm, quick price, mark sold (partial quantity),
 * details and edit. Validation mirrors the Partner app (lib/listingRules.js);
 * the server re-validates everything.
 */

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ImagePlus, Loader2, X } from 'lucide-react';

import { cx } from '@/components/site/ui';
import StatusBadge from '@/components/shop-dashboard/StatusBadge';
import { LISTING_STATUS } from '@/lib/buySellStatus';
import {
  MAX_PHOTOS,
  imeiError,
  normalizeStatus,
  priceError,
  publishProblems,
  soldQtyError,
} from '@/lib/listingRules';
import { uploadSellPhoto } from '@/lib/sellListing';

const BTN = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-60';
export const BTN_PRIMARY = cx(BTN, 'bg-[#035C6C] text-white hover:bg-[#024A57]');
export const BTN_OUTLINE = cx(BTN, 'border border-[#ECECEC] bg-white text-[#111111] hover:bg-[#F3F3F3]');
export const BTN_DANGER = cx(BTN, 'bg-[#B91C1C] text-white hover:bg-[#991B1B]');
const INPUT = 'w-full rounded-xl border border-[#ECECEC] bg-white px-3 py-2.5 text-sm text-[#111111] outline-none focus:border-[#035C6C] focus:ring-4 focus:ring-[#035C6C]/10';
const LABEL = 'mb-1 block text-xs font-semibold text-[#475467]';

export const rupees = (n) => (n != null && n !== '' && Number.isFinite(Number(n)) ? `₹${Number(n).toLocaleString('en-IN')}` : '—');
export const shortDate = (iso) => {
  const t = Date.parse(iso || '');
  return t ? new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
};

/** Accessible modal frame: Escape / backdrop close (unless busy), focus on open. */
export function Modal({ title, onClose, busy = false, width = 'max-w-md', children, footer }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e) => e.key === 'Escape' && !busy && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [busy, onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onMouseDown={() => !busy && onClose()}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={cx('flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-white outline-none sm:rounded-3xl', width)}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#ECECEC] px-5 py-4">
          <h2 className="text-[16px] font-extrabold text-[#111111]">{title}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="rounded-full p-1.5 text-[#666666] hover:bg-[#F3F3F3] disabled:opacity-50">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-[#ECECEC] px-5 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

export function ConfirmDialog({ title, message, confirmLabel = 'Confirm', danger = false, busy, onConfirm, onClose }) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className={BTN_OUTLINE} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={danger ? BTN_DANGER : BTN_PRIMARY} onClick={onConfirm} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex gap-3">
        {danger ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" aria-hidden="true" /> : null}
        <p className="text-sm leading-relaxed text-[#111111]">{message}</p>
      </div>
    </Modal>
  );
}

function FieldError({ children }) {
  return children ? <p role="alert" className="mt-1 text-xs font-semibold text-[#B91C1C]">{children}</p> : null;
}

export function PriceDialog({ listing, busy, onSave, onClose }) {
  const [value, setValue] = useState(String(listing?.price ?? ''));
  const [touched, setTouched] = useState(false);
  const err = priceError(value);
  const same = Number(value) === Number(listing?.price);
  return (
    <Modal
      title="Update Price"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className={BTN_OUTLINE} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={BTN_PRIMARY} disabled={busy || Boolean(err) || same} onClick={() => onSave(Number(value))}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Save Price
          </button>
        </>
      }
    >
      <p className="mb-3 text-sm text-[#666666]">{listing?.title}</p>
      <label htmlFor="quick-price" className={LABEL}>New price (₹)</label>
      <input id="quick-price" inputMode="decimal" className={INPUT} value={value} onChange={(e) => setValue(e.target.value)} onBlur={() => setTouched(true)} autoFocus />
      <FieldError>{touched || value ? err : null}</FieldError>
    </Modal>
  );
}

export function SoldDialog({ listing, allowPartial, busy, onSave, onClose }) {
  const qty = Number(listing?.available ?? listing?.quantity) || 1; // units still for sale
  const [value, setValue] = useState(String(qty));
  const partial = allowPartial && qty > 1;
  const err = partial ? soldQtyError(value, qty) : null;
  const n = partial ? Number(value) : qty;
  return (
    <Modal
      title="Mark as Sold"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className={BTN_OUTLINE} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={BTN_PRIMARY} disabled={busy || Boolean(err)} onClick={() => onSave(n < qty ? n : undefined)}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Mark Sold
          </button>
        </>
      }
    >
      <p className="text-sm text-[#111111]">{listing?.title}</p>
      {partial ? (
        <div className="mt-3">
          <label htmlFor="sold-qty" className={LABEL}>Units sold (of {qty} in stock)</label>
          <input id="sold-qty" type="number" min={1} max={qty} className={INPUT} value={value} onChange={(e) => setValue(e.target.value)} />
          <FieldError>{err}</FieldError>
          <p className="mt-2 text-xs text-[#666666]">
            {!err && n < qty ? `${qty - n} will stay listed.` : 'The whole listing will be marked sold. This can’t be undone.'}
          </p>
        </div>
      ) : (
        <p className="mt-2 text-sm text-[#666666]">
          {qty > 1 && !allowPartial ? 'Partial sales need the latest server update, so all ' + qty + ' units will be marked sold. ' : ''}
          A sold listing can’t be edited or relisted.
        </p>
      )}
    </Modal>
  );
}

function Row({ label, value }) {
  if (value == null || value === '') return null;
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <span className="text-[#666666]">{label}</span>
      <span className="text-right font-semibold text-[#111111]">{value}</span>
    </div>
  );
}

const titleCase = (v) => (v ? String(v).charAt(0) + String(v).slice(1).toLowerCase().replace(/_/g, ' ') : '');

export function DetailsDialog({ listing, order, onClose }) {
  const l = listing;
  const a = l?._assessment || {};
  const answers = Array.isArray(a.screeningAnswers) ? a.screeningAnswers : [];
  const conditions = Array.isArray(a.conditions) ? a.conditions : [];
  return (
    <Modal title="Listing Details" onClose={onClose} width="max-w-2xl">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge map={LISTING_STATUS} status={normalizeStatus(l.status)} />
        {order ? <span className="rounded-full bg-[#E5F3F5] px-2.5 py-0.5 text-xs font-semibold text-[#035C6C]">Order #{order.orderNumber || String(order.id).slice(0, 8)}</span> : null}
      </div>
      <h3 className="mt-2 text-lg font-extrabold text-[#111111]">{l.title}</h3>
      {l.description ? <p className="mt-1 text-sm text-[#666666]">{l.description}</p> : null}
      {l.images?.length ? (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {l.images.map((src) => (
            // eslint-disable-next-line @next/next/no-img-element -- hosted listing photo
            <img key={src} src={src} alt="" className="h-24 w-24 shrink-0 rounded-xl border border-[#ECECEC] bg-[#F8F8F8] object-contain" />
          ))}
        </div>
      ) : null}
      <div className="mt-3 divide-y divide-[#ECECEC]">
        <Row label="Listing ID" value={<span className="break-all font-mono text-xs">{l.id}</span>} />
        <Row label="Type" value={titleCase(l.listingType)} />
        <Row label="Brand" value={l.brandName} />
        <Row label="Price" value={rupees(l.price)} />
        <Row label="Available" value={l.available ?? l.quantity} />
        <Row label="Listed quantity" value={l.quantity} />
        <Row label="Sold / held by orders" value={l.soldQuantity || null} />
        <Row label="Condition" value={titleCase(l.itemCondition) || l.conditionLabel} />
        <Row label="Variant" value={[l.storageLabel, l.ramLabel, l.color].filter(Boolean).join(' • ')} />
        <Row label="IMEI / Serial" value={l.imei} />
        <Row label="Fulfilment" value={(l.fulfilmentOptions || []).map((f) => (f === 'SHIPPING' ? 'Home delivery' : 'Shop pickup')).join(', ')} />
        <Row label="Negotiable" value={l.negotiable ? 'Yes' : null} />
        <Row label="Listed on" value={shortDate(l.createdAt)} />
        <Row label="Last updated" value={shortDate(l.updatedAt)} />
      </div>
      {answers.length || conditions.length ? (
        <div className="mt-4 rounded-2xl bg-[#F8F8F8] p-3">
          <p className="mb-1 text-xs font-bold uppercase tracking-wider text-[#98A2B3]">Quick Device Check</p>
          {answers.map((q, i) => <Row key={`q${i}`} label={q.question || q.questionId} value={String(q.answer ?? '')} />)}
          {conditions.map((c, i) => <Row key={`c${i}`} label={c.groupName || c.groupCode} value={c.optionLabel} />)}
        </div>
      ) : null}
    </Modal>
  );
}

/**
 * Edit a listing (PUT, changed fields only). DRAFT listings also get
 * "Publish" (PUT status ACTIVE) once the server's publish rules pass.
 */
export function EditDialog({ listing, busy, onSave, onClose }) {
  const l = listing;
  const isDraft = normalizeStatus(l.status) === 'DRAFT';
  const [f, setF] = useState({
    title: l.title || '',
    description: l.description || '',
    price: String(l.price ?? ''),
    quantity: String(l.quantity ?? 1),
    itemCondition: l.itemCondition || '',
    color: l.color || '',
    imei: l.imei || '',
  });
  const [images, setImages] = useState(l.images || []);
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState('');
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  const imei = f.imei.trim();
  const errors = {
    title: f.title.trim() ? null : 'Title is required.',
    price: priceError(f.price),
    quantity: !Number.isInteger(Number(f.quantity)) || Number(f.quantity) < 1 ? 'Quantity must be at least 1.' : imei && Number(f.quantity) > 1 ? 'A listing with an IMEI can only have quantity 1.' : Number(f.quantity) < Number(l.soldQuantity || 0) ? `Already ${l.soldQuantity} sold or held by orders — the total can’t be lower.` : null,
    imei: imeiError(imei, { mobile: /^\d+$/.test(imei) }),
  };
  const invalid = Object.values(errors).some(Boolean);

  function changes(extra = {}) {
    const out = {};
    if (f.title.trim() !== (l.title || '')) out.title = f.title.trim();
    if (f.description.trim() !== (l.description || '')) out.description = f.description.trim();
    if (Number(f.price) !== Number(l.price)) out.price = Number(f.price);
    if (Number(f.quantity) !== Number(l.quantity)) out.quantity = Number(f.quantity);
    if (f.itemCondition && f.itemCondition !== (l.itemCondition || '')) out.itemCondition = f.itemCondition;
    if (f.color.trim() !== (l.color || '')) out.color = f.color.trim();
    if (imei !== (l.imei || '')) out.imei = imei;
    if (images.join('|') !== (l.images || []).join('|')) {
      out.imageUrl = images[0] || null;
      out.extraImageUrls = images.slice(1);
    }
    return { ...out, ...extra };
  }

  const preview = { ...l, title: f.title, price: Number(f.price), quantity: Number(f.quantity), available: Math.max(0, Number(f.quantity) - Number(l.soldQuantity || 0)), images };
  const problems = isDraft ? publishProblems(preview) : [];

  async function addPhotos(e) {
    const files = Array.from(e.target.files || []).slice(0, MAX_PHOTOS - images.length);
    e.target.value = '';
    if (!files.length) return;
    setUploading(true);
    setUploadErr('');
    try {
      const folder = l.listingType === 'SPARE_PART' ? 'spare-parts' : 'sell';
      for (const file of files) {
        const url = await uploadSellPhoto(file, folder);
        setImages((cur) => [...cur, url].slice(0, MAX_PHOTOS));
      }
    } catch (err) {
      setUploadErr(err?.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  const disabled = busy || uploading || invalid;
  return (
    <Modal
      title={isDraft ? 'Edit Draft' : 'Edit Listing'}
      onClose={onClose}
      busy={busy || uploading}
      width="max-w-xl"
      footer={
        <>
          <button type="button" className={BTN_OUTLINE} onClick={onClose} disabled={busy || uploading}>Cancel</button>
          <button type="button" className={isDraft ? BTN_OUTLINE : BTN_PRIMARY} disabled={disabled} onClick={() => onSave(changes())}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {isDraft ? 'Save Draft' : 'Save Changes'}
          </button>
          {isDraft ? (
            <button type="button" className={BTN_PRIMARY} disabled={disabled || problems.length > 0} onClick={() => onSave(changes({ status: 'ACTIVE' }), { publish: true })}>
              Save &amp; Publish
            </button>
          ) : null}
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="ed-title" className={LABEL}>Title</label>
          <input id="ed-title" className={INPUT} value={f.title} onChange={set('title')} maxLength={200} />
          <FieldError>{errors.title}</FieldError>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="ed-desc" className={LABEL}>Description</label>
          <textarea id="ed-desc" rows={3} className={INPUT} value={f.description} onChange={set('description')} maxLength={2000} />
        </div>
        <div>
          <label htmlFor="ed-price" className={LABEL}>Price (₹)</label>
          <input id="ed-price" inputMode="decimal" className={INPUT} value={f.price} onChange={set('price')} />
          <FieldError>{errors.price}</FieldError>
        </div>
        <div>
          <label htmlFor="ed-qty" className={LABEL}>Total quantity{l.soldQuantity ? ` (${l.soldQuantity} sold/held)` : ''}</label>
          <input id="ed-qty" type="number" min={1} className={INPUT} value={f.quantity} onChange={set('quantity')} />
          <FieldError>{errors.quantity}</FieldError>
        </div>
        <div>
          <label htmlFor="ed-cond" className={LABEL}>Condition</label>
          <select id="ed-cond" className={INPUT} value={f.itemCondition} onChange={set('itemCondition')}>
            <option value="">{l.conditionLabel || 'Not set'}</option>
            <option value="NEW">New</option>
            <option value="USED">Used</option>
            <option value="REFURBISHED">Refurbished</option>
          </select>
        </div>
        <div>
          <label htmlFor="ed-color" className={LABEL}>Colour</label>
          <input id="ed-color" className={INPUT} value={f.color} onChange={set('color')} maxLength={60} />
        </div>
        {l.listingType === 'DEVICE' ? (
          <div className="sm:col-span-2">
            <label htmlFor="ed-imei" className={LABEL}>IMEI / Serial number (optional)</label>
            <input id="ed-imei" className={INPUT} value={f.imei} onChange={set('imei')} maxLength={50} placeholder="15-digit IMEI for phones" />
            <FieldError>{errors.imei}</FieldError>
          </div>
        ) : null}
        <div className="sm:col-span-2">
          <p className={LABEL}>Photos ({images.length}/{MAX_PHOTOS}){l.listingType === 'DEVICE' ? ' · at least 3 to publish' : ''}</p>
          <div className="flex flex-wrap gap-2">
            {images.map((src, i) => (
              <div key={src} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- hosted listing photo */}
                <img src={src} alt="" className="h-20 w-20 rounded-xl border border-[#ECECEC] bg-[#F8F8F8] object-contain" />
                {i === 0 ? <span className="absolute bottom-1 left-1 rounded bg-[#035C6C] px-1 text-[10px] font-bold text-white">Cover</span> : null}
                <button type="button" aria-label="Remove photo" onClick={() => setImages((cur) => cur.filter((u) => u !== src))} className="absolute -right-1.5 -top-1.5 rounded-full bg-white p-0.5 shadow ring-1 ring-[#ECECEC]">
                  <X className="h-3.5 w-3.5 text-[#B91C1C]" />
                </button>
              </div>
            ))}
            {images.length < MAX_PHOTOS ? (
              <label className={cx('flex h-20 w-20 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#035C6C]/40 text-[#035C6C]', uploading && 'pointer-events-none opacity-60')}>
                {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                <span className="mt-1 text-[11px] font-semibold">Add</span>
                <input type="file" accept="image/*" multiple className="sr-only" onChange={addPhotos} />
              </label>
            ) : null}
          </div>
          <FieldError>{uploadErr}</FieldError>
        </div>
      </div>
      {isDraft && problems.length ? (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">To publish: {problems.join('; ')}.</p>
      ) : null}
    </Modal>
  );
}
