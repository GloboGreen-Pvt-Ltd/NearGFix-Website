'use client';

/**
 * Buy Home summary cards (Partner App OwnerBuyHomeScreen):
 *   New Requests — Customer leads   (customer requests in the feed with no quote / purchase from this shop)
 *   Active Orders — In progress     (purchases not COMPLETED / CANCELLED)
 *   Completed — Today               (purchases COMPLETED today; completedAt, else updatedAt)
 * Counts come from /sell-orders/listing-quotations/mine and /sell-orders/shop-purchases
 * (owner roles). The same data is handed to the page (onOps) for the Top Listings tabs.
 * For other logins the cards are hidden rather than showing wrong numbers.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { CheckCircle2, MessageSquareText, ShoppingCart } from 'lucide-react';

import { buyApi } from '@/lib/buySellApi';
import { buyStats } from '@/lib/buyLeads';

const CARDS = [
  { key: 'newRequests', label: 'New Requests', caption: 'Customer leads', href: '/shop-home/buy/requests?tab=NEW', Icon: MessageSquareText, tint: '#035C6C', border: '#CFE3E6' },
  { key: 'activeOrders', label: 'Active Orders', caption: 'In progress', href: '/shop-home/buy/orders?tab=ACTIVE', Icon: ShoppingCart, tint: '#E08A00', border: '#F6E3BF' },
  { key: 'completedToday', label: 'Completed', caption: 'Today', href: '/shop-home/buy/orders?tab=DONE', Icon: CheckCircle2, tint: '#16A34A', border: '#CDEFD8' },
];

export default function BuyOpsPanel({ requests = [], loading = false, onOps }) {
  const [ops, setOps] = useState(null); // { quotes, purchases } | 'denied'
  useEffect(() => {
    let alive = true;
    Promise.all([buyApi.myQuotations(), buyApi.listPurchases()])
      .then(([quotes, purchases]) => {
        if (!alive) return;
        const next = { quotes: Array.isArray(quotes) ? quotes : [], purchases: Array.isArray(purchases) ? purchases : [] };
        setOps(next);
        onOps?.(next);
      })
      .catch(() => alive && setOps('denied'));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per mount
  }, []);
  const stats = useMemo(() => (ops && ops !== 'denied' ? buyStats({ leads: requests, ...ops }) : null), [ops, requests]);
  if (ops === 'denied') return null;

  return (
    <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
      {CARDS.map(({ key, label, caption, href, Icon, tint, border }) => (
        <Link key={key} href={href} style={{ borderColor: border }} className="relative flex min-w-0 flex-col rounded-[18px] border-[1.5px] bg-white p-3 shadow-[0_3px_10px_rgba(0,0,0,0.04)] transition hover:-translate-y-0.5 sm:p-4">
          <span className="flex items-start gap-2">
            <span className="min-w-0 flex-1 text-[12.5px] font-bold leading-tight text-[#111111] sm:text-[15px]">{label}</span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full sm:h-9 sm:w-9" style={{ background: tint }}><Icon className="h-4 w-4 text-white sm:h-5 sm:w-5" aria-hidden="true" /></span>
          </span>
          <span className="mt-1 text-[24px] font-extrabold leading-tight text-[#111111] sm:text-[30px]">{stats && !loading ? stats[key] : '…'}</span>
          <span className="text-[12px] text-[#6B7280] sm:text-[13.5px]">{caption}</span>
        </Link>
      ))}
    </div>
  );
}
