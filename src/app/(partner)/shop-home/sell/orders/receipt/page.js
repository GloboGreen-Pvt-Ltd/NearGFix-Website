'use client';

/**
 * /shop-home/sell/orders/receipt/?id= — browser-generated sale receipt.
 * Shown only after successful fulfilment with confirmed payment
 * (lib/sellOrders.js receiptEligible: PAID and DELIVERED (home) / COMPLETED (visit)).
 * The backend has no receipt API; this is built from the order and printed / saved as PDF by the browser.
 */

import { useEffect, useState } from 'react';
import Link from '@/components/PortalLink';
import { useSearchParams } from '@/lib/portalNavigation';
import { ArrowLeft, Printer } from 'lucide-react';

import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { BTN_OUTLINE, BTN_PRIMARY, rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { buySellErrorMessage, sellApi } from '@/lib/buySellApi';
import { fmtDateTime, fulfilmentLabel, receiptEligible } from '@/lib/sellOrders';

export default function SaleReceiptPage() {
  const id = useSearchParams()?.get('id');
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return setError('No order selected.');
    sellApi.getOrder(id).then(setOrder, (e) => setError(buySellErrorMessage(e, 'Could not load this order.')));
  }, [id]);

  if (error) return <ErrorBanner message={error} />;
  if (!order) return <div className="h-64 animate-pulse rounded-3xl bg-[#F8F8F8]" />;
  const back = `/shop-home/sell/orders/view?id=${encodeURIComponent(order.id)}`;
  if (!receiptEligible(order)) {
    return (
      <div className="space-y-3">
        <ErrorBanner message="A receipt is available only after the order is delivered or handed over and the payment is confirmed." />
        <Link href={back} className={BTN_OUTLINE}>Back to order</Link>
      </div>
    );
  }
  const done = [...(order.events || [])].reverse().find((e) => ['DELIVERED', 'COMPLETED'].includes(String(e.status).toUpperCase()));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={back} className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#035C6C]"><ArrowLeft className="h-4 w-4" />Order</Link>
        <button type="button" className={BTN_PRIMARY} onClick={() => window.print()}><Printer className="h-4 w-4" />Print / Save PDF</button>
      </div>
      <article className="mx-auto max-w-xl rounded-3xl border border-[#ECECEC] bg-white p-6 print:border-0 print:p-0">
        <header className="border-b border-dashed border-[#D0D5DD] pb-4 text-center">
          <p className="text-[20px] font-extrabold text-[#035C6C]">{order.shopName || 'NearGFix Partner'}</p>
          {order.shopAddress ? <p className="text-[12.5px] text-[#475467]">{order.shopAddress}</p> : null}
          {order.shopPhone ? <p className="text-[12.5px] text-[#475467]">Ph: {order.shopPhone}</p> : null}
          <p className="mt-3 text-[13px] font-bold uppercase tracking-widest text-[#111111]">Sale Receipt</p>
        </header>
        <dl className="grid grid-cols-2 gap-y-1.5 py-4 text-[13px]">
          <dt className="text-[#666666]">Receipt no.</dt><dd className="text-right font-semibold">RCPT-{order.orderNumber || String(order.id).slice(0, 8)}</dd>
          <dt className="text-[#666666]">Order no.</dt><dd className="text-right font-semibold">{order.orderNumber || order.id}</dd>
          <dt className="text-[#666666]">Date</dt><dd className="text-right font-semibold">{fmtDateTime(done?.at || order.updatedAt)}</dd>
          <dt className="text-[#666666]">Customer</dt><dd className="text-right font-semibold">{order.customerName || '—'}</dd>
          {order.customerPhone ? (<><dt className="text-[#666666]">Phone</dt><dd className="text-right font-semibold">{order.customerPhone}</dd></>) : null}
          <dt className="text-[#666666]">Fulfilment</dt><dd className="text-right font-semibold">{fulfilmentLabel(order)}</dd>
        </dl>
        <table className="w-full border-y border-[#ECECEC] text-[13px]">
          <thead><tr className="text-left text-[#666666]"><th className="py-2 font-semibold">Item</th><th className="py-2 text-center font-semibold">Qty</th><th className="py-2 text-right font-semibold">Rate</th><th className="py-2 text-right font-semibold">Amount</th></tr></thead>
          <tbody>
            <tr>
              <td className="py-2 pr-2 font-semibold">{order.productTitle}{order.verifiedImei ? <span className="block text-[11.5px] font-normal text-[#666666]">IMEI/Serial: {order.verifiedImei}</span> : null}</td>
              <td className="py-2 text-center">{order.quantity}</td>
              <td className="py-2 text-right">{rupees(order.unitPrice)}</td>
              <td className="py-2 text-right">{rupees(order.totalAmount)}</td>
            </tr>
          </tbody>
        </table>
        <div className="flex justify-between py-3 text-[16px] font-extrabold"><span>Total paid</span><span>{rupees(order.totalAmount)}</span></div>
        <p className="text-[12.5px] text-[#475467]">Payment: {order.paymentMethod === 'COD' ? 'Cash on delivery' : order.paymentMethod === 'PAY_AT_SHOP' ? 'Paid at shop' : order.paymentMethod} · Paid</p>
        <p className="mt-6 text-center text-[11.5px] text-[#98A2B3]">Computer-generated receipt from the NearGFix Partner portal. Not a tax invoice.</p>
      </article>
    </div>
  );
}
