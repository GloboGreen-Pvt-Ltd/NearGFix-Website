'use client';

import { statusInfo } from '@/lib/buySellStatus';

/**
 * Status pill for Buy/Sell records, in the same style as the existing
 * workflow badges. `map` is one of the status maps in lib/buySellStatus.js.
 */
export default function StatusBadge({ map, status, className = '' }) {
  const { label, cls } = statusInfo(map, status);
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cls} ${className}`}>
      {label}
    </span>
  );
}
