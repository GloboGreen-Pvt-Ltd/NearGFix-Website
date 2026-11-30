'use client';

/**
 * /shop-home/sell/orders/view/?id= — Buyer order detail (Partner app SellBuyOrderDetailScreen).
 * GET /shop/buy-orders/{id}; actions POST /shop/buy-orders/{id}/{confirm|reject|assign|handover|return-received},
 * offered only when lib/sellOrders.js orderActions() says the server would accept them.
 * Home delivery ends at DELIVERED (employee); visit-shop at COMPLETED (shop handover).
 */

import { useCallback, useEffect, useState } from 'react';
import Link from '@/components/PortalLink';
import { useRouter, useSearchParams } from '@/lib/portalNavigation';
import { ArrowLeft, CheckCircle2, Circle, Copy, Eye, EyeOff, Loader2, Package, Phone, Receipt, Store, Truck, UserCheck, XCircle } from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import StatusBadge from '@/components/shop-dashboard/StatusBadge';
import { BTN_DANGER, BTN_OUTLINE, BTN_PRIMARY, ConfirmDialog, Modal, rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { asList, buySellErrorMessage, listShopStaff, sellApi } from '@/lib/buySellApi';
import { SELL_ORDER_STATUS } from '@/lib/buySellStatus';
import { assignableStaff, fmtDateTime, fulfilmentLabel, handoverErrors, isHome, isVisit, orderActions, orderTimeline, pinVisible, receiptEligible } from '@/lib/sellOrders';
import { notifyError, notifySuccess } from '@/lib/toast';

const CARD = 'rounded-3xl border border-[#ECECEC] bg-white p-4 sm:p-5';
const INPUT = 'w-full rounded-xl border border-[#ECECEC] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#035C6C] focus:ring-4 focus:ring-[#035C6C]/10';

function Row({ label, children }) {
  if (children == null || children === '') return null;
  return (
    <div className="flex justify-between gap-4 py-2 text-[14px]">
      <span className="text-[#666666]">{label}</span>
      <span className="text-right font-semibold text-[#111111]">{children}</span>
    </div>
  );
}

function AssignDialog({ order, busy, onAssign, onClose }) {
  const [staff, setStaff] = useState(null);
  const [err, setErr] = useState('');
  const [pick, setPick] = useState(order.assignedStaffUserId || '');
  useEffect(() => {
    Promise.all([listShopStaff(), sellApi.listOrders().catch(() => [])])
      .then(([techs, orders]) => setStaff(assignableStaff(asList(techs), asList(orders))))
      .catch((e) => setErr(buySellErrorMessage(e, 'Could not load employees.')));
  }, []);
  const same = pick && pick === order.assignedStaffUserId && String(order.status).toUpperCase() === 'ASSIGNED';
  return (
    <Modal
      title={order.assignedStaffUserId ? 'Reassign Delivery Employee' : 'Assign Delivery Employee'}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className={BTN_OUTLINE} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={BTN_PRIMARY} disabled={busy || !pick || same} onClick={() => onAssign(pick)}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Assign
          </button>
        </>
      }
    >
      <p className="mb-3 text-[13px] text-[#666666]">Only active employees who are checked in are listed. A new pickup PIN is created on every (re)assignment.</p>
      {err ? <ErrorBanner message={err} /> : staff === null ? (
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#035C6C]" />
      ) : !staff.length ? (
        <p className="rounded-xl bg-[#F8F8F8] px-3 py-6 text-center text-sm text-[#666666]">No employees are checked in right now.</p>
      ) : (
        <ul className="space-y-2" role="radiogroup" aria-label="Employee">
          {staff.map((s) => (
            <li key={s.userId}>
              <button type="button" role="radio" aria-checked={pick === s.userId} onClick={() => setPick(s.userId)} className={cx('flex w-full items-center gap-3 rounded-2xl border-[1.5px] p-3 text-left', pick === s.userId ? 'border-[#035C6C] bg-[#E5F3F5]' : 'border-[#ECECEC]')}>
                <UserCheck className="h-5 w-5 text-[#035C6C]" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-[#111111]">{s.name}</span>
                  <span className="text-[12.5px] text-[#666666]">{s.userId === order.assignedStaffUserId ? 'Currently assigned' : s.role || 'Shop employee'}</span>
                </span>
                <span className={cx('rounded-full px-2 py-0.5 text-[11.5px] font-semibold', s.active ? 'bg-amber-50 text-amber-800' : 'bg-[#E3F6EA] text-[#15803D]')}>
                  {s.active ? `Busy · ${s.active} active` : 'Available'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

export default function OrderDetailPage() {
  const params = useSearchParams();
  const id = params?.get('id');
  const router = useRouter();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [reason, setReason] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [hand, setHand] = useState({ amount: '', otp: '', note: '' });
  const [handTouched, setHandTouched] = useState(false);

  const load = useCallback(async () => {
    if (!id) return setError('No order selected.');
    setError('');
    try {
      setOrder(await sellApi.getOrder(id));
    } catch (err) {
      setError(buySellErrorMessage(err, 'Could not load this order.'));
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  const wantAssign = params?.get('assign') === '1';
  useEffect(() => {
    if (wantAssign && order && orderActions(order).assign) setDialog((d) => d ?? 'assign');
  }, [wantAssign, order]);

  async function act(action, body, success) {
    if (busy) return false; // duplicate-click guard; the server is idempotent too
    setBusy(true);
    try {
      const res = await sellApi.orderAction(id, action, body);
      notifySuccess(success);
      setDialog(null);
      if (res && res.id) setOrder((cur) => ({ ...cur, ...res }));
      await load();
      return true;
    } catch (err) {
      notifyError(buySellErrorMessage(err, 'Action failed.'));
      if (err?.status === 409) load();
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (error && !order) return <ErrorBanner message={error} onRetry={id ? load : undefined} />;
  if (!order) return <div className="h-64 animate-pulse rounded-3xl bg-[#F8F8F8]" />;

  const a = orderActions(order);
  const tl = orderTimeline(order);
  const herr = handoverErrors(hand, order.totalAmount);
  const home = isHome(order);
  const status = String(order.status).toUpperCase();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/shop-home/sell/orders" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#035C6C]"><ArrowLeft className="h-4 w-4" />Buyer Orders</Link>
        {receiptEligible(order) ? (
          <Link href={`/shop-home/sell/orders/receipt?id=${encodeURIComponent(order.id)}`} className={BTN_OUTLINE}><Receipt className="h-4 w-4" />Receipt</Link>
        ) : null}
      </div>
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <section className={cx(CARD, 'flex flex-col gap-4 sm:flex-row sm:items-center')}>
        <span className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#ECECEC] bg-[#F8F8F8]">
          {order.productImage ? (
            // eslint-disable-next-line @next/next/no-img-element -- hosted listing photo
            <img src={order.productImage} alt="" className="h-full w-full object-contain p-1" />
          ) : <Package className="h-8 w-8 text-[#035C6C]/50" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-extrabold text-[#035C6C]">#{String(order.orderNumber || String(order.id).slice(0, 8)).replace(/^#+/, '')}</p>
          <h1 className="text-[20px] font-extrabold text-[#111111]">{order.productTitle || 'Product'}</h1>
          <p className="text-[13.5px] text-[#475467]">Fixed price · {fmtDateTime(order.createdAt)}</p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-[24px] font-extrabold text-[#111111]">{rupees(order.totalAmount)}</p>
          <StatusBadge map={SELL_ORDER_STATUS} status={order.status} />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-4">
          <section className={CARD}>
            <h2 className="mb-1 text-[16px] font-extrabold text-[#111111]">Order &amp; Payment</h2>
            <div className="divide-y divide-[#ECECEC]">
              <Row label="Customer">{order.customerName || '—'}</Row>
              <Row label="Phone">{order.customerPhone ? <a href={`tel:${order.customerPhone}`} className="inline-flex items-center gap-1 text-[#035C6C]"><Phone className="h-3.5 w-3.5" />{order.customerPhone}</a> : null}</Row>
              <Row label="Quantity">{order.quantity}</Row>
              <Row label="Unit price">{rupees(order.unitPrice)}</Row>
              <Row label="Total">{rupees(order.totalAmount)}</Row>
              <Row label="Fulfilment"><span className="inline-flex items-center gap-1">{home ? <Truck className="h-4 w-4" /> : <Store className="h-4 w-4" />}{fulfilmentLabel(order)}</span></Row>
              {home ? <Row label="Delivery address">{order.deliveryAddress || '—'}</Row> : null}
              <Row label="Payment">{`${order.paymentMethod === 'COD' ? 'Cash on delivery' : order.paymentMethod === 'PAY_AT_SHOP' ? 'Pay at shop' : order.paymentMethod || '—'} · ${String(order.paymentStatus).toUpperCase() === 'PAID' ? 'Paid' : 'Pending'}`}</Row>
              <Row label="Verified IMEI">{order.verifiedImei}</Row>
            </div>
          </section>

          {pinVisible(order) ? (
            <section className={CARD}>
              <h2 className="text-[16px] font-extrabold text-[#111111]">Shop Pickup PIN</h2>
              <div className="mt-2 flex items-center gap-3">
                <span className="font-mono text-[28px] font-extrabold tracking-[0.4em] text-[#035C6C]">{showPin ? order.pickupPin : '••••'}</span>
                <button type="button" onClick={() => setShowPin((v) => !v)} aria-label={showPin ? 'Hide PIN' : 'Show PIN'} className="rounded-full p-2 hover:bg-[#F3F3F3]">{showPin ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</button>
                <button type="button" onClick={() => navigator.clipboard?.writeText(String(order.pickupPin)).then(() => notifySuccess('PIN copied.'), () => {})} aria-label="Copy PIN" className="rounded-full p-2 hover:bg-[#F3F3F3]"><Copy className="h-5 w-5" /></button>
              </div>
              <p className="mt-1 text-[12.5px] text-[#666666]">Give this PIN only to the assigned employee at pickup. It changes if you reassign.{order.pickupPinExpiresAt ? ` Valid until ${fmtDateTime(order.pickupPinExpiresAt)}.` : ''}</p>
            </section>
          ) : home && ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(status) ? (
            <section className={cx(CARD, 'flex items-center gap-2 text-[14px] font-semibold text-[#15803D]')}><CheckCircle2 className="h-5 w-5" />Pickup Confirmed — shop PIN verified</section>
          ) : null}

          {/* ----------------------------- actions */}
          {a.confirm || a.reject || a.assign || a.handover || a.returnReceived ? (
            <section className={cx(CARD, 'space-y-3')}>
              <h2 className="text-[16px] font-extrabold text-[#111111]">Actions</h2>
              {a.handover ? (
                <div className="space-y-3 rounded-2xl bg-[#F8F8F8] p-3.5">
                  <p className="text-[14px] font-bold text-[#111111]">Shop Handover · Cash</p>
                  <p className="text-[12.5px] text-[#666666]">Collect {rupees(order.totalAmount)} in cash, then enter the customer’s 4-digit OTP from their app. UPI/card can’t be verified in the shop yet.</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label>
                      <span className="mb-1 block text-xs font-semibold text-[#475467]">Amount collected (₹)</span>
                      <input className={INPUT} inputMode="decimal" value={hand.amount} onChange={(e) => setHand((h) => ({ ...h, amount: e.target.value }))} onBlur={() => setHandTouched(true)} />
                      {handTouched && herr.amount ? <span role="alert" className="mt-1 block text-xs font-semibold text-[#B91C1C]">{herr.amount}</span> : null}
                    </label>
                    <label>
                      <span className="mb-1 block text-xs font-semibold text-[#475467]">Customer OTP</span>
                      <input className={cx(INPUT, 'font-mono tracking-[0.5em]')} inputMode="numeric" maxLength={4} value={hand.otp} onChange={(e) => setHand((h) => ({ ...h, otp: e.target.value.replace(/\D/g, '') }))} onBlur={() => setHandTouched(true)} />
                      {handTouched && herr.otp ? <span role="alert" className="mt-1 block text-xs font-semibold text-[#B91C1C]">{herr.otp}</span> : null}
                    </label>
                    <label className="sm:col-span-2">
                      <span className="mb-1 block text-xs font-semibold text-[#475467]">Receipt / note (optional)</span>
                      <input className={INPUT} maxLength={100} value={hand.note} onChange={(e) => setHand((h) => ({ ...h, note: e.target.value }))} />
                    </label>
                  </div>
                  <button
                    type="button"
                    className={BTN_PRIMARY}
                    disabled={busy || Object.keys(herr).length > 0}
                    onClick={() => act('handover', { amountCollected: Number(String(hand.amount).replace(/[,\s₹]/g, '')), otp: hand.otp.trim(), paymentRef: `CASH${hand.note.trim() ? ` · ${hand.note.trim()}` : ''}`.slice(0, 120) }, 'Handed over · Completed')}
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Verify &amp; Hand Over
                  </button>
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {a.confirm ? <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => act('confirm', {}, 'Order confirmed').then((ok) => { if (ok && home) router.push('/shop-home/sell/assign?tab=READY'); })}>Confirm Order</button> : null}
                {a.assign ? <button type="button" className={a.confirm ? BTN_OUTLINE : BTN_PRIMARY} disabled={busy} onClick={() => setDialog('assign')}>{order.assignedStaffUserId ? 'Reassign Delivery Employee' : 'Assign Delivery Employee'}</button> : null}
                {a.returnReceived ? <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => setDialog('return')}>Return Received</button> : null}
                {a.reject ? <button type="button" className={BTN_DANGER} disabled={busy} onClick={() => setDialog('reject')}>Reject Order</button> : null}
              </div>
            </section>
          ) : null}
        </div>

        <section className={CARD}>
          <h2 className="mb-3 text-[16px] font-extrabold text-[#111111]">Order Status Timeline</h2>
          <ol className="space-y-0">
            {tl.steps.map((s, i) => (
              <li key={s.status} className="relative flex gap-3 pb-4">
                {i < tl.steps.length - 1 ? <span className={cx('absolute left-[11px] top-6 h-full w-0.5', s.state === 'done' ? 'bg-[#035C6C]' : 'bg-[#ECECEC]')} aria-hidden="true" /> : null}
                {s.state === 'done' ? <CheckCircle2 className="relative h-6 w-6 shrink-0 text-[#035C6C]" /> : s.state === 'current' ? <Loader2 className="relative h-6 w-6 shrink-0 text-[#0EA5E9]" /> : <Circle className="relative h-6 w-6 shrink-0 text-[#D0D5DD]" />}
                <span className="min-w-0">
                  <span className={cx('block text-[14px] font-bold', s.state === 'pending' ? 'text-[#98A2B3]' : 'text-[#111111]')}>{s.label}</span>
                  {s.at ? <span className="block text-[12px] text-[#666666]">{fmtDateTime(s.at)}{s.role ? ` · ${s.role.toLowerCase()}` : ''}</span> : null}
                  {s.note ? <span className="block text-[12px] text-[#475467]">{s.note}</span> : null}
                </span>
              </li>
            ))}
          </ol>
          {tl.exits.length ? (
            <ul className="mt-1 space-y-2">
              {tl.exits.map((e, i) => (
                <li key={`${e.status}-${i}`} className="flex gap-2 rounded-2xl bg-red-50 p-3 text-[13px] text-[#B91C1C]">
                  <XCircle className="h-5 w-5 shrink-0" />
                  <span><b>{e.label}</b>{e.at ? ` · ${fmtDateTime(e.at)}` : ''}{e.note ? <span className="block text-[#7F1D1D]">Reason: {e.note}</span> : null}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {isVisit(order) ? null : status === 'DELIVERY_FAILED' ? <p className="mt-2 text-[12.5px] text-[#666666]">Reassign to try delivery again, or mark the product as returned to the shop.</p> : null}
        </section>
      </div>

      {dialog === 'assign' ? <AssignDialog order={order} busy={busy} onClose={() => !busy && setDialog(null)} onAssign={(staffUserId) => act('assign', { staffUserId }, 'Delivery employee assigned')} /> : null}
      {dialog === 'return' ? (
        <ConfirmDialog title="Return received?" message="Confirm the product is back at the shop. The order closes as Returned and the stock is released to the listing." confirmLabel="Return Received" busy={busy} onClose={() => setDialog(null)} onConfirm={() => act('return-received', {}, 'Product restocked')} />
      ) : null}
      {dialog === 'reject' ? (
        <Modal
          title="Reject order?"
          onClose={() => !busy && setDialog(null)}
          busy={busy}
          footer={
            <>
              <button type="button" className={BTN_OUTLINE} onClick={() => setDialog(null)} disabled={busy}>Cancel</button>
              <button type="button" className={BTN_DANGER} disabled={busy} onClick={() => act('reject', reason.trim() ? { reason: reason.trim() } : {}, 'Order rejected')}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Reject Order
              </button>
            </>
          }
        >
          <p className="text-sm text-[#111111]">The customer is informed and the stock is released.</p>
          <label className="mt-3 block">
            <span className="mb-1 block text-xs font-semibold text-[#475467]">Reject reason (optional)</span>
            <textarea rows={3} maxLength={500} className={INPUT} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
        </Modal>
      ) : null}
    </div>
  );
}
