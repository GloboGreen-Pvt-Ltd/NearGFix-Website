'use client';

/**
 * Buy Home operations panel (Partner app OwnerBuyHomeScreen cards):
 *   New Requests    — customer requests in the 20 km feed with no quote / purchase from this shop
 *   Active Orders   — purchases not COMPLETED / CANCELLED
 *   Completed Today — purchases COMPLETED today (completedAt, else updatedAt — the list has no completedAt)
 * plus a "Customer Sell Requests" rail kept separate from shop listings.
 * Counts come from /sell-orders/listing-quotations/mine and /sell-orders/shop-purchases
 * (owner roles); for other logins the cards are hidden rather than showing wrong numbers.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { ArrowRight, CheckCircle2, Clock, Inbox, Package } from 'lucide-react';

import { buyApi } from '@/lib/buySellApi';
import { buyStats, indexBy, requestBucket } from '@/lib/buyLeads';

const CARDS = [
  { key: 'newRequests', label: 'New Requests', href: '/shop-home/buy/requests?tab=NEW', icon: Inbox, cls: 'from-[#E3F6EA] to-[#F3FBF6] text-[#15803D]' },
  { key: 'activeOrders', label: 'Active Orders', href: '/shop-home/buy/orders?tab=ACTIVE', icon: Clock, cls: 'from-[#E0F2FE] to-[#F0F9FF] text-[#0369A1]' },
  { key: 'completedToday', label: 'Completed Today', href: '/shop-home/buy/orders?tab=DONE', icon: CheckCircle2, cls: 'from-[#E3F6EA] to-[#F3FBF6] text-[#15803D]' },
];

export default function BuyOpsPanel({ requests = [], loading = false }) {
  const [ops, setOps] = useState(null); // { quotes, purchases } | 'denied'
  useEffect(() => {
    let alive = true;
    Promise.all([buyApi.myQuotations(), buyApi.listPurchases()])
      .then(([quotes, purchases]) => alive && setOps({ quotes: Array.isArray(quotes) ? quotes : [], purchases: Array.isArray(purchases) ? purchases : [] }))
      .catch(() => alive && setOps('denied'));
    return () => { alive = false; };
  }, []);

  const stats = useMemo(() => (ops && ops !== 'denied' ? buyStats({ leads: requests, ...ops }) : null), [ops, requests]);
  const fresh = useMemo(() => {
    if (!ops || ops === 'denied') return requests.slice(0, 4);
    const q = indexBy(ops.quotes);
    const p = indexBy(ops.purchases);
    return requests.filter((l) => requestBucket(l, q.get(String(l.id)), p.get(String(l.id))) === 'NEW').slice(0, 4);
  }, [ops, requests]);

  return (
    <div className="space-y-4">
      {stats ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {CARDS.map((c) => {
            const Icon = c.icon;
            return (
              <Link key={c.key} href={c.href} className={`flex items-center gap-3 rounded-2xl border border-[#ECECEC] bg-gradient-to-r p-4 transition hover:-translate-y-0.5 ${c.cls}`}>
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/80"><Icon className="h-6 w-6" aria-hidden="true" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-bold text-[#111111]">{c.label}</span>
                  <span className="block text-[26px] font-extrabold leading-tight text-[#111111]">{stats[c.key]}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#035C6C]">View all<ArrowRight className="h-4 w-4" /></span>
              </Link>
            );
          })}
        </div>
      ) : null}

      <section aria-labelledby="customer-requests-title">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="customer-requests-title" className="text-[18px] font-extrabold text-[#111111]">Customer Sell Requests</h2>
          <Link href="/shop-home/buy/requests" className="inline-flex items-center gap-1 text-[14px] font-bold text-[#035C6C]">View all<ArrowRight className="h-4 w-4" /></Link>
        </div>
        {loading ? (
          <div className="grid min-w-0 gap-3 md:grid-cols-2">{[0, 1].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl border border-[#ECECEC] bg-[#F8F8F8]" />)}</div>
        ) : !fresh.length ? (
          <p className="rounded-2xl border border-[#ECECEC] bg-[#F8F8F8] px-4 py-5 text-center text-[13.5px] text-[#666666]">No new customer sell requests near your shop right now.</p>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
            {fresh.map((l) => (
              <article key={l.id} className="flex min-w-0 flex-wrap items-center gap-3 rounded-2xl border border-[#ECECEC] bg-white p-3.5">
                <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F3F3F3]">
                  {l.image || l.productImage ? (
                    // eslint-disable-next-line @next/next/no-img-element -- customer listing photo
                    <img src={l.image || l.productImage} alt="" className="h-full w-full object-contain p-1" />
                  ) : <Package className="h-7 w-7 text-[#035C6C]/50" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-extrabold text-[#111111]">{l.productName || 'Device'}</span>
                  <span className="block truncate text-[13px] text-[#475467]">{[l.condition, l.city].filter(Boolean).join(' · ')}</span>
                  <span className="mt-1 inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[11.5px] font-semibold text-amber-800">Awaiting Quotation</span>
                </span>
                <Link href={`/shop-home/buy/requests/view?id=${encodeURIComponent(l.id)}`} className="ml-auto shrink-0 rounded-xl bg-[#035C6C] px-4 py-2.5 text-[14px] font-bold text-white hover:bg-[#024A57]">Send Quote</Link>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
