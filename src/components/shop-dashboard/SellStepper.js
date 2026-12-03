'use client';

import { cx } from '@/components/site/ui';
import { useSellEmbed } from '@/components/shop-dashboard/SellStep';

const GREEN = '#01AC77';
const STEPS = ['Device', 'Details', 'Price', 'Publish'];

/** App Stepper with labels: numbered circles joined by a line, green up to the current step. */
export default function SellStepper({ step }) {
  // The one-page Add Listing draws its own section stepper.
  if (useSellEmbed()) return null;
  return (
    <ol className="mx-auto flex w-full max-w-[560px]" aria-label={`Step ${step} of ${STEPS.length}`}>
      {STEPS.map((label, i) => {
        const n = i + 1;
        const on = n <= step;
        return (
          <li key={label} className="relative flex flex-1 flex-col items-center">
            {i > 0 ? <span aria-hidden="true" className="absolute left-0 right-1/2 top-3 h-0.5" style={{ backgroundColor: on ? GREEN : '#E6EAEE' }} /> : null}
            {i < STEPS.length - 1 ? <span aria-hidden="true" className="absolute left-1/2 right-0 top-3 h-0.5" style={{ backgroundColor: n < step ? GREEN : '#E6EAEE' }} /> : null}
            <span className="relative z-10 flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] text-[11px] font-semibold" style={on ? { backgroundColor: GREEN, borderColor: GREEN, color: '#fff' } : { backgroundColor: '#fff', borderColor: '#C9CED6', color: '#6B7280' }}>{n}</span>
            <span className={cx('mt-1 text-[11px] sm:text-[12px]', on ? 'font-semibold text-pt-ink' : 'text-pt-muted')}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

