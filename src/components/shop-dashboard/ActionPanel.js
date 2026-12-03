'use client';

import { allowedActions } from '@/lib/buySellStatus';

/**
 * Server-driven action buttons: renders only the actions listed in
 * `record.allowedActions` that also exist in `catalogue`, so the UI never
 * offers a step the server would refuse. Renders nothing when none apply.
 *
 * onAction(action) receives { key, label, ...catalogueEntry }.
 */
export default function ActionPanel({ record, catalogue, onAction, busyKey = null, className = '' }) {
  const actions = allowedActions(record, catalogue);
  if (!actions.length) return null;
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {actions.map((a, i) => (
        <button
          key={a.key}
          type="button"
          disabled={Boolean(busyKey)}
          onClick={() => onAction?.(a)}
          className={
            i === 0
              ? 'rounded-lg bg-[#035C6C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#024A57] disabled:opacity-60'
              : 'rounded-lg border border-[#035C6C] px-4 py-2 text-sm font-semibold text-[#035C6C] hover:bg-[#E5F3F5] disabled:opacity-60'
          }
        >
          {busyKey === a.key ? 'Please wait…' : a.label}
        </button>
      ))}
    </div>
  );
}
