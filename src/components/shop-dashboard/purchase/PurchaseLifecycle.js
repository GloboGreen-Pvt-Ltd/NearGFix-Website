'use client';

/**
 * P5 purchase lifecycle panels for /shop-home/buy/orders/view (Partner app
 * BuyInspectionReview, BuyFinalPrice, BuyCustomerDecision, BuyInspection,
 * BuyPayment, BuyHandover, BuyPurchaseDone). Every button is gated by the
 * server's allowedActions (lib/purchaseFlow.js purchaseActionsP5); validation
 * mirrors ShopPurchaseController and the server re-checks everything.
 * `step(name, body, successMessage)` posts /sell-orders/shop-purchases/{id}/{name}.
 */

import { useState } from 'react';
import Link from '@/components/PortalLink';
import { AlertTriangle, Banknote, CheckCircle2, QrCode, Smartphone, Circle, ClipboardCheck, Clock, CreditCard, ImagePlus, IndianRupee, Loader2, Lock, PackageCheck, Receipt, ShieldCheck, X } from 'lucide-react';

import { cx } from '@/components/site/ui';
import { BTN_DANGER, BTN_OUTLINE, BTN_PRIMARY, ConfirmDialog, Modal, rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import {
  ACCESSORIES,
  CONDITIONS,
  INSPECTION_CHECKS,
  PAYMENT_LABEL,
  REVISION_LABEL,
  compareRows,
  expectedImei,
  failedChecks,
  inspectionBody,
  inspectionErrors,
  inspectionReasons,
  isVisit,
  payoutErrors,
  pickupReviseErrors,
  purchaseActionsP5,
  purchaseTimeline,
  receiptEligible,
  receiveErrors,
  reinspectError,
  rejectRevisionError,
  shopReviseErrors,
} from '@/lib/purchaseFlow';
import { uploadSellPhoto } from '@/lib/sellListing';
import { fmtDateTime } from '@/lib/sellOrders';

const CARD = 'rounded-xl border border-pt-line bg-white p-4 sm:p-5';
const INPUT = 'w-full rounded-xl border border-pt-line bg-white px-3 py-2.5 text-sm outline-none focus:border-pt-primary focus:ring-4 focus:ring-pt-primary/10';
const LABEL = 'mb-1 block text-xs font-semibold text-pt-muted';
const Err = ({ children }) => (children ? <span role="alert" className="mt-1 block text-xs font-semibold text-pt-error">{children}</span> : null);
const H2_ICON = { 'Employee Inspection Review': ClipboardCheck, 'Shop Inspection': ClipboardCheck, 'Final Price': IndianRupee, 'Payment to Customer': CreditCard, 'Verify Shop Handover': ShieldCheck, 'Device Received': PackageCheck, 'Purchase Completed': Receipt, 'Complete Purchase': Receipt };
const H2 = ({ children }) => {
  const I = H2_ICON[children];
  return <h2 className="mb-2 flex items-center gap-2 text-pt-sub font-semibold text-pt-ink">{I ? <I className="h-[18px] w-[18px] text-pt-primary" aria-hidden="true" /> : null}{children}</h2>;
};

/* ------------------------------------------------------------ shared */

function ReasonDialog({ title, label, min, error, confirmLabel, danger, busy, onSubmit, onClose }) {
  const [v, setV] = useState('');
  const err = error(v);
  return (
    <Modal
      title={title}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className={BTN_OUTLINE} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={danger ? BTN_DANGER : BTN_PRIMARY} disabled={busy || Boolean(err)} onClick={() => onSubmit(v.trim())}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{confirmLabel}
          </button>
        </>
      }
    >
      <label className="block">
        <span className={LABEL}>{label} (at least {min} characters)</span>
        <textarea rows={3} maxLength={500} className={INPUT} value={v} onChange={(e) => setV(e.target.value)} autoFocus />
      </label>
      {v && err ? <Err>{err}</Err> : null}
    </Modal>
  );
}

function ReviseDialog({ title, quote, validate, busy, onSubmit, onClose }) {
  const [f, setF] = useState({ amount: '', reason: '' });
  const [touched, setTouched] = useState(false);
  const e = validate(f, quote);
  const n = Number(String(f.amount).replace(/[,\s₹]/g, ''));
  return (
    <Modal
      title={title}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className={BTN_OUTLINE} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={BTN_PRIMARY} disabled={busy || Object.keys(e).length > 0} onClick={() => onSubmit({ amount: n, reason: f.reason.trim() })}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Send to Customer
          </button>
        </>
      }
    >
      <p className="mb-3 text-pt-body text-pt-muted">Accepted quote: <b className="text-pt-ink">{rupees(quote)}</b>{Number.isFinite(n) && n > 0 && quote ? <span className={cx('ml-2 font-bold', n < quote ? 'text-pt-error' : 'text-pt-success')}>{n < quote ? '−' : '+'}{rupees(Math.abs(n - quote))}</span> : null}</p>
      <label className="block">
        <span className={LABEL}>Your price (₹)</span>
        <input className={INPUT} inputMode="decimal" maxLength={11} value={f.amount} onChange={(x) => setF((s) => ({ ...s, amount: x.target.value }))} onBlur={() => setTouched(true)} />
        {touched ? <Err>{e.amount}</Err> : null}
      </label>
      <label className="mt-3 block">
        <span className={LABEL}>Reason (shared with the customer)</span>
        <textarea rows={3} maxLength={1000} className={INPUT} value={f.reason} onChange={(x) => setF((s) => ({ ...s, reason: x.target.value }))} onBlur={() => setTouched(true)} />
        {touched ? <Err>{e.reason}</Err> : null}
      </label>
    </Modal>
  );
}

/* --------------------------------------------- doorstep inspection review */

export function InspectionReview({ p }) {
  const pin = p.pickupInspection;
  if (!pin || isVisit(p)) return null;
  const rows = compareRows(p);
  const fails = failedChecks(p);
  const mism = rows.filter((r) => r.mismatch).length + fails.length;
  const photos = Array.isArray(pin.photos) ? pin.photos : [];
  return (
    <section className={CARD}>
      <H2>Employee Inspection Review</H2>
      <p className={cx('mb-3 flex items-center gap-2 rounded-xl px-3 py-2 text-pt-label font-semibold', mism ? 'bg-red-50 text-pt-error' : 'bg-pt-success-bg text-pt-success')}>{mism ? <AlertTriangle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
        {mism ? `${mism} mismatch${mism > 1 ? 'es' : ''} / failed check${mism > 1 ? 's' : ''}` : 'Everything matches the listing'}
        {p.pickup?.personName ? ` · by ${p.pickup.personName}` : ''}{p.pickup?.inspectedAt ? `, ${fmtDateTime(p.pickup.inspectedAt)}` : ''}
      </p>
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-pt-body">
            <thead><tr className="text-left text-pt-muted"><th className="py-1.5 font-semibold">Item</th><th className="py-1.5 font-semibold">Customer</th><th className="py-1.5 font-semibold">Employee</th></tr></thead>
            <tbody className="divide-y divide-[#ECECEC]">
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="py-2 pr-2 text-pt-muted">{r.label}</td>
                  <td className="py-2 pr-2 font-semibold text-pt-ink">{String(r.customer)}</td>
                  <td className={cx('py-2 font-semibold', r.mismatch ? 'text-pt-error' : 'text-pt-ink')}>
                    {/condition/i.test(`${r.key} ${r.label}`) ? <span className="rounded-full bg-pt-success-bg px-2.5 py-0.5 text-pt-meta font-bold text-pt-success">{String(r.employee)}</span> : String(r.employee)}{r.mismatch ? <span className="ml-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-pt-meta font-bold text-pt-error">Mismatched</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {pin.condition ? <p className="mt-2 text-pt-body">Employee graded condition: <b>{pin.condition}</b></p> : null}
      {fails.length ? <ul className="mt-2 list-disc pl-5 text-pt-label text-pt-error">{fails.map((f, i) => <li key={i}>{f.label}{f.note && f.note !== f.label ? ` — ${f.note}` : ''}</li>)}</ul> : null}
      {pin.issues ? <p className="mt-2 text-pt-label text-pt-muted">Employee notes: {pin.issues}</p> : null}
      {photos.length ? (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {photos.map((u, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- inspection photo
            <a key={`${u}-${i}`} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" className="h-20 w-20 shrink-0 rounded-xl border border-pt-line object-cover" /></a>
          ))}
        </div>
      ) : null}
      {photos.length < 3 ? <p className="mt-2 text-pt-meta text-amber-700">Fewer than 3 photos on record.</p> : null}
    </section>
  );
}

/* ---------------------------------------------------------- price */

function PriceDecision({ p, a, busy, step, onMobile }) {
  const [dlg, setDlg] = useState(null);
  const rev = p.revision;
  const quote = Number(p.quotedPrice ?? p.amount);
  const door = a.confirmPickupQuote || a.revisePickupPrice || a.requestReinspection || a.approvePickupRevision || a.rejectPickupRevision;
  const shop = a.confirmPrice || a.revisePrice;
  const reasons = door ? inspectionReasons(p) : [];
  if (!door && !shop && !rev) return null;
  return (
    <section className={cx(CARD, 'space-y-3')}>
      <H2>Final Price</H2>
      <div className="grid grid-cols-3 gap-2 text-pt-label">
        <div className="rounded-xl bg-pt-page p-3"><span className="block text-pt-muted">Original quote</span><b className="text-pt-section">{rupees(quote)}</b></div>
        {rev?.amount != null ? <div className="rounded-xl bg-pt-page p-3"><span className="block text-pt-muted">{rev.status === 'SHOP_PENDING' ? 'Employee suggested' : 'Revised price'}</span><b className="text-pt-section">{rupees(rev.amount)}</b></div> : null}
        {p.amount != null ? <div className="rounded-xl bg-pt-success-bg p-3"><span className="block text-pt-muted">Current final price</span><b className="text-pt-section">{rupees(p.amount)}</b></div> : null}
      </div>
      {rev ? (
        <div className="rounded-xl border border-pt-line p-3 text-pt-body">
          <p className="flex items-center gap-1.5 font-bold text-pt-ink">{['APPROVED', 'SHOP_CONFIRMED'].includes(rev.status) ? <CheckCircle2 className="h-4 w-4 text-pt-success" /> : null}{REVISION_LABEL[rev.status] || rev.status}</p>
          {rev.reason ? <p className="text-pt-muted">Reason: {rev.reason}</p> : null}
          {rev.pickupNote ? <p className="text-pt-muted">Employee: {rev.pickupNote}</p> : null}
          {rev.customerNote ? <p className="text-pt-muted">Customer: {rev.customerNote}</p> : null}
          {rev.shopNote ? <p className="text-pt-muted">Your note: {rev.shopNote}</p> : null}
        </div>
      ) : null}
      {reasons.length ? <ul className="list-disc pl-5 text-pt-label text-pt-error">{reasons.map((r, i) => <li key={i}>{r}</li>)}</ul> : null}

      <div className="flex flex-wrap gap-2">
        {a.approvePickupRevision ? <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => setDlg('approveRev')}>Approve {rupees(rev?.amount)}</button> : null}
        {a.rejectPickupRevision ? <button type="button" className={BTN_DANGER} disabled={busy} onClick={() => setDlg('rejectRev')}>Send Back to Employee</button> : null}
        {a.confirmPickupQuote ? <button type="button" className={a.approvePickupRevision ? BTN_OUTLINE : BTN_PRIMARY} disabled={busy} onClick={() => setDlg('confirmQuote')}>Keep Quote {rupees(quote)}</button> : null}
        {a.revisePickupPrice ? <button type="button" className={BTN_OUTLINE} disabled={busy} onClick={() => setDlg('revisePickup')}>Revise Price</button> : null}
        {a.requestReinspection ? <button type="button" className={BTN_OUTLINE} disabled={busy} onClick={() => onMobile('reinspect')}>Request Re-inspection</button> : null}
        {a.confirmPrice ? <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => setDlg('confirmPrice')}>Confirm Price {rupees(p.amount ?? quote)}</button> : null}
        {a.revisePrice ? <button type="button" className={BTN_OUTLINE} disabled={busy} onClick={() => setDlg('reviseShop')}>Revise Price</button> : null}
      </div>
      {String(p.status).toUpperCase() === 'PRICE_REVISION_PENDING' ? <p className="text-pt-meta text-pt-muted">Waiting for the customer to accept, reject or negotiate the revised price.</p> : null}

      {dlg === 'approveRev' ? <ConfirmDialog title="Approve the employee’s price?" message={`${rupees(rev?.amount)} will be sent to the customer to accept.`} confirmLabel="Approve" busy={busy} onClose={() => setDlg(null)} onConfirm={() => step('pickup-revision/approve', {}, 'Price sent to the customer').then((ok) => ok && setDlg(null))} /> : null}
      {dlg === 'rejectRev' ? <ReasonDialog title="Send the price back?" label="Tell the pickup person why" min={3} error={rejectRevisionError} confirmLabel="Send Back" danger busy={busy} onClose={() => setDlg(null)} onSubmit={(reason) => step('pickup-revision/reject', { reason }, 'Sent back to the employee').then((ok) => ok && setDlg(null))} /> : null}
      {dlg === 'confirmQuote' ? <ConfirmDialog title="Keep the quoted price?" message={`The customer is paid ${rupees(quote)} at the door.`} confirmLabel="Keep Quote" busy={busy} onClose={() => setDlg(null)} onConfirm={() => step('pickup-price/confirm', {}, 'Quote confirmed').then((ok) => ok && setDlg(null))} /> : null}
      {dlg === 'revisePickup' ? <ReviseDialog title="Revise the final price" quote={quote} validate={pickupReviseErrors} busy={busy} onClose={() => setDlg(null)} onSubmit={(body) => step('pickup-price/revise', body, 'Final price sent to the customer').then((ok) => ok && setDlg(null))} /> : null}
      {dlg === 'reinspect' ? <ReasonDialog title="Request a re-inspection" label="Tell the pickup person what to re-check" min={3} error={reinspectError} confirmLabel="Request" busy={busy} onClose={() => setDlg(null)} onSubmit={(reason) => step('pickup-reinspect', { reason }, 'Re-inspection requested').then((ok) => ok && setDlg(null))} /> : null}
      {dlg === 'confirmPrice' ? <ConfirmDialog title="Confirm the final price?" message={`${rupees(p.amount ?? quote)} becomes the final price. Record the payment next.`} confirmLabel="Confirm Price" busy={busy} onClose={() => setDlg(null)} onConfirm={() => step('price/confirm', {}, 'Price confirmed').then((ok) => ok && setDlg(null))} /> : null}
      {dlg === 'reviseShop' ? <ReviseDialog title="Revise the price after inspection" quote={quote} validate={shopReviseErrors} busy={busy} onClose={() => setDlg(null)} onSubmit={(body) => step('price/revise', body, 'Revised price sent to the customer').then((ok) => ok && setDlg(null))} /> : null}
    </section>
  );
}

/* ------------------------------------------------------------ receive */

// Physical steps run in the mobile apps (camera, IMEI, TPIN): the website explains and hands off.
function ReceivePanel({ p, a, onMobile }) {
  if (!a.receive) return null;
  const visit = isVisit(p);
  return (
    <section className={cx(CARD, 'relative overflow-hidden')}>
      <span className="pointer-events-none absolute right-4 top-1/2 hidden h-20 w-20 -translate-y-1/2 items-center justify-center rounded-full bg-pt-tint sm:flex" aria-hidden="true"><Smartphone className="h-10 w-10 text-pt-primary" /><CheckCircle2 className="absolute bottom-3 right-3 h-6 w-6 rounded-full bg-white text-pt-success" /></span>
      <H2>{visit ? 'Device Received' : 'Verify Shop Handover'}</H2>
      <p className="mb-3 text-pt-body text-pt-muted sm:pr-24">{visit ? 'When the customer brings the device to your shop, mark it received in the Partner App.' : 'The pickup person hands the device over at your shop; verify it with the TPIN check in the Partner App.'}</p>
      <button type="button" className={BTN_PRIMARY} onClick={() => onMobile(visit ? 'receive' : 'handover')}><QrCode className="h-4 w-4" />{visit ? 'Mark Device Received' : 'Verify Shop Handover'} · in app</button>
    </section>
  );
}

/* --------------------------------------------------------- shop inspection */

function InspectionDialog({ p, busy, onSubmit, onClose }) {
  const prev = p.inspection || {};
  const [f, setF] = useState({
    imei: prev.imei || '',
    serial: prev.serial || '',
    modelVerified: typeof prev.modelVerified === 'boolean' ? prev.modelVerified : null,
    condition: prev.condition || '',
    checks: prev.checks || {},
    batteryHealth: prev.batteryHealth ?? '',
    accessories: prev.accessories || [],
    photos: prev.photos || [],
    notes: prev.notes || '',
  });
  const [uploading, setUploading] = useState(false);
  const [upErr, setUpErr] = useState('');
  const [touched, setTouched] = useState(false);
  const e = inspectionErrors(f);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  async function add(files) {
    setUploading(true);
    setUpErr('');
    try {
      for (const file of Array.from(files || []).slice(0, 8 - f.photos.length)) {
        const url = await uploadSellPhoto(file, 'sell');
        setF((s) => ({ ...s, photos: [...s.photos, url].slice(0, 8) }));
      }
    } catch (err) {
      setUpErr(err?.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }
  const Toggle = ({ value, onChange, yes = 'Yes', no = 'No' }) => (
    <div className="flex gap-1.5">
      {[[true, yes], [false, no]].map(([v, l]) => (
        <button key={l} type="button" aria-pressed={value === v} onClick={() => onChange(value === v ? undefined : v)} className={cx('rounded-lg border px-2.5 py-1 text-pt-meta font-semibold', value === v ? (v ? 'border-pt-primary bg-pt-tint text-pt-primary' : 'border-red-300 bg-red-50 text-pt-error') : 'border-pt-line')}>{l}</button>
      ))}
    </div>
  );
  return (
    <Modal
      title="Device Inspection"
      onClose={onClose}
      busy={busy || uploading}
      width="max-w-2xl"
      footer={
        <>
          <button type="button" className={BTN_OUTLINE} onClick={onClose} disabled={busy || uploading}>Cancel</button>
          <button type="button" className={BTN_PRIMARY} disabled={busy || uploading} onClick={() => { setTouched(true); if (!Object.keys(e).length) onSubmit(inspectionBody(f)); }}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Save Inspection
          </button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className={LABEL}>IMEI (15 digits)</span><input className={INPUT} inputMode="numeric" maxLength={17} value={f.imei} onChange={(x) => set('imei', x.target.value)} /></label>
        <label><span className={LABEL}>Serial (if no IMEI)</span><input className={INPUT} maxLength={40} value={f.serial} onChange={(x) => set('serial', x.target.value)} disabled={Boolean(f.imei.trim())} /></label>
        {touched ? <div className="sm:col-span-2"><Err>{e.imei}</Err></div> : null}
        <div className="sm:col-span-2 flex items-center justify-between gap-2 rounded-xl bg-pt-page px-3 py-2">
          <span className="text-pt-body">Model matches “{p.productName || p.modelName}”?</span>
          <Toggle value={f.modelVerified} onChange={(v) => set('modelVerified', v ?? null)} />
        </div>
        {touched ? <div className="sm:col-span-2"><Err>{e.modelVerified}</Err></div> : null}
        <div className="sm:col-span-2">
          <span className={LABEL}>Physical condition</span>
          <div className="flex flex-wrap gap-1.5">
            {CONDITIONS.map((c) => <button key={c} type="button" aria-pressed={f.condition === c} onClick={() => set('condition', f.condition === c ? '' : c)} className={cx('rounded-xl border-[1.5px] px-3 py-1.5 text-pt-label font-semibold', f.condition === c ? 'border-pt-primary bg-pt-tint text-pt-primary' : 'border-pt-line')}>{c}</button>)}
          </div>
          {touched ? <Err>{e.condition}</Err> : null}
        </div>
        <div className="sm:col-span-2 space-y-1.5">
          <span className={LABEL}>Checks (Display is required)</span>
          {INSPECTION_CHECKS.map((c) => (
            <div key={c.key} className="flex items-center justify-between gap-2 rounded-xl border border-pt-line px-3 py-1.5">
              <span className="text-pt-body">{c.label}{c.required ? ' *' : ''}</span>
              <Toggle value={f.checks[c.key]} yes="Working" no="Faulty" onChange={(v) => set('checks', { ...f.checks, [c.key]: v })} />
            </div>
          ))}
          {touched ? <Err>{e.display}</Err> : null}
        </div>
        <label><span className={LABEL}>Battery health % (optional)</span><input className={INPUT} inputMode="numeric" maxLength={3} value={f.batteryHealth} onChange={(x) => set('batteryHealth', x.target.value.replace(/\D/g, ''))} />{touched ? <Err>{e.batteryHealth}</Err> : null}</label>
        <div>
          <span className={LABEL}>Accessories received</span>
          <div className="flex flex-wrap gap-1.5">
            {ACCESSORIES.map((x) => { const on = f.accessories.includes(x); return <button key={x} type="button" aria-pressed={on} onClick={() => set('accessories', on ? f.accessories.filter((y) => y !== x) : [...f.accessories, x])} className={cx('rounded-lg border px-2 py-1 text-pt-meta font-semibold', on ? 'border-pt-primary bg-pt-tint text-pt-primary' : 'border-pt-line')}>{x}</button>; })}
          </div>
        </div>
        <label className="sm:col-span-2"><span className={LABEL}>Damage / issues / notes</span><textarea rows={3} maxLength={1000} className={INPUT} value={f.notes} onChange={(x) => set('notes', x.target.value)} />{touched ? <Err>{e.notes}</Err> : null}</label>
        <div className="sm:col-span-2">
          <span className={LABEL}>Photos ({f.photos.length}/8, at least 2)</span>
          <div className="flex flex-wrap gap-2">
            {f.photos.map((u, i) => (
              <span key={`${u}-${i}`} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- uploaded photo */}
                <img src={u} alt="" className="h-16 w-16 rounded-xl border border-pt-line object-cover" />
                <button type="button" aria-label="Remove photo" onClick={() => set('photos', f.photos.filter((y) => y !== u))} className="absolute -right-1.5 -top-1.5 rounded-full bg-white p-0.5 shadow ring-1 ring-[#ECECEC]"><X className="h-3 w-3 text-pt-error" /></button>
              </span>
            ))}
            {f.photos.length < 8 ? (
              <label className={cx('flex h-16 w-16 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-pt-primary/40 text-pt-primary', uploading && 'pointer-events-none opacity-60')}>
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}<span className="text-[10px] font-semibold">Add</span>
                <input type="file" accept="image/*" multiple className="sr-only" onChange={(x) => { add(x.target.files); x.target.value = ''; }} />
              </label>
            ) : null}
          </div>
          <Err>{upErr}</Err>
          {touched ? <Err>{e.photos}</Err> : null}
        </div>
      </div>
    </Modal>
  );
}

function ShopInspection({ p, a, busy, step, onMobile }) {
  const [open, setOpen] = useState(false);
  if (!a.inspect && !p.inspection) return null;
  const ins = p.inspection;
  return (
    <section className={CARD}>
      <H2>Shop Inspection</H2>
      {ins ? (
        <div className="mb-3 grid grid-cols-2 gap-2 text-pt-body">
          <span className="text-pt-muted">IMEI / Serial</span><b>{ins.imei || ins.serial || '—'}</b>
          <span className="text-pt-muted">Model matches</span><b>{ins.modelVerified ? 'Yes' : 'No'}</b>
          <span className="text-pt-muted">Condition</span><b>{ins.condition}</b>
          {ins.batteryHealth ? <><span className="text-pt-muted">Battery</span><b>{ins.batteryHealth}%</b></> : null}
          <span className="text-pt-muted">Checks</span><b>{Object.entries(ins.checks || {}).map(([k, v]) => `${(INSPECTION_CHECKS.find((c) => c.key === k) || {}).label || k}: ${v ? 'OK' : 'Faulty'}`).join(', ') || '—'}</b>
          {ins.accessories?.length ? <><span className="text-pt-muted">Accessories</span><b>{ins.accessories.join(', ')}</b></> : null}
          {ins.notes ? <><span className="text-pt-muted">Notes</span><b>{ins.notes}</b></> : null}
        </div>
      ) : <p className="mb-3 text-pt-body text-pt-muted">Inspect the device: IMEI, model, condition, checks and 2–8 photos.</p>}
      {a.inspect ? <button type="button" className={ins ? BTN_OUTLINE : BTN_PRIMARY} disabled={busy} onClick={() => onMobile('inspect')}>{ins ? 'Edit Inspection' : 'Start Inspection'}</button> : null}
      {open ? <InspectionDialog p={p} busy={busy} onClose={() => setOpen(false)} onSubmit={(body) => step('inspection', body, 'Inspection saved').then((ok) => ok && setOpen(false))} /> : null}
    </section>
  );
}

/* ------------------------------------------------------------ payment */

function PaymentPanel({ p, a, busy, step }) {
  const [f, setF] = useState({ method: 'UPI', account: '', reference: '' });
  const [confirm, setConfirm] = useState(false);
  const pay = p.payment || {};
  const st = String(p.status).toUpperCase();
  const e = payoutErrors(f);
  const door = !isVisit(p) && ['OUT_FOR_PICKUP', 'PICKED_UP'].includes(st);
  if (!a.recordPayout && !pay.recordedAt && !door) return null;
  // Before the price is settled the page shows the locked 'Payment Details' card instead.
  if (!a.recordPayout && !pay.recordedAt && door && !['SHOP_CONFIRMED', 'APPROVED'].includes(String(p.revision?.status).toUpperCase())) return null;
  return (
    <section className={cx(CARD, 'relative space-y-3 overflow-hidden')}>
      {pay.recordedAt ? <span className="pointer-events-none absolute right-5 top-1/2 hidden h-20 w-20 -translate-y-1/2 items-center justify-center rounded-full bg-pt-success-bg sm:flex" aria-hidden="true"><Banknote className="h-10 w-10 text-pt-success" /></span> : null}
      <H2>Payment to Customer</H2>
      {pay.disputeNote ? <p className="flex gap-2 rounded-xl bg-red-50 p-3 text-pt-label text-pt-error"><AlertTriangle className="h-4 w-4 shrink-0" />Customer reported a problem: {pay.disputeNote}. Check and record the payment again.</p> : null}
      {pay.recordedAt ? (
        <div className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-2 text-pt-body">
          <span className="text-pt-muted">Status</span><span><span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-pt-meta font-bold', pay.status === 'PAID' ? 'bg-pt-success-bg text-pt-success' : 'bg-pt-warning-bg text-pt-warning')}>{pay.status === 'PAID' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}{PAYMENT_LABEL[pay.status] || pay.status}</span></span>
          <span className="text-pt-muted">Amount</span><b>{rupees(pay.amount)}</b>
          <span className="text-pt-muted">Paid by</span><b>{pay.method}{pay.account ? ` · ${pay.account}` : ''}</b>
          {pay.reference ? <><span className="text-pt-muted">Reference</span><b>{pay.reference}</b></> : null}
          <span className="text-pt-muted">Recorded</span><b>{fmtDateTime(pay.recordedAt)}</b>
          {pay.paidAt ? <><span className="text-pt-muted">Customer confirmed</span><b>{fmtDateTime(pay.paidAt)}</b></> : null}
          {pay.proofUrl ? <><span className="text-pt-muted">Proof</span><a href={pay.proofUrl} target="_blank" rel="noreferrer" className="font-bold text-pt-primary">View proof</a></> : null}
        </div>
      ) : door ? (
        <p className="flex gap-2 text-pt-body text-pt-muted"><Lock className="h-4 w-4 shrink-0" />{['SHOP_CONFIRMED', 'APPROVED'].includes(String(p.revision?.status).toUpperCase()) ? `${p.pickup?.personName || 'The pickup person'} pays ${rupees(p.amount)} at the door (UPI or cash) and uploads the proof.` : 'Payment unlocks after you approve the final price and the customer accepts it.'}</p>
      ) : null}
      {st === 'PAYMENT_PENDING' ? <p className="text-pt-meta text-pt-muted">Waiting for {p.customer?.name || 'the customer'} to confirm they received {rupees(pay.amount)}.</p> : null}

      {a.recordPayout ? (
        <div className="space-y-3 rounded-xl bg-pt-page p-3.5">
          <p className="text-pt-body font-bold">Record payment of {rupees(p.amount)}</p>
          <div role="radiogroup" aria-label="Payment method" className="flex flex-wrap gap-2">
            {[['UPI', 'UPI (GPay / PhonePe / Paytm)'], ['BANK', 'Bank Transfer'], ['CASH', 'Cash']].map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={f.method === k} onClick={() => setF((s) => ({ ...s, method: k }))} className={cx('rounded-xl border-[1.5px] px-3 py-2 text-pt-label font-semibold', f.method === k ? 'border-pt-primary bg-pt-tint text-pt-primary' : 'border-pt-line bg-white')}>{l}</button>
            ))}
          </div>
          {f.method !== 'CASH' ? (
            <label className="block"><span className={LABEL}>{f.method === 'UPI' ? 'Customer UPI ID (optional)' : 'Account no. / IFSC (optional)'}</span><input className={INPUT} placeholder={f.method === 'UPI' ? 'name@bank' : '123456789012/HDFC0001234'} value={f.account} onChange={(x) => setF((s) => ({ ...s, account: x.target.value }))} />{f.account ? <Err>{e.account}</Err> : null}</label>
          ) : null}
          <label className="block"><span className={LABEL}>Transaction reference {f.method === 'CASH' ? '(optional)' : '(UTR)'}</span><input className={INPUT} maxLength={30} value={f.reference} onChange={(x) => setF((s) => ({ ...s, reference: x.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase() }))} />{f.reference || f.method !== 'CASH' ? <Err>{f.reference ? e.reference : null}</Err> : null}</label>
          <button type="button" className={BTN_PRIMARY} disabled={busy || Object.keys(e).length > 0} onClick={() => setConfirm(true)}>Record Payment</button>
        </div>
      ) : null}
      {confirm ? (
        <ConfirmDialog
          title={`Record ${rupees(p.amount)} paid?`}
          message={`The customer is asked to confirm they received the money (${f.method}${f.reference ? ` · ${f.reference}` : ''}).`}
          confirmLabel="Record"
          busy={busy}
          onClose={() => setConfirm(false)}
          onConfirm={() => step('payout', { method: f.method, account: f.method === 'CASH' ? null : f.account.replace(/\s+/g, '') || null, reference: f.reference || null }, 'Payment recorded · waiting for customer confirmation').then((ok) => ok && setConfirm(false))}
        />
      ) : null}
    </section>
  );
}

/* ------------------------------------------------------- completion */

function CompletePanel({ p, a, busy, step }) {
  const [open, setOpen] = useState(false);
  const done = String(p.status).toUpperCase() === 'COMPLETED';
  if (!a.complete && !done) return null;
  return (
    <section className={cx(CARD, 'space-y-3')}>
      <H2>{done ? 'Purchase Completed' : 'Complete Purchase'}</H2>
      {done ? (
        <div className="grid grid-cols-2 gap-2 text-pt-body">
          <span className="text-pt-muted">Final price</span><b>{rupees(p.amount)}</b>
          <span className="text-pt-muted">Completed</span><b>{fmtDateTime(p.completedAt)}</b>
          <span className="text-pt-muted">Inventory</span><b>{p.inventory?.sku ? `${p.inventory.sku} (1 unit)` : 'Not created (inventory unavailable on the server)'}</b>
        </div>
      ) : <p className="text-pt-body text-pt-muted">The customer confirmed the payment. Complete the purchase to add the device to your inventory and close the order.</p>}
      <div className="flex flex-wrap gap-2">
        {a.complete ? <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => setOpen(true)}>Complete Purchase</button> : null}
        {receiptEligible(p) ? <Link href={`/shop-home/buy/orders/receipt?id=${encodeURIComponent(p.id)}`} className={BTN_OUTLINE}><Receipt className="h-4 w-4" />Purchase Receipt</Link> : null}
        {done ? <Link href="/shop-home/buy/inventory" className={BTN_OUTLINE}>View Inventory</Link> : null}
      </div>
      {open ? <ConfirmDialog title="Complete this purchase?" message="The device is added to your inventory and the order is closed." confirmLabel="Complete" busy={busy} onClose={() => setOpen(false)} onConfirm={() => step('complete', {}, 'Purchase completed').then((ok) => ok && setOpen(false))} /> : null}
    </section>
  );
}

/* ----------------------------------------------------------- timeline */

export function PurchaseTimeline({ p }) {
  const steps = purchaseTimeline(p);
  return (
    <section className={CARD}>
      <H2>Purchase Timeline</H2>
      <ol>
        {steps.map((s, i) => (
          <li key={s.label} className="relative flex gap-3 pb-4">
            {i < steps.length - 1 ? <span className={cx('absolute left-[11px] top-6 h-full w-0.5', s.done ? 'bg-pt-primary' : 'bg-[#ECECEC]')} aria-hidden="true" /> : null}
            {s.done ? <CheckCircle2 className="relative h-6 w-6 shrink-0 text-pt-primary" /> : <Circle className="relative h-6 w-6 shrink-0 text-[#D0D5DD]" />}
            <span>
              <span className={cx('block text-pt-body font-bold', s.done ? 'text-pt-ink' : 'text-[#98A2B3]')}>{s.label}</span>
              {s.at ? <span className="text-pt-meta text-pt-muted">{fmtDateTime(s.at)}</span> : s.detail ? <span className="text-pt-meta text-pt-muted">{s.detail}</span> : null}
            </span>
          </li>
        ))}
      </ol>
      {p.revision?.status === 'REINSPECT' && p.revision.shopNote ? <p className="rounded-xl bg-amber-50 p-3 text-pt-label text-amber-800">Re-check requested: {p.revision.shopNote}</p> : null}
      {p.pickup?.issue ? <p className="mt-2 rounded-xl bg-amber-50 p-3 text-pt-label text-amber-800">Reported issue: {p.pickup.issue}</p> : null}
    </section>
  );
}

/** All P5 panels in workflow order. */
export default function PurchaseLifecycle({ p, busy, step, onMobile = () => {} }) {
  const a = purchaseActionsP5(p);
  return (
    <>
      <ReceivePanel p={p} a={a} onMobile={onMobile} />
      <ShopInspection p={p} a={a} busy={busy} step={step} onMobile={onMobile} />
      <PriceDecision p={p} a={a} busy={busy} step={step} onMobile={onMobile} />
      <PaymentPanel p={p} a={a} busy={busy} step={step} />
      <CompletePanel p={p} a={a} busy={busy} step={step} />
    </>
  );
}
