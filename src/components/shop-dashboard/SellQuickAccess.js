'use client';

/**
 * Sell Home quick access — compact tiles to the implemented Sell pages.
 * Buyer Orders also covers home-delivery management (assign / track / return).
 */

import Link from '@/components/PortalLink';
import { ClipboardList, Layers, ListChecks, MessageSquare, PlusCircle, Truck } from 'lucide-react';

const TILES = [
  { href: '/shop-home/sell/add-listing', label: 'Add Listing', sub: 'List a device', icon: PlusCircle },
  { href: '/shop-home/sell/my-listings', label: 'My Listings', sub: 'Manage listings', icon: ListChecks },
  { href: '/shop-home/sell/bulk', label: 'Bulk Listing', sub: 'Many at once', icon: Layers },
  { href: '/shop-home/sell/enquiries', label: 'Buyer Enquiries', sub: 'Offers & deals', icon: MessageSquare },
  { href: '/shop-home/sell/orders', label: 'Buyer Orders', sub: 'Confirm & hand over', icon: ClipboardList },
  { href: '/shop-home/sell/orders?tab=PROGRESS', label: 'Deliveries', sub: 'Assign & track', icon: Truck },
];

export default function SellQuickAccess() {
  return (
    <nav aria-label="Sell quick access" className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
      {TILES.map((t) => {
        const Icon = t.icon;
        return (
          <Link
            key={t.label}
            href={t.href}
            className="flex flex-col items-center rounded-[18px] border border-[#ECECEC] bg-white px-2 py-3 text-center transition hover:-translate-y-0.5 hover:border-[#035C6C]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#035C6C]"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E5F3F5] text-[#035C6C]">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="mt-1.5 text-[13px] font-extrabold leading-tight text-[#111111]">{t.label}</span>
            <span className="text-[11.5px] leading-tight text-[#666666]">{t.sub}</span>
          </Link>
        );
      })}
    </nav>
  );
}
