'use client';

/**
 * /shop-home/buy/orders/receipt/?id= — purchase receipt (Partner app BuyReceiptScreen).
 * No receipt API exists: built from GET /sell-orders/shop-purchases/{id}, shown only for a
 * COMPLETED purchase with a customer-confirmed payment, printed / saved as PDF by the browser.
 */

import { useEffect, useState } from 'react';
import Link from '@/components/PortalLink';
import { useSearchParams } from '@/lib/portalNavigation';
import { ArrowLeft, CheckCircle2, Printer } from 'lucide-react';

import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { BTN_OUTLINE, BTN_PRIMARY, rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { buyApi, buySellErrorMessage } from '@/lib/buySellApi';
import { receiptEligible, receiptNo } from '@/lib/purchaseFlow';
import { fmtDateTime } from '@/lib/sellOrders';

function Section({ title, rows }) {
  return (
    <section className="border-t border-dashed border-[#D0D5DD] py-3">
      <h2 className="mb-1.5 text-[12px] font-bold uppercase tracking-widest text-[#666666]">{title}</h2>
      <dl className="grid grid-cols-2 gap-y-1 text-[13.5px]">
        {rows.filter(([, v]) => v != null && v !== '').map(([k, v]) => (
          <div key={k} className="contents"><dt className="text-[#666666]">{k}</dt><dd className="text-right font-semibold text-[#111111]">{v}</dd></div>
        ))}
      </dl>
    </section>
  );
}

export default function PurchaseReceiptPage() {
  const id = useSearchParams()?.get('id');
  const [p, setP] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!id) return setError('No purchase selected.');
    buyApi.getPurchase(id).then(setP, (e) => setError(buySellErrorMessage(e, 'Could not load this purchase.')));
  }, [id]);

  if (error) return <ErrorBanner message={error} />;
  if (!p) return <div className="h-64 animate-pulse rounded-3xl bg-[#F8F8F8]" />;
  const back = `/shop-home/buy/orders/view?id=${encodeURIComponent(p.id)}`;
  if (!receiptEligible(p)) {
    return (
      <div className="space-y-3">
        <ErrorBanner message="The purchase receipt is available after the purchase is completed and the customer has confirmed the payment." />
        <Link href={back} className={BTN_OUTLINE}>Back to purchase</Link>
      </div>
    );
  }
  const pay = p.payment || {};
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={back} className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#035C6C]"><ArrowLeft className="h-4 w-4" />Purchase</Link>
        <button type="button" className={BTN_PRIMARY} onClick={() => window.print()}><Printer className="h-4 w-4" />Print / Save PDF</button>
      </div>
      <article className="mx-auto max-w-xl rounded-3xl border border-[#ECECEC] bg-white p-6 print:border-0 print:p-0">
        <header className="pb-3 text-center">
          <p className="text-[20px] font-extrabold text-[#035C6C]">NearGFix</p>
          <p className="text-[13px] font-bold uppercase tracking-widest text-[#111111]">Purchase Receipt</p>
          <p className="mt-1 text-[12.5px] text-[#475467]">Receipt No. {receiptNo(p)} · {fmtDateTime(p.completedAt || pay.paidAt)}</p>
        </header>
        <Section title="Seller Details" rows={[['Name', p.customer?.name || '—'], ['Phone', p.customer?.phone]]} />
        <Section
          title="Device Details"
          rows={[
            ['Device', p.productName || p.modelName],
            ['Storage', p.storage],
            ['Colour', p.color],
            ['IMEI / Serial', p.inspection?.imei || p.inspection?.serial || p.handover?.imei || p.imei],
            ['Condition', p.inspection?.condition || p.pickupInspection?.condition || p.condition],
          ]}
        />
        <Section
          title="Purchase Details"
          rows={[
            ['Original quote', rupees(p.quotedPrice)],
            ['Final price', rupees(p.amount)],
            ['Payment method', pay.method],
            ['Transaction ID', pay.reference],
            ['Customer confirmed', fmtDateTime(pay.paidAt)],
            ['Collection', p.fulfilment === 'SHOP_VISIT' ? 'Shop visit' : `Doorstep pickup${p.pickup?.personName ? ` · ${p.pickup.personName}` : ''}`],
            ['Inventory ref.', p.inventory?.sku],
          ]}
        />
        <p className="mt-3 flex items-center justify-center gap-1.5 text-[14px] font-bold text-[#15803D]"><CheckCircle2 className="h-4 w-4" />Purchase Completed</p>
        <p className="mt-4 text-center text-[11.5px] text-[#98A2B3]">Computer-generated receipt from the NearGFix Partner portal. Not a tax invoice.</p>
      </article>
    </div>
  );
}
