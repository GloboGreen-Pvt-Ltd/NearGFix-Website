/** Compact live counter cards for Buy list pages (reference stat strip). Clicking one selects its tab. */
import { cx } from '@/components/site/ui';

const TONE = {
  teal: 'bg-pt-tint text-pt-primary',
  amber: 'bg-pt-warning-bg text-pt-warning',
  green: 'bg-pt-success-bg text-pt-success',
  red: 'bg-pt-error-bg text-pt-error',
  grey: 'bg-[#F3F4F6] text-pt-muted',
};

export default function BuyStatCards({ items, active, onPick }) {
  return (
    <div className={cx('grid grid-cols-2 gap-3 sm:grid-cols-3', items.length > 4 ? 'xl:grid-cols-5' : 'lg:grid-cols-4')}>
      {items.map(({ key, label, value, Icon, tone = 'teal' }) => (
        <button key={key} type="button" onClick={onPick ? () => onPick(key) : undefined} disabled={!onPick} aria-pressed={active === key}
          className={cx('flex items-center gap-3 rounded-xl border bg-white p-3 text-left transition', active === key ? 'border-pt-primary bg-[#F5FAFB]' : 'border-pt-line', onPick && 'hover:border-pt-primary')}>
          <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', TONE[tone])}><Icon className="h-5 w-5" aria-hidden="true" /></span>
          <span className="min-w-0"><span className="block truncate text-pt-meta text-pt-muted">{label}</span><span className="block text-pt-section font-semibold leading-tight text-pt-ink">{value ?? '…'}</span></span>
        </button>
      ))}
    </div>
  );
}
