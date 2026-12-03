'use client';

/**
 * Sell Home quick actions — the Partner App OwnerSellHubScreen cards (same
 * titles, subtitles, colours and counters). Counts are live: My Listings =
 * active listings, Orders = all buyer orders, Assign Pickup = home deliveries
 * in the assign pipeline (app SellBuyAssignList "All"). Unknown counts show none.
 */

import { useEffect, useState } from 'react';
import Link from '@/components/PortalLink';
import { ChevronRight, CirclePlus, LayoutList, ShoppingBag, Truck } from 'lucide-react';

import { asList, detectSellApiMode, sellApi } from '@/lib/buySellApi';
import { assignCounts } from '@/lib/sellOrders';

export default function SellQuickAccess({ listings }) {
  const [orders, setOrders] = useState(null);
  useEffect(() => {
    let alive = true;
    detectSellApiMode()
      .then((m) => (m === 'v2' ? sellApi.listOrders() : null))
      .then((r) => alive && setOrders(r == null ? null : asList(r)))
      .catch(() => alive && setOrders(null));
    return () => { alive = false; };
  }, []);

  const active = Array.isArray(listings) ? listings.filter((l) => String(l?.status || '').toUpperCase() === 'ACTIVE').length : null;
  const cards = [
    { href: '/shop-home/sell/add-listing', title: 'Add Listing', sub: 'List your device for sale', Icon: CirclePlus, bg: '#ECF8F3', ring: '#D3F0E3', fg: '#01AC77' },
    { href: '/shop-home/sell/my-listings', title: 'My Listings', sub: 'View & manage your listings', Icon: LayoutList, bg: '#EEF3FD', ring: '#DCE6FB', fg: '#2F6FE0', count: active, badge: '#2F6FE0' },
    { href: '/shop-home/sell/orders', title: 'Orders', sub: 'View your orders', Icon: ShoppingBag, bg: '#FFF2EC', ring: '#FFE1D3', fg: '#F2622E', count: orders ? orders.length : null, badge: '#EF4444' },
    { href: '/shop-home/sell/assign', title: 'Assign Pickup', sub: 'Schedule pickup for orders', Icon: Truck, bg: '#F2F0FD', ring: '#E2DDFA', fg: '#5B47D6', count: orders ? assignCounts(orders).ALL : null, badge: '#01AC77' },
  ];

  return (
    <nav aria-label="Sell quick actions" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {cards.map(({ href, title, sub, Icon, bg, ring, fg, count }) => (
        <Link
          key={title}
          href={href}
          aria-label={count ? `${title}, ${count}` : title}
          style={{ borderColor: ring }}
          className="group relative flex min-w-0 flex-col gap-3 rounded-[20px] border-[1.5px] bg-white p-4 shadow-[0_3px_12px_rgba(3,92,108,0.08)] transition hover:-translate-y-0.5 hover:shadow-[0_8px_22px_rgba(3,92,108,0.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#035C6C] sm:flex-row sm:items-center sm:p-5"
        >
          <span className="relative shrink-0 self-start sm:self-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full sm:h-14 sm:w-14" style={{ backgroundColor: bg, color: fg }}>
              <Icon className="h-6 w-6 sm:h-7 sm:w-7" strokeWidth={1.9} aria-hidden="true" />
            </span>
            {count ? (
              <span className="absolute -right-2 -top-1.5 min-w-[22px] rounded-full border-2 border-white bg-[#EF4444] px-1.5 text-center text-[11px] font-extrabold leading-[18px] text-white sm:text-[12px]">{count > 99 ? '99+' : count}</span>
            ) : null}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-extrabold leading-tight text-[#111111] sm:text-[17px]">{title}</span>
            <span className="mt-0.5 block text-[12px] leading-snug text-[#666666] sm:text-[13px]">{sub}</span>
          </span>
          <ChevronRight className="absolute right-3 top-4 h-5 w-5 text-[#035C6C] transition group-hover:translate-x-0.5 sm:static" aria-hidden="true" />
        </Link>
      ))}
    </nav>
  );
}
