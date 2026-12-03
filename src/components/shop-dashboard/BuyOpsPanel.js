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
        <Link key={key} href={href} style={{ borderColor: border }} className="relative flex min-h-[84px] min-w-0 flex-col justify-center rounded-xl border-[1.5px] bg-white px-3 py-2.5 shadow-pt-card transition hover:-translate-y-0.5 sm:px-4">
          <span className="flex items-start gap-2">
            <span className="min-w-0 flex-1 text-pt-label font-bold leading-tight text-pt-ink sm:text-pt-body">{label}</span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full" style={{ background: tint }}><Icon className="h-4 w-4 text-white" aria-hidden="true" /></span>
          </span>
          <span className="text-pt-title font-semibold leading-tight text-pt-ink">{stats && !loading ? stats[key] : '…'}</span>
          <span className="text-pt-meta text-pt-muted">{caption}</span>
        </Link>
      ))}
    </div>
  );
}
