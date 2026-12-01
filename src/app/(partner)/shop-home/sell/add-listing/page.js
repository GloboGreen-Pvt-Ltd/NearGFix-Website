'use client';

/**
 * /shop-home/sell/add-listing/ — the sidebar's "Add Listing": category
 * selection straight away (Sell Home keeps its banners and listings). Each tile
 * starts the existing Sell a Device flow at brand selection (sellBrandHref).
 */

import { useEffect, useState } from 'react';
import { Headphones, Layers, Smartphone, Wrench } from 'lucide-react';

import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { SellIntro, SellLoading, SellShell, SellTile } from '@/components/shop-dashboard/SellStep';
import { fetchSellCategories, sellBrandHref, sortSellCategories } from '@/lib/sellFlow';
import { resolveMediaUrl } from '@/lib/deviceImage';

export default function AddListingPage() {
  const [cats, setCats] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchSellCategories()
      .then((list) => setCats(sortSellCategories(list || [])))
      .catch(() => setError('Could not load categories.'));
  }, []);

  return (
    <SellShell title="Add Listing" subtitle="Choose what you are selling">
      <SellIntro title="Select a category" caption="Pick the device category to start a new listing. Have many products? Use Bulk Listing." />
      {error ? <ErrorBanner message={error} /> : null}
      {cats === null && !error ? (
        <SellLoading />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {(cats || []).map((c) => (
            <SellTile key={c.code} href={sellBrandHref(c.code)} name={c.name || c.code} imageUrl={resolveMediaUrl(c.imageUrl || c.iconUrl) || null} fallbackIcon={Smartphone} />
          ))}
          <SellTile href="/shop-home/sell/accessory?type=SPARE_PART" name="Spare Part" fallbackIcon={Wrench} />
          <SellTile href="/shop-home/sell/accessory" name="Accessory" fallbackIcon={Headphones} />
          <SellTile href="/shop-home/sell/bulk" name="Bulk Listing" fallbackIcon={Layers} />
        </div>
      )}
    </SellShell>
  );
}
