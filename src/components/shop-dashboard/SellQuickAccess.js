'use client';

/**
 * Sell Home quick actions — the Partner App OwnerSellHubScreen cards (same
 * titles, subtitles, colours and counters). Counts are live: My Listings =
 * active listings, Orders = all buyer orders, Assign Pickup = home deliveries
 * in the assign pipeline (app SellBuyAssignList "All"). Unknown counts show none.
 */

import { useEffect, useState } from 'react';
import Link from '@/components/PortalLink';
import { CirclePlus, LayoutList, ShoppingBag, Truck } from 'lucide-react';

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
    <nav aria-label="Sell quick actions" className="grid grid-cols-4 gap-2 sm:gap-4">
      {cards.map(({ href, title, Icon, count }) => (
        <Link key={title} href={href} aria-label={count ? `${title}, ${count}` : title} className="group flex min-w-0 flex-col items-center rounded-2xl py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#035C6C]">
          <span className="relative">
            <span className="flex h-[52px] w-[52px] items-center justify-center rounded-full border-[3px] border-white bg-[#FAFBFD] text-[#17191B] shadow-[0_3px_7px_rgba(3,92,108,0.12)] transition group-hover:text-[#035C6C] sm:h-[68px] sm:w-[68px] lg:h-[80px] lg:w-[80px]">
              <Icon className="h-5 w-5 sm:h-7 sm:w-7 lg:h-8 lg:w-8" strokeWidth={1.8} aria-hidden="true" />
            </span>
            {count ? (
              <span className="absolute -right-2 -top-1 min-w-[20px] rounded-full border-[1.5px] border-white bg-[#EF4444] px-1.5 text-center text-[10px] font-extrabold leading-[17px] text-white sm:min-w-[26px] sm:text-[12.5px] sm:leading-[22px]">{count > 99 ? '99+' : count}</span>
            ) : null}
          </span>
          <span className="mt-2 w-full truncate text-center text-[11.5px] font-bold text-[#111111] sm:text-[15px] lg:text-[17px]">{title}</span>
        </Link>
      ))}
    </nav>
  );
}
