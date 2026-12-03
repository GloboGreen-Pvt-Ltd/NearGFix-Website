'use client';

/**
 * /shop-home/sell/condition/ — Partner App SellStepConditionScreen
 * ("Condition & Description") on one page, in the app's order:
 *   Item Condition (Working / Dead / Unverified) · Condition Type · IMEI / Serial
 *   · Description (Detailed / Short) · Quick Device Check · Physical Condition
 *   · Functional or Physical Problems · Missing or Damaged Parts
 *   · Do you have the following? (accessories) · Warranty Information
 * Questions, condition groups and issues are the live master lists
 * (/master/screening-questions, /master/condition-groups, /master/functional-issues),
 * with the app's built-ins when a list is empty. Photos (3–10) and an optional
 * video are on this screen too, as in the app. Next → Price.
 */

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CircleCheck, CircleHelp, ImagePlus, Loader2, Plus, Power, X } from 'lucide-react';

import { cx } from '@/components/site/ui';
import { SellButton, SellFooter, SellLoading, SellMissingDraft, SellShell, useSellEmbed, useSellGo } from '@/components/shop-dashboard/SellStep';
import SellStepper from '@/components/shop-dashboard/SellStepper';
import ConditionArt, { artFor, conditionArtFor } from '@/components/shop-dashboard/ConditionArt';
import SellVideoPicker from '@/components/shop-dashboard/SellVideoPicker';
import { notifyError } from '@/lib/toast';
import { SELL_STEP_HREF, fetchConditionGroups, fetchFunctionalIssues, fetchScreeningQuestions } from '@/lib/sellFlow';
import { draftCategoryCode, draftPhotoList, saveSellDraft, uploadSellPhoto, useSellDraft } from '@/lib/sellListing';
import { ITEM_CONDITIONS } from '@/lib/sellAccessory';

const WIDE = 'max-w-3xl'; // the app's single column, centred in the content area
const MIN_PHOTOS = 3; // app minPhotos(DEVICE)
const MAX_PHOTOS = 10;
const WORKING = [
  { value: 'WORKING', label: 'Working', sub: 'Fully functional', Icon: CircleCheck },
  { value: 'DEAD', label: 'Dead', sub: 'Not working / for parts', Icon: Power },
  { value: 'UNVERIFIED', label: 'Unverified', sub: 'Not tested yet', Icon: CircleHelp },
];
const ACCESSORY_SETS = {
  mobile: ['Original Box', 'Charging Cable', 'Adapter', 'Bill / Invoice'],
  laptop: ['Original Box', 'Charger', 'Laptop Bag', 'Bill / Invoice'],
  tablet: ['Original Box', 'Charging Cable', 'Adapter', 'Stylus / Pen', 'Bill / Invoice'],
  watch: ['Original Box', 'Charging Cable', 'Extra Strap', 'Bill / Invoice'],
  audio: ['Original Box', 'Charging Case', 'Charging Cable', 'Bill / Invoice'],
};
const WARRANTY = [
  { id: 'NONE', label: 'No warranty' },
  { id: 'MANUFACTURER', label: 'Manufacturer Warranty' },
  { id: 'SHOP', label: 'Shop Warranty' },
];
const DESC_LIMIT = { DETAILED: 500, SHORT: 150 };
const DESC_MIN = { DETAILED: 20, SHORT: 10 };
// App built-ins, used only when the master list is empty.
const FALLBACK_QUESTIONS = [
  { id: 'w1', question: 'Is your phone working properly?', options: ['Yes', 'No'] },
  { id: 'w2', question: 'Is your touchscreen working properly?', options: ['Yes', 'No'] },
  { id: 'w3', question: "Is your phone's display original?", options: ['Yes', 'No'] },
  { id: 'w4', question: 'Is your phone have a valid warranty?', options: ['Yes', 'No'] },
];
const FALLBACK_GROUPS = [
  { id: 'SCREEN_VISIBLE', code: 'SCREEN_VISIBLE', name: 'Screen Condition on your Device', options: ['No Damage', 'Minor Spot or patches', 'Major Spot or patches', 'Discoloration'] },
  { id: 'TOUCH_GLASS', code: 'TOUCH_GLASS', name: 'Touch Glass Condition on your device', options: ['No Damage', '1 or 2 Minor Scratches', 'Heavy Scratches', 'TouchGlass Broken'] },
  { id: 'BACK_PANEL', code: 'BACK_PANEL', name: 'Back Panel Condition on your Device', options: ['No Damage', '1 or 2 Minor Scratches', 'Heavy Scratches or deep scratches', 'Back Panel Broken'] },
  { id: 'SIDE_PANEL', code: 'SIDE_PANEL', name: 'Side and Center Panel Condition on your device', options: ['No defects', 'Minor dent or scratches', 'Major dent or heavy scratches', 'Center panel broken or cracked or bend'] },
];

const familyOf = (code, name) => {
  const t = `${code || ''} ${name || ''}`.toLowerCase();
  if (/laptop|notebook|macbook/.test(t)) return 'laptop';
  if (/tab|ipad/.test(t)) return 'tablet';
  if (/watch/.test(t)) return 'watch';
  if (/audio|ear|head|bud|speaker/.test(t)) return 'audio';
  return 'mobile';
};
const uniq = (arr) => [...new Set(arr.filter(Boolean))];
const groupOptions = (g) => {
  const f = Array.isArray(g.fetchedOptions) && g.fetchedOptions.length ? g.fetchedOptions.map((o) => ({ id: o.id, label: o.label })) : (g.options || []).map((label, i) => ({ id: `${g.id}-${i}`, label }));
  const seen = new Set();
  return f.filter((o) => o.label && !seen.has(o.label) && seen.add(o.label));
};
/** DD/MM/YYYY → Date (null when invalid). */
function parseDmy(s) {
  const m = String(s || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return d.getDate() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 ? d : null;
}
const maskDate = (t) => { const d = String(t || '').replace(/\D/g, '').slice(0, 8); return [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)].filter(Boolean).join('/'); };
const showDate = (v) => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v || ''); };

const seg = (on) => cx('inline-flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-xl border px-2 text-[13px] font-semibold transition', on ? 'border-pt-primary bg-pt-primary text-white' : 'border-pt-line bg-white text-pt-ink hover:border-pt-primary/40');
const chip = (on, danger) => cx('rounded-xl border-[1.5px] px-4 py-2 text-[13.5px] font-semibold transition', on ? (danger ? 'border-pt-error bg-pt-error-bg text-pt-error' : 'border-pt-primary bg-pt-tint text-pt-primary') : 'border-pt-line bg-white text-pt-ink hover:border-pt-primary/40');

function Section({ id, title, sub, error, required, children }) {
  return (
    <section id={id} className="scroll-mt-24 rounded-xl border border-pt-line bg-white p-4 sm:p-5">
      <h2 className="text-pt-sub text-pt-ink">{title}{required ? <span className="text-pt-error"> *</span> : null}</h2>
      {sub ? <p className="mt-0.5 text-[12.5px] text-pt-muted">{sub}</p> : null}
      <div className="mt-3">{children}</div>
      {error ? <p className="mt-2 text-[12px] font-semibold text-pt-error">{error}</p> : null}
    </section>
  );
}
const Label = ({ children, required }) => <p className="mb-2 text-[13.5px] font-bold text-pt-ink">{children} {required ? <span className="text-pt-error">*</span> : null}</p>;

/** App ArtCard: the condition / accessory drawing on top, the label strip below, a tick when selected. */
function CheckCard({ label, kind, on, onClick, danger }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={onClick} className={cx('relative flex flex-col overflow-hidden rounded-xl bg-white text-left transition', on ? (danger ? 'border-[1.6px] border-pt-error' : 'border-[1.6px] border-pt-primary') : 'border border-pt-line hover:border-pt-primary/40')}>
      <span className={cx('flex items-center justify-center pb-2 pt-3', on ? (danger ? 'bg-pt-error-bg' : 'bg-[#E9F7F2]') : 'bg-white')}>
        <ConditionArt kind={kind} size={56} />
      </span>
      <span className="flex min-h-[42px] items-center justify-center bg-[#F7F8FA] px-1.5 py-1.5 text-center text-[11.5px] font-bold leading-snug text-pt-ink">{label}</span>
      {on ? <span className={cx('absolute right-1.5 top-1.5 flex h-[18px] w-[18px] items-center justify-center rounded-full', danger ? 'bg-pt-error' : 'bg-pt-primary')}><Check className="h-3 w-3 text-white" strokeWidth={3} /></span> : null}
    </button>
  );
}

export default function ConditionPage() {
  const go = useSellGo();
  const embed = useSellEmbed();
  const embedded = Boolean(embed);
  const draft = useSellDraft();
  const ready = Boolean(draft?.model);
  const categoryId = draft?.category?.id || null;
  const code = draft ? draftCategoryCode(draft) : '';
  const family = familyOf(code, draft?.category?.name);
  const isMobile = family === 'mobile';

  const [c, setC] = useState(null);
  const [questions, setQuestions] = useState(null);
  const [groups, setGroups] = useState(null);
  const [issueList, setIssueList] = useState([]);
  const [showErr, setShowErr] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [openPick, setOpenPick] = useState({}); // app: physical groups reopened with Change
  const set = (v) => setC((x) => ({ ...x, ...v }));

  // Coming back keeps what was entered (draft = the app's sellDraftStore).
  useEffect(() => {
    if (!ready || c) return;
    setC({
      working: draft.workingCondition || null,
      itemCondition: draft.itemCondition || null,
      imei: draft.device?.imei || '',
      descriptionMode: draft.descriptionType === 'SHORT' || draft.descriptionType === 'DEAD_SHORT' ? 'SHORT' : 'DETAILED',
      description: draft.deviceDescription || '',
      answers: Object.fromEntries((draft.screeningAnswers || []).map((a) => [a.questionId, a.answer])),
      picks: Object.fromEntries((draft.conditions || []).map((x) => [x.groupCode, x.optionId])),
      issues: (draft.issues || []).map((i) => i.name || i.issueId).filter(Boolean),
      missingParts: draft.missingParts || '',
      accessories: (draft.accessories || []).map((a) => a.label || a.accessoryCode),
      accessoriesOther: draft.accessoriesOther || '',
      warrantyType: ['NONE', 'MANUFACTURER', 'SHOP'].includes(draft.warranty) ? draft.warranty : 'NONE',
      warrantyValidTill: showDate(draft.warrantyValidTill),
      photos: draftPhotoList(draft),
      videoUrl: draft.videoUrl || null,
    });
  }, [ready, draft, c]);

  // Uploads are saved to the draft at once (app sellDraftStore), so leaving the page keeps them.
  const photosKey = c ? c.photos.join('|') : null;
  const videoUrl = c?.videoUrl || null;
  useEffect(() => {
    if (photosKey !== null) saveSellDraft({ photos: photosKey ? photosKey.split('|') : [], videoUrl });
  }, [photosKey, videoUrl]);

  const flow = c?.working === 'DEAD' ? 'DEAD' : 'WORKING';
  const deadFlow = c?.working === 'DEAD' || c?.working === 'UNVERIFIED';

  useEffect(() => {
    if (!ready) return undefined;
    let alive = true;
    setQuestions(null);
    fetchScreeningQuestions(flow, categoryId)
      .then((l) => alive && setQuestions(l?.length ? l : flow === 'WORKING' ? FALLBACK_QUESTIONS : []))
      .catch(() => alive && setQuestions(flow === 'WORKING' ? FALLBACK_QUESTIONS : []));
    return () => { alive = false; };
  }, [ready, flow, categoryId]);
  useEffect(() => {
    if (!ready) return undefined;
    let alive = true;
    fetchConditionGroups(categoryId)
      .then((l) => alive && setGroups((l?.length ? l : FALLBACK_GROUPS).map((g) => ({ ...g, opts: groupOptions(g) })).filter((g) => g.opts.length)))
      .catch(() => alive && setGroups(FALLBACK_GROUPS.map((g) => ({ ...g, opts: groupOptions(g) }))));
    fetchFunctionalIssues(categoryId)
      .then((rows) => alive && setIssueList((rows || []).filter((r) => r?.name && r.isActive !== false)))
      .catch(() => alive && setIssueList([]));
    return () => { alive = false; };
  }, [ready, categoryId]);

  const errors = useMemo(() => {
    if (!c) return {};
    const e = {};
    if (!c.working) e.working = 'Select the item condition';
    if (!c.itemCondition) e.itemCondition = 'Select the condition type';
    const imei = c.imei.trim();
    if (imei && isMobile && !/^\d{15}$/.test(imei)) e.imei = 'IMEI must be 15 digits';
    else if (imei && !isMobile && !/^[A-Za-z0-9-]{4,30}$/.test(imei)) e.imei = 'Serial number: 4-30 letters or digits';
    const len = c.description.trim().length;
    // App: Description shows only for Dead / Unverified (showDescription).
    if (deadFlow && len < DESC_MIN[c.descriptionMode]) e.description = `Write at least ${DESC_MIN[c.descriptionMode]} characters`;
    if (!deadFlow && (questions || []).some((q) => !c.answers[q.id])) e.screening = 'Answer every device check question';
    if (!deadFlow && (groups || []).some((g) => !c.picks[g.code])) e.physical = 'Pick the condition for every part';
    if ((c.photos || []).length < MIN_PHOTOS) e.photos = `Add at least ${MIN_PHOTOS} photos`;
    if (c.warrantyType !== 'NONE') {
      const d = parseDmy(c.warrantyValidTill);
      if (!d) e.warranty = 'Enter the warranty end date, e.g. 12/10/2026';
      else if (d < new Date(new Date().toDateString())) e.warranty = 'This warranty has already ended';
    }
    return e;
  }, [c, isMobile, deadFlow, questions, groups]);

  const shell = { title: 'Condition & Description', subtitle: 'Step 2 of 3 • Condition, info & photos', width: WIDE };
  if (draft === undefined || (ready && !c)) return <SellShell {...shell}><SellLoading /></SellShell>;
  if (!ready) return <SellShell {...shell}><SellMissingDraft /></SellShell>;

  const firstErr = Object.values(errors)[0];
  const e = showErr ? errors : {};

  function next() {
    setShowErr(true);
    if (uploading) return;
    if (firstErr) {
      const where = { working: 'sec-item', itemCondition: 'sec-item', imei: 'sec-item', description: 'sec-description', screening: 'sec-screening', physical: 'sec-physical', photos: 'sec-photos', warranty: 'sec-warranty' };
      const key = Object.keys(errors)[0];
      document.getElementById(where[key])?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const d = parseDmy(c.warrantyValidTill);
    const accessories = uniq([...c.accessories, c.accessoriesOther.trim()]);
    const issues = deadFlow ? [] : issueList.filter((i) => c.issues.includes(i.name)).map((i) => ({ issueId: i.id, name: i.name }));
    saveSellDraft({
      workingCondition: c.working,
      itemCondition: c.itemCondition,
      device: { ...draft.device, imei: c.imei.trim() || null },
      descriptionType: c.descriptionMode,
      deviceDescription: deadFlow ? c.description.trim() : '',
      screeningAnswers: deadFlow ? [] : (questions || []).map((q) => ({ questionId: q.id, answer: c.answers[q.id], question: q.question })),
      conditions: deadFlow ? [] : (groups || []).map((g) => { const o = g.opts.find((x) => String(x.id) === String(c.picks[g.code])); return { groupCode: g.code, groupName: g.name, optionId: o?.id, optionLabel: o?.label }; }),
      issues,
      missingParts: c.missingParts.trim() || null,
      accessories: accessories.map((a) => ({ accessoryCode: a, label: a })),
      accessoriesOther: c.accessoriesOther,
      warranty: c.warrantyType,
      warrantyLabel: WARRANTY.find((w) => w.id === c.warrantyType)?.label || null,
      photos: c.photos,
      videoUrl: c.videoUrl || null,
      warrantyValidTill: c.warrantyType !== 'NONE' && d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : null,
    });
    go(SELL_STEP_HREF.publish);
  }

  async function addPhotos(files) {
    setUploading(true);
    try {
      for (const f of Array.from(files || []).slice(0, MAX_PHOTOS - c.photos.length)) {
        const url = await uploadSellPhoto(f, 'sell');
        if (url) setC((x) => ({ ...x, photos: [...x.photos, url].slice(0, MAX_PHOTOS) }));
      }
    } catch (err) {
      notifyError(err?.message || 'Upload failed. Try again.');
    } finally {
      setUploading(false);
    }
  }
  const makeCover = (u) => setC((x) => ({ ...x, photos: [u, ...x.photos.filter((y) => y !== u)] }));

  const toggle = (key, v) => setC((x) => ({ ...x, [key]: x[key].includes(v) ? x[key].filter((y) => y !== v) : [...x[key], v] }));
  const limit = DESC_LIMIT[c.descriptionMode];
  const input = 'w-full rounded-xl border-[1.5px] border-pt-line bg-white px-3.5 py-2.5 text-[14.5px] font-semibold text-pt-ink outline-none focus:border-pt-primary';

  return (
    <SellShell
      {...shell}
      footer={
        <SellFooter width={WIDE} caption={uploading ? 'Uploading…' : showErr && firstErr ? firstErr : embed?.stepOf ? `Step ${embed.stepOf('condition')} of ${embed.total}` : null}>
          {embed?.onPrev ? <SellButton variant="outline" onClick={() => embed.onPrev('condition')}><ArrowLeft className="h-5 w-5" aria-hidden="true" />Back</SellButton> : null}
          <SellButton onClick={next} disabled={uploading} icon={ArrowRight}>{embedded ? 'Continue' : 'Next'}</SellButton>
        </SellFooter>
      }
    >
      <SellStepper step={2} />
      <div className={cx('grid items-start gap-4', embedded ? 'lg:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,0.9fr)]' : 'lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]')}>
      <div className="space-y-4">
      <Section id="sec-item" title="Item Condition" required error={e.working}>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Item Condition">
          {WORKING.map(({ value, label, sub, Icon }) => {
            const on = c.working === value;
            return (
              <button key={value} type="button" role="radio" aria-checked={on} title={sub} onClick={() => set({ working: value })} className={seg(on)}>
                {on ? <Check className="h-4 w-4 shrink-0" strokeWidth={3} aria-hidden="true" /> : <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
        <div className={cx('mt-4 grid gap-4 border-t border-pt-line pt-4', !embedded && 'md:grid-cols-2')}>
          <div>
            <Label required>Condition Type</Label>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Condition Type">
              {ITEM_CONDITIONS.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={c.itemCondition === v} onClick={() => set({ itemCondition: v })} className={seg(c.itemCondition === v)}><span className="truncate">{l}</span></button>)}
            </div>
            {e.itemCondition ? <p className="mt-1 text-[12px] font-semibold text-pt-error">{e.itemCondition}</p> : null}
          </div>
          <div>
            <Label>{isMobile ? 'IMEI Number' : 'Serial Number'} <span className="font-medium text-pt-muted">(Optional)</span></Label>
            <input className={input} inputMode={isMobile ? 'numeric' : 'text'} maxLength={isMobile ? 15 : 30} placeholder={isMobile ? '15-digit IMEI (dial *#06#)' : 'Serial number on the device label'} value={c.imei} onChange={(ev) => set({ imei: isMobile ? ev.target.value.replace(/\D/g, '') : ev.target.value })} />
            {e.imei ? <p className="mt-1 text-[12px] font-semibold text-pt-error">{e.imei}</p> : null}
          </div>
        </div>
      </Section>

      {deadFlow ? (
      <Section id="sec-description" title="Description" required error={e.description}>
        <div className="mb-2 flex gap-2" role="radiogroup" aria-label="Description type">
          {[['DETAILED', 'Detailed (Recommended)'], ['SHORT', 'Short']].map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={c.descriptionMode === v} onClick={() => set({ descriptionMode: v, description: c.description.slice(0, DESC_LIMIT[v]) })} className={chip(c.descriptionMode === v)}>{l}</button>)}
        </div>
        <textarea className={cx(input, 'min-h-[110px] font-medium')} maxLength={limit} placeholder={c.descriptionMode === 'SHORT' ? 'A line or two about the device' : 'Describe the condition, usage, repairs and anything a buyer should know'} value={c.description} onChange={(ev) => set({ description: ev.target.value })} />
        <p className="mt-1 text-right text-[11.5px] text-pt-muted">{c.description.length}/{limit}</p>
      </Section>
      ) : null}

      {!deadFlow ? (
        <>
          <Section id="sec-screening" title="Quick Device Check" required sub="Answer each question about the device's current condition" error={e.screening}>
            {questions === null ? <SellLoading /> : (
              <div className={cx('grid gap-2', !embedded && 'xl:grid-cols-2')}>
                {questions.map((q) => (
                  <div key={q.id} className="flex items-center gap-3 rounded-lg border border-pt-line px-3 py-2">
                    <p className="min-w-0 flex-1 text-pt-body text-pt-ink">{q.question}</p>
                    <div className="flex shrink-0 gap-0.5 rounded-lg border border-pt-line p-0.5" role="radiogroup" aria-label={q.question}>
                      {uniq(Array.isArray(q.options) && q.options.length ? q.options : ['Yes', 'No']).map((o) => <button key={o} type="button" role="radio" aria-checked={c.answers[q.id] === o} onClick={() => setC((x) => ({ ...x, answers: { ...x.answers, [q.id]: o } }))} className={cx('h-8 min-w-[48px] rounded-md px-2.5 text-pt-label font-medium transition', c.answers[q.id] === o ? 'bg-pt-primary font-semibold text-white' : 'bg-white text-pt-ink hover:bg-pt-page')}>{o}</button>)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>
        </>
      ) : null}
      </div>
      <div className="space-y-4">

      {!deadFlow && issueList.length ? (
        <Section title="Functional or Physical Problems" sub="Select every problem the device has" error={e.issues}>
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
            {issueList.map((i) => <CheckCard key={i.id} label={i.name} kind={artFor(i.name)} danger on={c.issues.includes(i.name)} onClick={() => toggle('issues', i.name)} />)}
          </div>
        </Section>
      ) : null}

      <Section title="Missing or Damaged Parts (Optional)">
        <input className={input} maxLength={160} placeholder="e.g. Back glass cracked, SIM tray missing" value={c.missingParts} onChange={(ev) => set({ missingParts: ev.target.value })} />
      </Section>

      <Section title="Do you have the following?" sub="Select the accessories included with the device">
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
          {ACCESSORY_SETS[family].map((a) => <CheckCard key={a} label={a} kind={artFor(a)} on={c.accessories.includes(a)} onClick={() => toggle('accessories', a)} />)}
        </div>
        <input className={cx(input, 'mt-3')} maxLength={80} placeholder="Other (specify)" value={c.accessoriesOther} onChange={(ev) => set({ accessoriesOther: ev.target.value })} />
      </Section>

      {!deadFlow ? (
        <Section id="sec-physical" title="Physical Condition" required sub="Pick the option that best matches each part of the device" error={e.physical}>
          {groups === null ? <SellLoading /> : (
            <div className="space-y-2.5">
              {groups.map((g) => (
                <label key={g.code} className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 text-pt-body font-medium text-pt-ink">{g.name}</span>
                  <select value={c.picks[g.code] != null ? String(c.picks[g.code]) : ''} aria-label={g.name}
                    onChange={(ev) => { const v = ev.target.value; setC((x) => { const picks = { ...x.picks }; if (!v) delete picks[g.code]; else picks[g.code] = g.opts.find((o) => String(o.id) === v)?.id ?? v; return { ...x, picks }; }); }}
                    className={cx('h-10 w-[55%] max-w-[300px] rounded-lg border bg-white px-3 text-pt-body text-pt-ink outline-none focus:border-pt-primary', c.picks[g.code] != null ? 'border-pt-line' : 'border-pt-line text-pt-muted')}>
                    <option value="">Select…</option>
                    {g.opts.map((o) => <option key={o.id} value={String(o.id)}>{o.label}</option>)}
                  </select>
                </label>
              ))}
            </div>
          )}
        </Section>
      ) : null}
      </div>
      <div className={cx('space-y-4 lg:col-span-2', embedded && 'xl:col-span-1')}>
      <Section id="sec-warranty" title="Warranty Information" error={e.warranty}>
        <div className="grid gap-4">
          <div>
            <Label>Warranty</Label>
            <select className={input} value={c.warrantyType} onChange={(ev) => set({ warrantyType: ev.target.value })} aria-label="Select warranty">
              {WARRANTY.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
            </select>
          </div>
          {c.warrantyType !== 'NONE' ? (
            <div>
              <Label required>Valid Till</Label>
              <input className={input} inputMode="numeric" placeholder="DD/MM/YYYY" value={c.warrantyValidTill} onChange={(ev) => set({ warrantyValidTill: maskDate(ev.target.value) })} />
            </div>
          ) : null}
        </div>
      </Section>

      <Section id="sec-photos" title="Photos" required sub="Camera or gallery · tap a photo to set it as cover, or remove it" error={e.photos}>
        <div className="mb-2 flex items-center justify-between text-[13px] font-bold text-pt-ink">
          <span>Photos <span className="font-medium text-pt-muted">(Min. {MIN_PHOTOS}, Max. {MAX_PHOTOS})</span></span>
          <span className="text-pt-muted">{c.photos.length}/{MAX_PHOTOS}</span>
        </div>
        {c.photos.length === 0 ? (
          <label className={cx('flex flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed border-pt-primary/60 bg-pt-tint px-3 py-6 text-center', uploading ? 'cursor-wait' : 'cursor-pointer')}>
            {uploading ? <Loader2 className="h-8 w-8 animate-spin text-pt-primary" aria-hidden="true" /> : <ImagePlus className="h-8 w-8 text-pt-primary" aria-hidden="true" />}
            <span className="text-[15px] font-semibold text-pt-primary">Add Photos</span>
            <span className="text-[12px] text-pt-muted">Click to upload · JPG, PNG, WebP</span>
            <input type="file" accept="image/*" multiple className="sr-only" disabled={uploading} onChange={(ev) => { addPhotos(ev.target.files); ev.target.value = ''; }} />
          </label>
        ) : (
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
          {c.photos.map((u, i) => (
            <div key={u} className="relative aspect-square overflow-hidden rounded-xl border border-pt-line">
              <button type="button" onClick={() => makeCover(u)} aria-label={i === 0 ? 'Cover photo' : 'Make this photo the cover'} className="h-full w-full">
                {/* eslint-disable-next-line @next/next/no-img-element -- uploaded photo URL. */}
                <img src={u} alt="" className="h-full w-full object-cover" />
              </button>
              {i === 0 ? <span className="absolute bottom-1.5 left-1.5 rounded-md bg-pt-success px-1.5 text-[10.5px] font-bold text-white">COVER</span> : null}
              <button type="button" aria-label="Remove photo" onClick={() => setC((x) => ({ ...x, photos: x.photos.filter((y) => y !== u) }))} className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1"><X className="h-3.5 w-3.5 text-white" /></button>
            </div>
          ))}
          {c.photos.length < MAX_PHOTOS ? (
            <label className={cx('flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed border-pt-success bg-[#F3FBF8] text-[12.5px] font-bold text-pt-success', uploading ? 'cursor-wait' : 'cursor-pointer')}>
              {uploading ? <Loader2 className="h-7 w-7 animate-spin" /> : <Plus className="h-7 w-7" />}
              Add More
              <input type="file" accept="image/*" multiple className="sr-only" disabled={uploading} onChange={(ev) => { addPhotos(ev.target.files); ev.target.value = ''; }} />
            </label>
          ) : null}
        </div>
        )}
        <p className="mt-2 text-[11.5px] text-pt-muted">Front, back, sides and any damage help buyers decide.</p>
        {c.photos.length > 1 ? (
          // App "Cover Image": pick which photo buyers see first (shown with 2+ photos).
          <div className="mt-4">
            <p className="text-[14.5px] font-bold text-pt-ink">Cover Image</p>
            <p className="mb-2 mt-0.5 text-[12.5px] text-pt-muted">Shown first in search and on your listing</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cover Image">
              {c.photos.map((u, i) => (
                <button key={u} type="button" role="radio" aria-checked={i === 0} aria-label={i === 0 ? 'Current cover' : `Use photo ${i + 1} as cover`} onClick={() => makeCover(u)} className="h-[60px] w-[60px] overflow-hidden rounded-[10px]" style={{ border: i === 0 ? '2.5px solid #035C6C' : '1px solid #E6EAEE' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- uploaded photo URL. */}
                  <img src={u} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <div className="mt-4">
          <SellVideoPicker value={c.videoUrl} onChange={(v) => set({ videoUrl: v })} disabled={uploading} />
        </div>
      </Section>
      </div>
      </div>
    </SellShell>
  );
}
