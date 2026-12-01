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
    <nav aria-label="Sell quick actions" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map(({ href, title, sub, Icon, bg, ring, fg, count, badge }) => (
        <Link key={title} href={href} style={{ backgroundColor: bg, borderColor: ring }} className="relative flex min-w-0 items-center gap-3 rounded-[18px] border p-3 transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#035C6C]">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white" style={{ color: fg }}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-[14px] font-extrabold leading-tight text-[#111111]">{title}</span>
            <span className="block text-[11.5px] leading-tight text-[#666666]">{sub}</span>
          </span>
          {count ? (
            <span className="absolute right-2 top-2 min-w-[20px] rounded-full px-1.5 text-center text-[11px] font-bold leading-5 text-white" style={{ backgroundColor: badge }} aria-label={`${count} ${title}`}>{count > 99 ? '99+' : count}</span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
