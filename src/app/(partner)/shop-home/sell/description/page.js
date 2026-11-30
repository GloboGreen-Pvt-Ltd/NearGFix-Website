'use client';

/**
 * /shop-home/sell/description/ — Sell a Device, step 6: working condition and
 * description type, matching the Partner app's SellStepConditionScreen:
 *   Working            → Quick Device Check (screening → condition → functional)
 *                        → configuration → accessories → photos → price
 *   Dead / Unverified  → the check, physical condition and problems are skipped
 *                        (and cleared): configuration → accessories → photos → price
 * Detailed / Short is the description type (descriptionType DETAILED | SHORT);
 * as in the app it does not skip the Quick Device Check.
 */

import { useState } from 'react';
import { useRouter } from '@/lib/portalNavigation';
import { CheckCircle2, ChevronRight, ClipboardList, FileText, HelpCircle, Skull } from 'lucide-react';

import { cx } from '@/components/site/ui';
import { SellIntro, SellLoading, SellMissingDraft, SellShell } from '@/components/shop-dashboard/SellStep';
import { SELL_STEP_HREF } from '@/lib/sellFlow';
import { CLEARED_ASSESSMENT, descriptionError, saveSellDraft, skipsDeviceCheck, useSellDraft } from '@/lib/sellListing';

// Partner app WORKING segmented control (value → payload workingCondition).
const WORKING = [
  { key: 'WORKING', title: 'Working', sub: 'Fully functional', icon: CheckCircle2 },
  { key: 'DEAD', title: 'Dead', sub: 'Not working / for parts', icon: Skull },
  { key: 'UNVERIFIED', title: 'Unverified', sub: 'Not tested yet', icon: HelpCircle },
];

const OPTIONS = [
  { key: 'DETAILED', title: 'Detailed Description', sub: 'Recommended — the most complete listing for buyers.', icon: ClipboardList },
  { key: 'SHORT', title: 'Short Description', sub: 'A quicker listing with the essentials.', icon: FileText },
];

export default function DescriptionPage() {
  const router = useRouter();
  const draft = useSellDraft();
  const shell = { title: 'Choose Description', subtitle: draft?.model?.name };
  const [text, setText] = useState(null); // null = untouched (falls back to the draft)
  const [textErr, setTextErr] = useState('');

  if (draft === undefined) return <SellShell {...shell}><SellLoading /></SellShell>;
  if (!draft?.device) return <SellShell {...shell}><SellMissingDraft /></SellShell>;

  // Older drafts stored DEAD_SHORT as the description type.
  const working = draft.workingCondition || (draft.descriptionType === 'DEAD_SHORT' ? 'DEAD' : 'WORKING');
  const skip = skipsDeviceCheck(working);
  const steps = skip ? 4 : 7;

  function setWorking(key) {
    if (key === working) return;
    // Switching condition starts the assessment over, as in the app.
    saveSellDraft({ workingCondition: key, ...CLEARED_ASSESSMENT });
  }

  const desc = String(text ?? draft.deviceDescription ?? '');

  function pick(opt) {
    // Dead / Unverified: the app asks for a written description (Detailed 20–500, Short 10–150 chars).
    if (skip) {
      const err = descriptionError(desc, opt.key);
      if (err) {
        setTextErr(err);
        document.getElementById('device-description')?.focus();
        return;
      }
    }
    const changed = draft.descriptionType && draft.descriptionType !== opt.key;
    saveSellDraft({
      descriptionType: opt.key,
      workingCondition: working,
      deviceDescription: skip ? desc.trim() : null,
      ...(changed || skip ? CLEARED_ASSESSMENT : {}),
    });
    router.push(skip ? SELL_STEP_HREF.deviceConfig : SELL_STEP_HREF.screening);
  }

  return (
    <SellShell {...shell}>
      <SellIntro title="Is the device working?" caption="Dead or untested devices skip the Quick Device Check." />
      <div role="radiogroup" aria-label="Working condition" className="grid grid-cols-3 gap-2">
        {WORKING.map((w) => {
          const Icon = w.icon;
          const on = working === w.key;
          return (
            <button
              key={w.key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setWorking(w.key)}
              className={cx(
                'flex flex-col items-center rounded-[18px] border-[1.5px] bg-white p-3 text-center transition',
                on ? (w.key === 'WORKING' ? 'border-[#035C6C] bg-[#E5F3F5]' : 'border-[#D92D20] bg-[#FEF3F2]') : 'border-[#ECECEC] hover:border-[#D0D5DD]',
              )}
            >
              <Icon className={cx('h-5 w-5', w.key === 'WORKING' ? 'text-[#035C6C]' : 'text-[#D92D20]')} aria-hidden="true" />
              <span className="mt-1 text-[13.5px] font-extrabold text-[#111111]">{w.title}</span>
              <span className="text-[11.5px] leading-snug text-[#666666]">{w.sub}</span>
            </button>
          );
        })}
      </div>
      {skip ? (
        <div>
          <label htmlFor="device-description" className="block text-[13.5px] font-bold text-[#111111]">
            Describe the device
          </label>
          <p className="mb-2 mt-0.5 text-[12.5px] text-[#666666]">What works, what doesn’t and what’s missing. Detailed: 20–500 characters · Short: 10–150.</p>
          <textarea
            id="device-description"
            rows={4}
            maxLength={500}
            value={desc}
            onChange={(e) => { setText(e.target.value); setTextErr(''); }}
            aria-invalid={Boolean(textErr)}
            className="w-full rounded-2xl border-[1.5px] border-[#ECECEC] bg-white px-3.5 py-2.5 text-[14px] text-[#111111] outline-none focus:border-[#035C6C] focus:ring-4 focus:ring-[#035C6C]/10"
          />
          <p className={textErr ? 'mt-1 text-[12.5px] font-semibold text-[#B91C1C]' : 'mt-1 text-right text-[12px] text-[#98A2B3]'}>{textErr || `${desc.trim().length} / 500`}</p>
        </div>
      ) : null}
      <SellIntro title="How would you like to describe this device?" caption="More detail helps buyers trust the listing." />
      <div className="space-y-3">
        {OPTIONS.map((o) => {
          const Icon = o.icon;
          const current = draft.descriptionType === o.key;
          return (
            <button
              key={o.key}
              type="button"
              onClick={() => pick(o)}
              className={cx(
                'flex w-full items-center gap-3 rounded-[18px] border bg-white p-3.5 text-left transition hover:-translate-y-0.5',
                current ? 'border-[#035C6C]' : 'border-[#ECECEC] hover:border-[#D0D5DD]',
              )}
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#E5F3F5] text-[#035C6C]">
                <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-extrabold text-[#111111]">{o.title}</span>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-[#666666]">{o.sub}</span>
                <span className="mt-1.5 inline-block rounded-full bg-[#E5F3F5] px-2 py-0.5 text-[10.5px] font-bold text-[#024A57]">
                  {steps} steps{skip ? ' · no device check' : ''}
                </span>
              </span>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F3F3F3] text-[#111111]">
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </button>
          );
        })}
      </div>
    </SellShell>
  );
}
