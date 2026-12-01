/** Compact live counter cards for Buy list pages (reference stat strip). Clicking one selects its tab. */
import { cx } from '@/components/site/ui';

const TONE = {
  teal: 'bg-[#E5F3F5] text-[#035C6C]',
  amber: 'bg-[#FFF6E6] text-[#B54708]',
  green: 'bg-[#E6F7F0] text-[#01AC77]',
  red: 'bg-[#FEF3F2] text-[#D92D20]',
  grey: 'bg-[#F3F4F6] text-[#475467]',
};

export default function BuyStatCards({ items, active, onPick }) {
  return (
    <div className={cx('grid grid-cols-2 gap-3 sm:grid-cols-3', items.length > 4 ? 'xl:grid-cols-5' : 'lg:grid-cols-4')}>
      {items.map(({ key, label, value, Icon, tone = 'teal' }) => (
        <button key={key} type="button" onClick={onPick ? () => onPick(key) : undefined} disabled={!onPick} aria-pressed={active === key}
          className={cx('flex items-center gap-3 rounded-xl border bg-white p-3 text-left transition', active === key ? 'border-[#035C6C] bg-[#F5FAFB]' : 'border-[#E5E7EB]', onPick && 'hover:border-[#035C6C]')}>
          <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', TONE[tone])}><Icon className="h-5 w-5" aria-hidden="true" /></span>
          <span className="min-w-0"><span className="block truncate text-[12.5px] text-[#475467]">{label}</span><span className="block text-[20px] font-extrabold leading-tight text-[#111111]">{value ?? '…'}</span></span>
        </button>
      ))}
    </div>
  );
}
