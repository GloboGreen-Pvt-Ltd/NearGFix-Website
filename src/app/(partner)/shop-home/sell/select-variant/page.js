'use client';

/**
 * /shop-home/sell/select-variant/ — Sell a Device, step 5 (whole device):
 * colour and RAM/storage, the Partner app's SelectVariantScreen in its
 * OWNER_LIST mode (no IMEI, no working/dead toggle — Choose Description asks
 * that next).
 *
 * Options: the model's own colours and "6 GB + 128 GB" / "128 GB" variants
 * (fetchModelOptions), else the full master RAM/storage lists, else (colours
 * only) the app's six fallback colours. Smart watches and audio devices take
 * no RAM/storage. Only real UUIDs go into the device payload, as in the app.
 */

import { useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Cpu, FileText, HardDrive, Laptop, Layers, Palette, Smartphone, Tag } from 'lucide-react';

import { cx } from '@/components/site/ui';
import {
  CheckDot,
  SellButton,
  SellCard,
  SellFooter,
  SellLoading,
  SellMissingDraft,
  SellShell,
  SellThumb,
  choiceCls,
  useSellEmbed,
  useSellGo,
} from '@/components/shop-dashboard/SellStep';
import { SELL_STEP_HREF, fetchModelOptions, isUuid } from '@/lib/sellFlow';
import { draftCategoryCode, noRamStorageFor, saveSellDraft, useSellDraft } from '@/lib/sellListing';

// The app's swatch lookup: exact two-word names first, then a keyword match.
const COLOR_SWATCHES = {
  black: '#1A1A1A', white: '#F7FAF7', silver: '#C7CDD1', gold: '#E6C384',
  rose: '#E8B4B8', blue: '#3B82F6', red: '#DC2626', green: '#035C6C',
  purple: '#8B5CF6', pink: '#EC4899', graphite: '#4B5563', midnight: '#1E293B',
  starlight: '#F5F1E6', sierra: '#9DB4C0', alpine: '#2F6B4F', sky: '#BFDBFE',
  phantom: '#374151', cosmic: '#1E3A5F',
};
const COMPOUND_COLOR_SWATCHES = {
  'rose gold': '#E8B4B8',
  'space gray': '#5B5F62',
  'space grey': '#5B5F62',
  'midnight green': '#1E293B',
  'pacific blue': '#1E3A5F',
};
function swatchFor(name) {
  const n = String(name || '').toLowerCase().trim();
  if (COMPOUND_COLOR_SWATCHES[n]) return COMPOUND_COLOR_SWATCHES[n];
  const key = Object.keys(COLOR_SWATCHES).find((k) => n.includes(k));
  return key ? COLOR_SWATCHES[key] : '#8FA08F';
}

const FALLBACK_COLORS = ['Midnight Black', 'Phantom Silver', 'Cosmic Blue', 'Rose Gold', 'Starlight', 'Alpine Green'].map((name) => ({ id: name, name }));

const onlyUuid = (v) => (isUuid(v) ? v : undefined);
const solidCls = (active) =>
  active ? 'border-pt-primary bg-pt-primary text-white' : 'border-pt-line bg-white text-pt-ink hover:border-[#D0D5DD]';

function PickerCard({ icon: Icon, title, aside, children }) {
  return (
    <SellCard>
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pt-tint text-pt-primary">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <h3 className="flex-1 text-[14px] font-semibold text-pt-ink">{title}</h3>
        {aside}
      </div>
      {children}
    </SellCard>
  );
}

function Swatch({ color, className = 'h-5 w-5' }) {
  return <span className={cx('shrink-0 rounded-full border border-[#D0D5DD]', className)} style={{ backgroundColor: color }} aria-hidden="true" />;
}

export default function SelectVariantPage() {
  const go = useSellGo();
  const embed = useSellEmbed();
  const draft = useSellDraft();
  const modelId = draft?.model?.id;
  const [opts, setOpts] = useState(null); // { colors, specs, rams, storages }
  const [color, setColor] = useState(null);
  const [ram, setRam] = useState(null);
  const [storage, setStorage] = useState(null);

  // Coming back to this step keeps the earlier pick.
  useEffect(() => {
    const pick = draft?.variantPick;
    if (!pick) return;
    setColor(pick.color || null);
    setRam(pick.ram || null);
    setStorage(pick.storage || null);
  }, [draft]);

  useEffect(() => {
    if (!modelId) return undefined;
    let alive = true;
    fetchModelOptions(modelId)
      .then((o) => {
        if (!alive) return;
        const cs = o.colors.length ? o.colors : o.allColors;
        setOpts({ colors: cs.length ? cs : FALLBACK_COLORS, specs: o.specs, rams: o.allRams, storages: o.allStorages });
      })
      .catch(() => alive && setOpts({ colors: FALLBACK_COLORS, specs: [], rams: [], storages: [] }));
    return () => {
      alive = false;
    };
  }, [modelId]);

  const shell = { title: 'Add Product Details', subtitle: [draft?.brand?.name, draft?.model?.name].filter(Boolean).join(' · ') };
  if (draft === undefined) return <SellShell {...shell}><SellLoading /></SellShell>;
  if (!draft?.model) return <SellShell {...shell}><SellMissingDraft /></SellShell>;
  if (!opts) return <SellShell {...shell}><SellLoading label="Loading variants…" /></SellShell>;

  const { category, brand, model } = draft;
  const code = draftCategoryCode(draft);
  const noRamStorage = noRamStorageFor(code);
  const specsStorageOnly = opts.specs.length > 0 && opts.specs.every((s) => s.storageOnly);
  // A pick is only required when there is something to pick from.
  const needsStorage = !noRamStorage && (opts.specs.length > 0 || opts.storages.length > 0);
  const needsRam = needsStorage && !specsStorageOnly && (opts.specs.length > 0 || opts.rams.length > 0);
  const ready = Boolean(color && (!needsStorage || storage) && (!needsRam || ram));
  const variantText = [ram?.label, storage?.label].filter(Boolean).join(' · ');

  function onContinue() {
    if (!ready) return;
    const device = {
      categoryId: onlyUuid(category?.id),
      categoryCode: code || undefined,
      brandId: onlyUuid(brand?.id),
      modelId: onlyUuid(model.id),
      modelName: model.name || undefined,
      brandName: brand?.name || undefined,
      imageUrl: model.imageUrl || undefined,
      ramLabel: noRamStorage ? undefined : ram?.label || undefined,
      storageLabel: noRamStorage ? undefined : storage?.label || undefined,
      ramOptionId: noRamStorage ? undefined : onlyUuid(ram?.id),
      storageOptionId: noRamStorage ? undefined : onlyUuid(storage?.id),
      color: color.name || color.id,
      imei: '',
    };
    saveSellDraft({ device, variantPick: { color, ram, storage } });
    go(SELL_STEP_HREF.description);
  }

  const footer = (
    <SellFooter caption={ready ? 'Ready — next, choose how to describe it' : `Pick a colour${needsStorage ? ' and variant' : ''} to continue`}>
      <SellButton onClick={onContinue} disabled={!ready} icon={ArrowRight}>
        Choose Description
      </SellButton>
    </SellFooter>
  );

  if (embed) {
    const sel = 'h-10 w-full min-w-0 rounded-xl border border-pt-line bg-white px-3 text-pt-body text-pt-ink outline-none focus:border-pt-primary';
    const Row = ({ label, req, children }) => (
      <label className="grid items-center gap-1.5 sm:grid-cols-[120px_minmax(0,1fr)] sm:gap-3">
        <span className="text-[13px] font-semibold text-pt-ink">{label}{req ? <span className="text-pt-error"> *</span> : <span className="font-medium text-pt-primary"> (Optional)</span>}</span>
        {children}
      </label>
    );
    const specKey = (sp) => String(sp.id);
    const curSpec = opts.specs.find((sp) => (sp.storageOnly ? storage?.id === sp.storageOptionId : ram?.id === sp.ramOptionId && storage?.id === sp.storageOptionId));
    const rows = [
      ['Type', 'Device', Smartphone],
      ['Category', category?.name || code, Layers],
      ['Brand', brand?.name, Tag],
      ['Model', model.name, Laptop],
    ].filter((r) => r[1]);
    return (
      <div className="space-y-3">
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <section className="rounded-xl border border-pt-line bg-white p-4">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pt-tint text-pt-primary"><FileText className="h-5 w-5" aria-hidden="true" /></span>
              <div className="min-w-0">
                <h3 className="text-pt-sub text-pt-ink">Device Details</h3>
                <p className="text-pt-label font-normal text-pt-muted">Add device specifications and key information.</p>
              </div>
            </div>
            <div className="grid gap-3 xl:grid-cols-2">
              <div className="xl:col-span-2"><Row label="Device Name" req><input readOnly value={model.name || ''} className={cx(sel, 'bg-pt-page')} /></Row></div>
              <Row label="Color / Variant" req>
                <select className={sel} value={color?.name || ''} onChange={(ev) => { const c = opts.colors.find((x) => (x.name || x.id) === ev.target.value); if (c) setColor({ id: c.id || c.name, name: c.name || c.id, hexCode: c.hexCode }); }}>
                  <option value="">Select…</option>
                  {opts.colors.map((c) => <option key={c.id || c.name} value={c.name || c.id}>{c.name || c.id}</option>)}
                </select>
              </Row>
              {!noRamStorage && opts.specs.length > 0 ? (
                <Row label={specsStorageOnly ? 'Storage' : 'RAM / Storage'} req>
                  <select className={sel} value={curSpec ? specKey(curSpec) : ''} onChange={(ev) => { const sp = opts.specs.find((x) => specKey(x) === ev.target.value); if (!sp) return; setRam(sp.storageOnly ? null : { id: sp.ramOptionId, label: sp.ramLabel }); setStorage({ id: sp.storageOptionId, label: sp.storageLabel }); }}>
                    <option value="">Select…</option>
                    {opts.specs.map((sp) => <option key={sp.id} value={specKey(sp)}>{sp.label}</option>)}
                  </select>
                </Row>
              ) : null}
              {!noRamStorage && opts.specs.length === 0 && opts.storages.length > 0 ? (
                <Row label="Storage" req>
                  <select className={sel} value={storage?.id || ''} onChange={(ev) => { const s = opts.storages.find((x) => String(x.id) === ev.target.value); setStorage(s ? { id: s.id, label: s.label } : null); }}>
                    <option value="">Select…</option>
                    {opts.storages.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                </Row>
              ) : null}
              {!noRamStorage && opts.specs.length === 0 && opts.rams.length > 0 ? (
                <Row label="RAM" req>
                  <select className={sel} value={ram?.id || ''} onChange={(ev) => { const r = opts.rams.find((x) => String(x.id) === ev.target.value); setRam(r ? { id: r.id, label: r.label } : null); }}>
                    <option value="">Select…</option>
                    {opts.rams.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                  </select>
                </Row>
              ) : null}
            </div>
          </section>
          <section className="overflow-hidden rounded-xl border border-pt-line bg-white">
            <p className="bg-pt-tint px-4 py-3 text-pt-sub font-semibold text-pt-primary">Selected Device</p>
            <div className="flex items-center gap-3 p-4">
              <SellThumb src={model.imageUrl} className="h-20 w-24 shrink-0 rounded-xl border border-pt-line bg-white p-1.5" />
              <div className="min-w-0">
                <p className="line-clamp-2 text-pt-body font-semibold text-pt-ink">{model.name}</p>
                {brand?.name ? <p className="text-pt-label text-pt-muted">{brand.name}</p> : null}
              </div>
            </div>
            <dl className="divide-y divide-pt-line border-t border-pt-line text-[13px]">
              {rows.map(([l, v, I]) => (
                <div key={l} className="grid grid-cols-[20px_80px_minmax(0,1fr)] items-center gap-2 px-4 py-2.5">
                  <I className="h-4 w-4 text-pt-muted" aria-hidden="true" />
                  <dt className="font-semibold text-pt-ink">{l}</dt>
                  <dd className="truncate text-pt-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
        <div className="flex flex-col gap-2 border-t border-pt-line pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[12.5px] font-semibold text-pt-muted" aria-live="polite">{embed.stepOf ? `Step ${embed.stepOf('details')} of ${embed.total}` : null}{ready ? '' : ` · Pick a colour${needsStorage ? ' and variant' : ''}`}</p>
          <div className="flex gap-2">
            {embed.onPrev ? <SellButton variant="outline" onClick={() => embed.onPrev('details')} className="sm:flex-none sm:px-6"><ChevronLeft className="h-4 w-4" aria-hidden="true" />Previous</SellButton> : null}
            <SellButton onClick={onContinue} disabled={!ready} icon={ChevronRight} className="sm:flex-none sm:px-6">Continue</SellButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <SellShell {...shell} footer={footer}>
      <div className="flex items-center gap-3.5 rounded-xl border border-[#C7E6EA] bg-white p-3.5">
        <SellThumb src={model.imageUrl} className="h-20 w-20 rounded-xl border border-[#C7E6EA] bg-white p-1.5" />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-widest text-pt-muted">Your device</p>
          <p className="line-clamp-2 text-[16px] font-semibold text-pt-ink">{model.name}</p>
          {brand?.name ? <p className="text-[12.5px] text-pt-muted">{brand.name}</p> : null}
        </div>
        {ready ? <span className="self-start rounded-full bg-pt-primary px-2.5 py-0.5 text-[10.5px] font-semibold tracking-wide text-white">READY</span> : null}
      </div>

      <SellCard className="p-0 sm:p-0">
        <p className="px-4 pb-2 pt-3.5 text-[10.5px] font-semibold uppercase tracking-widest text-pt-muted sm:px-5">Device details</p>
        <dl className="divide-y divide-pt-line border-t border-pt-line text-[13.5px]">
          {[
            brand?.name ? ['Brand', brand.name] : null,
            ['Model', model.name],
            variantText ? [specsStorageOnly || !ram ? 'Storage' : 'RAM · Storage', variantText] : null,
            color ? ['Color', color.name, <Swatch key="sw" color={color.hexCode || swatchFor(color.name)} className="h-3.5 w-3.5" />] : null,
          ]
            .filter(Boolean)
            .map(([label, value, lead]) => (
              <div key={label} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                <dt className="text-pt-muted">{label}</dt>
                <dd className="flex min-w-0 items-center gap-1.5 truncate font-bold text-pt-ink">
                  {lead}
                  <span className="truncate">{value}</span>
                </dd>
              </div>
            ))}
        </dl>
      </SellCard>

      <PickerCard
        icon={Palette}
        title="Color"
        aside={
          color ? (
            <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-bold text-pt-ink">
              <Swatch color={color.hexCode || swatchFor(color.name)} className="h-4 w-4" />
              <span className="truncate">{color.name}</span>
            </span>
          ) : null
        }
      >
        <div role="radiogroup" aria-label="Color" className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {opts.colors.map((c) => {
            const name = c.name || c.id;
            const active = color?.name === name;
            return (
              <button
                key={c.id || name}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setColor({ id: c.id || name, name, hexCode: c.hexCode })}
                className={cx('flex flex-col items-center gap-1.5 rounded-xl border-[1.5px] px-2 py-2.5 transition', choiceCls(active))}
              >
                <span className="flex items-center gap-1">
                  <Swatch color={c.hexCode || swatchFor(name)} />
                  {active ? <CheckDot className="h-4 w-4" /> : null}
                </span>
                <span className="w-full truncate text-center text-[11.5px] font-bold">{name}</span>
              </button>
            );
          })}
        </div>
      </PickerCard>

      {!noRamStorage && opts.specs.length > 0 ? (
        <PickerCard icon={HardDrive} title={specsStorageOnly ? 'Storage' : 'RAM & Storage'} aside={<span className="text-[11.5px] text-pt-muted">Variant</span>}>
          <div role="radiogroup" aria-label="Variant" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {opts.specs.map((sp) => {
              const active = sp.storageOnly ? storage?.id === sp.storageOptionId : ram?.id === sp.ramOptionId && storage?.id === sp.storageOptionId;
              return (
                <button
                  key={sp.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setRam(sp.storageOnly ? null : { id: sp.ramOptionId, label: sp.ramLabel });
                    setStorage({ id: sp.storageOptionId, label: sp.storageLabel });
                  }}
                  className={cx('truncate rounded-xl border-[1.5px] px-2 py-3 text-[13.5px] font-semibold transition', solidCls(active))}
                >
                  {sp.label}
                </button>
              );
            })}
          </div>
        </PickerCard>
      ) : null}

      {!noRamStorage && opts.specs.length === 0 && opts.rams.length > 0 ? (
        <PickerCard icon={Cpu} title="RAM" aside={<span className="text-[11.5px] text-pt-muted">Memory</span>}>
          <div role="radiogroup" aria-label="RAM" className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {opts.rams.map((r) => (
              <button
                key={r.id}
                type="button"
                role="radio"
                aria-checked={ram?.id === r.id}
                onClick={() => setRam({ id: r.id, label: r.label })}
                className={cx('truncate rounded-xl border-[1.5px] px-2 py-3 text-[13.5px] font-semibold transition', solidCls(ram?.id === r.id))}
              >
                {r.label}
              </button>
            ))}
          </div>
        </PickerCard>
      ) : null}

      {!noRamStorage && opts.specs.length === 0 && opts.storages.length > 0 ? (
        <PickerCard icon={HardDrive} title="Storage" aside={<span className="text-[11.5px] text-pt-muted">Capacity</span>}>
          <div role="radiogroup" aria-label="Storage" className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {opts.storages.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={storage?.id === s.id}
                onClick={() => setStorage({ id: s.id, label: s.label })}
                className={cx('truncate rounded-xl border-[1.5px] px-2 py-3 text-[13.5px] font-semibold transition', solidCls(storage?.id === s.id))}
              >
                {s.label}
              </button>
            ))}
          </div>
        </PickerCard>
      ) : null}
    </SellShell>
  );
}
