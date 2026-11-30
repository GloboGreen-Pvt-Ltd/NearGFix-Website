'use client';

/**
 * Dashboard "Buy & Sell" panel — counts from real APIs (lib/bizStats.js), each card
 * opening its page with the matching filter. A source that fails or is not
 * permitted for this login shows "—" instead of a number.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { ArrowRight, Boxes, CheckCircle2, ClipboardCheck, ClipboardList, FileText, Inbox, ListChecks, MessageSquare, PackageCheck, ScanSearch, Truck } from 'lucide-react';

import { asList, buyApi, detectSellApiMode, sellApi } from '@/lib/buySellApi';
import { DASHBOARD_CARDS, dashboardStats } from '@/lib/bizStats';
import { loadBuyFeed } from '@/lib/buyFlow';

const ICONS = {
  newRequests: Inbox, quotationsSent: FileText, activePurchases: ClipboardCheck, pendingInspectionPayment: ScanSearch, completedPurchases: CheckCircle2, inventory: Boxes,
  activeListings: ListChecks, buyerEnquiries: MessageSquare, newOrders: ClipboardList, pendingDeliveries: Truck, completedSales: PackageCheck,
};

const settle = (p) => p.then((v) => v, () => null);

function Card({ card, value }) {
  const Icon = ICONS[card.key];
  return (
    <Link href={card.href} className="group flex items-center gap-3 rounded-2xl border border-[#E5E7EB] bg-white p-3.5 transition hover:-translate-y-0.5 hover:border-[#035C6C]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#035C6C]">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E5F3F5] text-[#035C6C]"><Icon className="h-5 w-5" aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[22px] font-extrabold leading-tight text-[#111111]">{value === undefined ? <span className="inline-block h-6 w-8 animate-pulse rounded bg-[#F3F4F6]" /> : value ?? '—'}</span>
        <span className="block truncate text-[12.5px] font-semibold text-[#6B7280]">{card.label}</span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-[#9CA3AF] transition group-hover:text-[#035C6C]" aria-hidden="true" />
    </Link>
  );
}

export default function BuySellOverview() {
  const [stats, setStats] = useState(undefined);
  useEffect(() => {
    let alive = true;
    (async () => {
      const mode = await detectSellApiMode().catch(() => null);
      const [feed, quotes, purchases, inventory, summary, orders] = await Promise.all([
        settle(loadBuyFeed()),
        settle(buyApi.myQuotations()),
        settle(buyApi.listPurchases()),
        settle(buyApi.inventory()),
        mode === 'v2' ? settle(sellApi.summary()) : null,
        mode === 'v2' ? settle(sellApi.listOrders()) : null,
      ]);
      if (!alive) return;
      setStats(dashboardStats({
        leads: feed ? feed.items || [] : null,
        quotes: Array.isArray(quotes) ? quotes : null,
        purchases: Array.isArray(purchases) ? purchases : null,
        inventory: Array.isArray(inventory) ? inventory : null,
        summary,
        orders: orders ? asList(orders) : null,
      }));
    })();
    return () => { alive = false; };
  }, []);

  const sections = useMemo(() => [['Buying', 'Devices you buy from customers.', DASHBOARD_CARDS.buy], ['Selling', 'Your listings, buyers and deliveries.', DASHBOARD_CARDS.sell]], []);

  return (
    <section aria-label="Buy and Sell" className="rounded-[18px] border border-[#E5E7EB] bg-white p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[17px] font-extrabold text-[#111111]">Buy &amp; Sell</h2>
          <p className="text-[13px] text-[#6B7280]">Live counts — tap a card to open it.</p>
        </div>
        <Link href="/shop-home/reports/sales-report" className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#E5E7EB] px-3 text-[13px] font-bold text-[#035C6C] hover:bg-[#E5F3F5]">Sales Report<ArrowRight className="h-4 w-4" /></Link>
      </div>
      <div className="space-y-4">
        {sections.map(([title, sub, cards]) => (
          <div key={title}>
            <p className="mb-2 text-[13px] font-bold text-[#111111]">{title} <span className="font-normal text-[#6B7280]">· {sub}</span></p>
            <div className="grid grid-cols-1 gap-2.5 min-[480px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
              {cards.map((c) => <Card key={c.key} card={c} value={stats === undefined ? undefined : stats[c.key]} />)}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
