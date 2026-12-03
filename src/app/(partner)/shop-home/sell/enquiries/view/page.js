'use client';

/**
 * /shop-home/sell/enquiries/view/?id= — enquiry detail & negotiation (Partner app SellEnquiryDetailScreen).
 * GET /shop/marketplace/enquiries/{id} (also marks it read). Actions come ONLY
 * from the server's allowedActions: SEND_OFFER {amount, note}, ACCEPT, REJECT
 * {reason?}, CONFIRM {fulfilment PICKUP|SHIPPING from the listing's options}.
 *
 * Confirming does NOT create a buyer order on this backend: it marks the deal
 * CONFIRMED and takes the quantity off the listing (sold out → SOLD). The UI
 * says exactly that and never shows an order that does not exist.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from '@/components/PortalLink';
import { useSearchParams } from '@/lib/portalNavigation';
import { ArrowLeft, Loader2, MessageCircle, Package, Phone } from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import StatusBadge from '@/components/shop-dashboard/StatusBadge';
import { BTN_DANGER, BTN_OUTLINE, BTN_PRIMARY, ConfirmDialog, Modal, rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { buySellErrorMessage, sellApi } from '@/lib/buySellApi';
import { ENQUIRY_STATUS, allowedSet } from '@/lib/buySellStatus';
import { confirmChoices, enquiryAmount, fmtDateTime, historyLine, offerError, offerLabel } from '@/lib/sellOrders';
import { notifyError, notifySuccess } from '@/lib/toast';

const CARD = 'rounded-3xl border border-[#ECECEC] bg-white p-4 sm:p-5';
const INPUT = 'w-full rounded-xl border border-[#ECECEC] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#035C6C] focus:ring-4 focus:ring-[#035C6C]/10';

export default function EnquiryDetailPage() {
  const id = useSearchParams()?.get('id');
  const [e, setE] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [offer, setOffer] = useState({ amount: '', note: '' });
  const [touched, setTouched] = useState(false);
  const [reason, setReason] = useState('');
  const [fulfilment, setFulfilment] = useState('');

  const load = useCallback(async () => {
    if (!id) return setError('No enquiry selected.');
    setError('');
    try {
      setE(await sellApi.getEnquiry(id));
    } catch (err) {
      setError(buySellErrorMessage(err, 'Could not load this enquiry.'));
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function act(fn, success) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fn();
      if (res?.id) setE(res);
      else await load();
      notifySuccess(success);
      setDialog(null);
      setOffer({ amount: '', note: '' });
      setTouched(false);
    } catch (err) {
      notifyError(buySellErrorMessage(err, 'Action failed.'));
      if (err?.status === 409) load();
    } finally {
      setBusy(false);
    }
  }

  if (error && !e) return <ErrorBanner message={error} onRetry={id ? load : undefined} />;
  if (!e) return <div className="h-64 animate-pulse rounded-3xl bg-[#F8F8F8]" />;

  const allowed = allowedSet(e);
  const amt = enquiryAmount(e);
  const oErr = offerError(offer.amount);
  const choices = confirmChoices(e);
  const pickedFulfilment = fulfilment || choices[0]?.key || '';
  const offers = Array.isArray(e.offers) ? e.offers : [];
  const units = Number(e.quantity) || 1;

  return (
    <div className="space-y-4">
      <Link href="/shop-home/sell/enquiries" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#035C6C]"><ArrowLeft className="h-4 w-4" />Buyer Enquiries</Link>
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <section className={cx(CARD, 'flex flex-col gap-4 sm:flex-row sm:items-center')}>
        <span className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#ECECEC] bg-[#F8F8F8]">
          {e.product?.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- hosted listing photo
            <img src={e.product.imageUrl} alt="" className="h-full w-full object-contain p-1" />
          ) : <Package className="h-8 w-8 text-[#035C6C]/50" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-[#475467]">{e.kind === 'PURCHASE_REQUEST' ? 'Price request' : 'Enquiry'} · {fmtDateTime(e.createdAt)}</p>
          <h1 className="text-[20px] font-extrabold text-[#111111]">{e.product?.title || 'Listing'}</h1>
          <p className="text-[13.5px] text-[#475467]">{[e.product?.storageLabel, e.product?.ramLabel, e.product?.conditionLabel].filter(Boolean).join(' • ')}</p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-[13px] text-[#666666]">Listing price</p>
          <p className="text-[22px] font-extrabold text-[#111111]">{rupees(e.product?.price)}</p>
          <StatusBadge map={ENQUIRY_STATUS} status={e.status} />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
        <div className="space-y-4">
          <section className={CARD}>
            <h2 className="mb-2 text-[16px] font-extrabold text-[#111111]">Buyer</h2>
            <p className="font-bold text-[#111111]">{e.buyer?.name || 'Buyer'}</p>
            {e.buyer?.phone ? (
              <a href={`tel:${e.buyer.phone}`} className="mt-1 inline-flex items-center gap-1 text-[14px] font-semibold text-[#035C6C]"><Phone className="h-4 w-4" />{e.buyer.phone}</a>
            ) : (
              <p className="mt-1 text-[12.5px] text-[#666666]">Phone is shared once the price is accepted.</p>
            )}
            {e.message ? <p className="mt-3 rounded-2xl bg-[#F8F8F8] p-3 text-[13.5px] text-[#111111]">“{e.message}”</p> : null}
            <div className="mt-3 flex flex-wrap gap-4 text-[13.5px]">
              <span>Units: <b>{units}</b></span>
              {amt ? <span>{amt.label}: <b>{rupees(amt.amount)}</b></span> : null}
              {e.fulfilment ? <span>Fulfilment: <b>{e.fulfilment === 'SHIPPING' ? 'Shipping' : 'Pickup from shop'}</b></span> : null}
            </div>
            {e.chatThreadId ? (
              <Link href={`/shop-home/services/enquiries/?thread=${encodeURIComponent(e.chatThreadId)}`} className={cx(BTN_OUTLINE, 'mt-3')}><MessageCircle className="h-4 w-4" />Chat with buyer</Link>
            ) : null}
          </section>

          {allowed.size ? (
            <section className={cx(CARD, 'space-y-3')}>
              <h2 className="text-[16px] font-extrabold text-[#111111]">Respond</h2>
              {allowed.has('SEND_OFFER') ? (
                <div className="space-y-2 rounded-2xl bg-[#F8F8F8] p-3.5">
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-[#475467]">Your price (₹)</span>
                    <input className={INPUT} inputMode="decimal" value={offer.amount} onChange={(ev) => setOffer((o) => ({ ...o, amount: ev.target.value }))} onBlur={() => setTouched(true)} />
                    {touched && oErr ? <span role="alert" className="mt-1 block text-xs font-semibold text-[#B91C1C]">{oErr}</span> : null}
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-[#475467]">Note (optional)</span>
                    <textarea rows={2} maxLength={2000} className={INPUT} value={offer.note} onChange={(ev) => setOffer((o) => ({ ...o, note: ev.target.value }))} />
                  </label>
                  <button
                    type="button"
                    className={BTN_PRIMARY}
                    disabled={busy || Boolean(oErr)}
                    onClick={() => act(() => sellApi.sendOffer(e.id, { amount: Number(String(offer.amount).replace(/[,\s₹]/g, '')), note: offer.note.trim() || null }), 'Offer sent')}
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{offerLabel(e)}
                  </button>
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {allowed.has('ACCEPT') ? <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => setDialog('accept')}>Accept {e.lastOfferAmount != null ? rupees(e.lastOfferAmount) : 'Price'}</button> : null}
                {allowed.has('CONFIRM') ? <button type="button" className={BTN_PRIMARY} disabled={busy || !choices.length} onClick={() => setDialog('confirm')}>Confirm Deal</button> : null}
                {allowed.has('REJECT') ? <button type="button" className={BTN_DANGER} disabled={busy} onClick={() => setDialog('reject')}>Reject</button> : null}
              </div>
            </section>
          ) : null}
        </div>

        <section className={CARD}>
          <h2 className="mb-3 text-[16px] font-extrabold text-[#111111]">Negotiation Timeline</h2>
          {offers.length ? (
            <ol className="space-y-3">
              {offers.map((o) => {
                const shop = String(o.author).toUpperCase() === 'SHOP';
                return (
                  <li key={o.id || `${o.action}-${o.createdAt}`} className={cx('max-w-[90%] rounded-2xl p-3', shop ? 'ml-auto bg-[#E5F3F5]' : String(o.author).toUpperCase() === 'BUYER' ? 'bg-[#F3F3F3]' : 'mx-auto bg-amber-50')}>
                    <p className="text-[13.5px] font-bold text-[#111111]">{historyLine(o)}</p>
                    {o.note ? <p className="text-[13px] text-[#475467]">{o.note}</p> : null}
                    <p className="mt-0.5 text-[11.5px] text-[#666666]">{fmtDateTime(o.createdAt)}</p>
                  </li>
                );
              })}
            </ol>
          ) : <p className="text-[13.5px] text-[#666666]">No offers yet.</p>}
          {String(e.status).toUpperCase() === 'CONFIRMED' ? (
            <p className="mt-4 rounded-2xl bg-[#E3F6EA] p-3 text-[13px] text-[#15803D]">Deal confirmed. Stock was taken off the listing. Arrange the {e.fulfilment === 'SHIPPING' ? 'shipment' : 'pickup'} and payment with the buyer — confirmed enquiries do not create a buyer order.</p>
          ) : null}
        </section>
      </div>

      {dialog === 'accept' ? (
        <ConfirmDialog
          title="Approve this price?"
          message={`Sell ${e.product?.title || 'this item'} (${units} unit${units > 1 ? 's' : ''}) to ${e.buyer?.name || 'the buyer'} for ${rupees(e.lastOfferAmount ?? e.product?.price)}${units > 1 ? ' each' : ''}. You confirm the deal in the next step.`}
          confirmLabel="Accept"
          busy={busy}
          onClose={() => setDialog(null)}
          onConfirm={() => act(() => sellApi.acceptEnquiry(e.id), 'Price accepted')}
        />
      ) : null}
      {dialog === 'reject' ? (
        <Modal
          title="Reject this enquiry?"
          onClose={() => !busy && setDialog(null)}
          busy={busy}
          footer={
            <>
              <button type="button" className={BTN_OUTLINE} onClick={() => setDialog(null)} disabled={busy}>Cancel</button>
              <button type="button" className={BTN_DANGER} disabled={busy} onClick={() => act(() => sellApi.rejectEnquiry(e.id, { reason: reason.trim() || null }), 'Enquiry rejected')}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Reject
              </button>
            </>
          }
        >
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#475467]">Reason (optional, shared with the buyer)</span>
            <textarea rows={3} maxLength={2000} className={INPUT} value={reason} onChange={(ev) => setReason(ev.target.value)} />
          </label>
        </Modal>
      ) : null}
      {dialog === 'confirm' ? (
        <Modal
          title="Confirm deal"
          onClose={() => !busy && setDialog(null)}
          busy={busy}
          footer={
            <>
              <button type="button" className={BTN_OUTLINE} onClick={() => setDialog(null)} disabled={busy}>Cancel</button>
              <button type="button" className={BTN_PRIMARY} disabled={busy || !pickedFulfilment} onClick={() => act(() => sellApi.confirmEnquiry(e.id, { fulfilment: pickedFulfilment }), 'Deal confirmed · stock updated')}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Confirm Deal
              </button>
            </>
          }
        >
          <p className="text-sm text-[#111111]">Agreed price: <b>{rupees(e.agreedAmount)}</b> × {units}</p>
          <div className="mt-3 space-y-2" role="radiogroup" aria-label="Fulfilment">
            {choices.map((c) => (
              <button key={c.key} type="button" role="radio" aria-checked={pickedFulfilment === c.key} onClick={() => setFulfilment(c.key)} className={cx('flex w-full rounded-2xl border-[1.5px] p-3 text-left text-[14px] font-semibold', pickedFulfilment === c.key ? 'border-[#035C6C] bg-[#E5F3F5]' : 'border-[#ECECEC]')}>
                {c.label}
              </button>
            ))}
          </div>
          <p className="mt-3 text-[12.5px] text-[#666666]">This takes {units} unit{units > 1 ? 's' : ''} off the listing (sold out → Sold). It does not create a buyer order.</p>
        </Modal>
      ) : null}
    </div>
  );
}
