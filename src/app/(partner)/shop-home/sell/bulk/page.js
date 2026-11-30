'use client';

/**
 * /shop-home/sell/bulk/ — Bulk Listing (Partner app bulk flow), 4 steps:
 *   1 Type + template + upload (XLSX/CSV) or manual entry
 *   2 Review: per-row validation (master data, condition, price, quantity, IMEI), inline edit, remove invalid
 *   3 Photos per row (+ photos shared by every row)
 *   4 Save as Draft / Publish All → results; Retry Failed resends only failed rows
 *
 * POST /shop/marketplace/products/bulk (v2 only — legacy servers: disabled with
 * an explanation). batchId and every row's clientRef are created once and kept
 * in localStorage, so a retry or reload never creates a listing twice (the
 * server answers EXISTING). Logic lives in lib/bulkListing.js.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from '@/components/PortalLink';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Smartphone,
  Trash2,
  UploadCloud,
  Wrench,
  Headphones,
  X,
  XCircle,
} from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { BTN_OUTLINE, BTN_PRIMARY, ConfirmDialog, rupees } from '@/components/shop-dashboard/listings/ListingDialogs';
import { buySellErrorMessage, detectSellApiMode, sellApi } from '@/lib/buySellApi';
import {
  BULK_TYPES,
  MAX_FILE_BYTES,
  MAX_PHOTOS,
  MAX_ROWS,
  STORAGE_KEY,
  applyResults,
  buildItem,
  minPhotos,
  newId,
  newRow,
  parseMatrix,
  pendingRows,
  resolveDeviceRow,
  resultCounts,
  rowWarnings,
  templateCsv,
  templateRows,
  validateAll,
} from '@/lib/bulkListing';
import { fetchCategoryBrands, fetchModelOptions, fetchSellCategories, fetchSellModels } from '@/lib/sellFlow';
import { uploadSellPhoto } from '@/lib/sellListing';
import { notifyError, notifySuccess } from '@/lib/toast';

const STEPS = ['Upload', 'Review', 'Photos', 'Publish'];
const TYPE_ICON = { DEVICE: Smartphone, SPARE_PART: Wrench, ACCESSORY: Headphones };
const INPUT = 'w-full min-w-0 rounded-lg border border-[#ECECEC] bg-white px-2 py-1.5 text-[13px] text-[#111111] outline-none focus:border-[#035C6C] focus:ring-2 focus:ring-[#035C6C]/10';

/* ---------------------------------------------------------------- storage */

const emptyState = () => ({ step: 0, type: 'DEVICE', batchId: newId(), rows: [], shared: [], publish: true, submitted: false });

function readState() {
  try {
    const s = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null');
    return s && Array.isArray(s.rows) ? { ...emptyState(), ...s } : null;
  } catch {
    return null;
  }
}
function writeState(s) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* storage full / blocked: the flow still works for this visit */
  }
}

/* ------------------------------------------------------------ master data */

const memo = new Map();
const cached = (key, fn) => {
  if (!memo.has(key)) memo.set(key, fn().catch((e) => { memo.delete(key); throw e; }));
  return memo.get(key);
};
const LOOKUP = {
  categories: () => cached('cats', fetchSellCategories),
  brands: (code) => cached(`b:${code}`, () => fetchCategoryBrands(code)),
  models: (brandId, catId) => cached(`m:${brandId}:${catId}`, () => fetchSellModels(brandId, catId)),
  options: (modelId) => cached(`o:${modelId}`, () => fetchModelOptions(modelId)),
};
const masterSig = (r) => [r.category, r.brand, r.model, r.storage, r.ram].map((v) => String(v || '').trim().toLowerCase()).join('|');

/* -------------------------------------------------------------- pieces */

function Stepper({ step }) {
  return (
    <ol className="flex flex-wrap items-center gap-2 text-[12.5px] font-semibold">
      {STEPS.map((s, i) => (
        <li key={s} className="flex items-center gap-2">
          <span className={cx('flex h-6 w-6 items-center justify-center rounded-full text-[11px]', i < step ? 'bg-[#035C6C] text-white' : i === step ? 'bg-[#E5F3F5] text-[#035C6C] ring-2 ring-[#035C6C]' : 'bg-[#F3F3F3] text-[#98A2B3]')}>
            {i < step ? '✓' : i + 1}
          </span>
          <span className={i === step ? 'text-[#111111]' : 'text-[#98A2B3]'}>{s}</span>
          {i < STEPS.length - 1 ? <span className="h-px w-5 bg-[#ECECEC]" aria-hidden="true" /> : null}
        </li>
      ))}
    </ol>
  );
}

function Footer({ step, children, caption }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 border-t border-[#ECECEC] bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[13px] font-semibold text-[#666666]">
          Step {step + 1} of {STEPS.length}
          {caption ? <span className="ml-2 font-normal">· {caption}</span> : null}
        </p>
        <div className="flex flex-wrap gap-2">{children}</div>
      </div>
    </div>
  );
}

function Chip({ tone, children }) {
  return <span className={cx('inline-block rounded-full px-2 py-0.5 text-[11.5px] font-semibold', tone === 'bad' ? 'bg-red-50 text-[#B91C1C]' : tone === 'warn' ? 'bg-amber-50 text-amber-800' : 'bg-[#E5F3F5] text-[#024A57]')}>{children}</span>;
}

/* ------------------------------------------------------------------ page */

export default function BulkListingPage() {
  const [s, setS] = useState(null); // persisted flow state
  const [mode, setMode] = useState(null); // 'v2' | 'legacy' | 'error'
  const [modeErr, setModeErr] = useState('');
  const [fileErr, setFileErr] = useState('');
  const [fileWarn, setFileWarn] = useState([]);
  const [parsing, setParsing] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [uploading, setUploading] = useState(null); // row key | 'shared'
  const [submitting, setSubmitting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => setS(readState() || emptyState()), []);
  useEffect(() => { if (s) writeState(s); }, [s]);

  const probe = useCallback(() => {
    setModeErr('');
    detectSellApiMode().then(setMode, (err) => { setMode('error'); setModeErr(buySellErrorMessage(err, 'Could not reach the marketplace server.')); });
  }, []);
  useEffect(probe, [probe]);

  const patch = (p) => setS((cur) => ({ ...cur, ...(typeof p === 'function' ? p(cur) : p) }));
  const setRows = (fn) => patch((cur) => ({ rows: fn(cur.rows) }));
  const updateRow = (key, fields) => setRows((rows) => rows.map((r) => (r.key === key ? { ...r, ...fields } : r)));

  /* -------- master-data resolution for device rows (re-runs when the inputs change) */
  useEffect(() => {
    if (!s || s.type !== 'DEVICE') return undefined;
    const stale = s.rows.filter((r) => !r.result?.productId && String(r.brand).trim() && String(r.model).trim() && r.master?.sig !== masterSig(r));
    if (!stale.length) return undefined;
    let alive = true;
    setResolving(true);
    (async () => {
      for (const r of stale) {
        let master;
        try {
          master = await resolveDeviceRow(r, LOOKUP);
        } catch {
          master = { errors: ['Could not check master data — retry'] };
        }
        if (!alive) return;
        const next = { ...master, sig: masterSig(r) };
        setS((cur) => ({ ...cur, rows: cur.rows.map((x) => (x.key === r.key ? { ...x, master: next } : x)) }));
      }
      if (alive) setResolving(false);
    })();
    return () => { alive = false; setResolving(false); };
  }, [s]);

  const type = s?.type || 'DEVICE';
  const checked = useMemo(() => (s ? validateAll(s.rows, type) : []), [s, type]);
  const invalid = checked.filter((c) => c.errors.length);
  const counts = useMemo(() => resultCounts(s?.rows || []), [s]);

  if (!s) return <div className="h-64 animate-pulse rounded-3xl bg-[#F8F8F8]" />;

  /* ------------------------------------------------------------- step 1 */

  async function readFile(file) {
    setFileErr('');
    setFileWarn([]);
    if (!file) return;
    if (!/\.(xlsx|csv)$/i.test(file.name)) return setFileErr('Choose an Excel (.xlsx) or CSV (.csv) file.');
    if (file.size > MAX_FILE_BYTES) return setFileErr('The file is larger than 10 MB.');
    if (!file.size) return setFileErr('The file is empty.');
    setParsing(true);
    try {
      const XLSX = await import('xlsx');
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', raw: true, codepage: 65001 });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const matrix = sheet ? XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' }) : [];
      const { rows, error, warnings } = parseMatrix(matrix, type);
      if (error) return setFileErr(error);
      setFileWarn(warnings);
      patch((cur) => ({ rows: [...cur.rows.filter((r) => r.result?.productId), ...rows].slice(0, MAX_ROWS), step: 1 }));
      notifySuccess(`${rows.length} row${rows.length === 1 ? '' : 's'} imported.`);
    } catch {
      setFileErr('This file could not be read. Save it again as .xlsx or .csv from the template.');
    } finally {
      setParsing(false);
    }
  }

  async function downloadTemplate(kind) {
    const name = `NearGFix_Bulk_${BULK_TYPES[type].label.replace(/\s+/g, '_')}_Template`;
    if (kind === 'csv') {
      const url = URL.createObjectURL(new Blob([templateCsv(type)], { type: 'text/csv;charset=utf-8' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: `${name}.csv` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.aoa_to_sheet(templateRows(type));
    ws['!cols'] = BULK_TYPES[type].columns.map((c) => ({ wch: Math.max(14, c.length + 4) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Listings');
    XLSX.writeFile(wb, `${name}.xlsx`);
  }

  const locked = s.rows.some((r) => r.result?.productId); // type can't change once rows were created

  /* ------------------------------------------------------------- photos */

  async function addPhotos(target, files) {
    const list = Array.from(files || []);
    if (!list.length) return;
    setUploading(target);
    try {
      for (const f of list) {
        const url = await uploadSellPhoto(f, type === 'SPARE_PART' ? 'spare-parts' : 'sell');
        if (target === 'shared') patch((cur) => ({ shared: [...cur.shared, url].slice(0, MAX_PHOTOS) }));
        else setRows((rows) => rows.map((r) => (r.key === target ? { ...r, photos: [...r.photos, url].slice(0, MAX_PHOTOS) } : r)));
      }
    } catch (err) {
      notifyError(err?.message || 'Upload failed.');
    } finally {
      setUploading(null);
    }
  }
  const applyShared = () => {
    setRows((rows) => rows.map((r) => (r.result?.productId ? r : { ...r, photos: [...new Set([...s.shared, ...r.photos])].slice(0, MAX_PHOTOS) })));
    notifySuccess('Shared photos added to every row.');
  };

  /* ------------------------------------------------------------- submit */

  async function submit(publish) {
    if (submitting) return;
    const toSend = pendingRows(s.rows);
    if (!toSend.length) return;
    setSubmitting(true);
    patch({ publish, submitted: true });
    try {
      const res = await sellApi.bulkCreate({ batchId: s.batchId, publish, items: toSend.map((r) => buildItem(r, type, s.batchId)) });
      setRows((rows) => applyResults(rows, toSend, res));
      const c = res || {};
      notifySuccess(`${(c.created || 0) + (c.existing || 0)} saved${c.failed ? ` · ${c.failed} failed` : ''}.`);
    } catch (err) {
      // Whole-batch failure (network / 4xx / 5xx): nothing is marked; the same clientRefs are safe to resend.
      notifyError(buySellErrorMessage(err, 'The bulk upload failed. Nothing was lost — try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  const reset = () => {
    setS(emptyState());
    setFileErr('');
    setFileWarn([]);
    setConfirmReset(false);
  };

  /* --------------------------------------------------------------- view */

  const unsupported = mode === 'legacy';
  const editable = s.rows.filter((r) => !r.result?.productId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-extrabold text-[#111111] sm:text-[30px]">Bulk Listing</h1>
          <p className="mt-0.5 text-[14px] text-[#475467]">Add multiple products at once</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/shop-home/sell/my-listings" className={BTN_OUTLINE}>My Listings</Link>
          {s.rows.length ? <button type="button" className={BTN_OUTLINE} onClick={() => setConfirmReset(true)}>Start New Bulk</button> : null}
        </div>
      </div>

      <Stepper step={s.step} />

      {unsupported ? (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Bulk listing needs the latest NearGFix marketplace server. Your server is on an older version, so bulk upload is unavailable — add products one at a time from Add Listing until it is updated.
        </p>
      ) : null}
      {mode === 'error' ? <ErrorBanner message={modeErr} onRetry={probe} /> : null}

      {/* ---------------- STEP 1 ---------------- */}
      {s.step === 0 ? (
        <>
          <section className="rounded-3xl border border-[#ECECEC] bg-white p-4 sm:p-5">
            <h2 className="text-[16px] font-extrabold text-[#111111]">Select Listing Type</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Listing type">
              {Object.entries(BULK_TYPES).map(([key, t]) => {
                const Icon = TYPE_ICON[key];
                const on = s.type === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={locked && !on}
                    onClick={() => patch((cur) => (cur.type === key ? {} : { type: key, rows: [], shared: [] }))}
                    className={cx('flex items-center gap-3 rounded-2xl border-[1.5px] p-4 text-left transition disabled:opacity-50', on ? 'border-[#035C6C] bg-[#E5F3F5]' : 'border-[#ECECEC] hover:bg-[#F8F8F8]')}
                  >
                    <span className={cx('flex h-11 w-11 items-center justify-center rounded-full', on ? 'bg-[#035C6C] text-white' : 'bg-[#F3F3F3] text-[#035C6C]')}>
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="font-bold text-[#111111]">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="flex flex-col gap-3 rounded-3xl border border-[#ECECEC] bg-white p-4 sm:flex-row sm:items-center sm:p-5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E3F6EA] text-[#15803D]">
              <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[16px] font-extrabold text-[#111111]">Excel Template</h2>
              <p className="text-[13.5px] text-[#475467]">
                Download the product listing template · columns: {BULK_TYPES[type].columns.join(', ')}. Up to {MAX_ROWS} rows.
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" className={BTN_PRIMARY} onClick={() => downloadTemplate('xlsx').catch(() => notifyError('Could not create the template.'))}>
                <Download className="h-4 w-4" aria-hidden="true" />Download
              </button>
              <button type="button" className={BTN_OUTLINE} onClick={() => downloadTemplate('csv')}>CSV</button>
            </div>
          </section>

          <section
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); if (!unsupported) readFile(e.dataTransfer.files?.[0]); }}
            className={cx('flex flex-col items-center rounded-3xl border-2 border-dashed px-4 py-10 text-center transition', dragOver ? 'border-[#035C6C] bg-[#E5F3F5]' : 'border-[#035C6C]/30 bg-[#F8F8F8]')}
          >
            {parsing ? <Loader2 className="h-10 w-10 animate-spin text-[#035C6C]" /> : <UploadCloud className="h-10 w-10 text-[#035C6C]" aria-hidden="true" />}
            <p className="mt-3 text-[16px] font-extrabold text-[#111111]">Drag and drop your file here</p>
            <p className="mt-1 text-[13px] text-[#666666]">Supported formats: XLSX, CSV · max 10 MB</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button type="button" className={BTN_PRIMARY} disabled={parsing || unsupported} onClick={() => fileRef.current?.click()}>Browse Files</button>
              <button
                type="button"
                className={BTN_OUTLINE}
                disabled={unsupported}
                onClick={() => patch((cur) => ({ rows: [...cur.rows, newRow(), newRow(), newRow()].slice(0, MAX_ROWS), step: 1 }))}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />Enter Manually
              </button>
            </div>
            <input ref={fileRef} type="file" accept=".xlsx,.csv" className="sr-only" onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ''; }} />
            {fileErr ? <p role="alert" className="mt-3 text-sm font-semibold text-[#B91C1C]">{fileErr}</p> : null}
          </section>

          <Footer step={0} caption={s.rows.length ? `${s.rows.length} rows in this bulk` : null}>
            <button type="button" className={BTN_PRIMARY} disabled={!s.rows.length || unsupported} onClick={() => patch({ step: 1 })}>Continue</button>
          </Footer>
        </>
      ) : null}

      {/* ---------------- STEP 2: review ---------------- */}
      {s.step === 1 ? (
        <>
          {fileWarn.length ? <p className="rounded-2xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800">{fileWarn.join(' ')}</p> : null}
          <div className="flex flex-wrap items-center gap-2">
            <Chip>{checked.length - invalid.length} valid</Chip>
            <Chip tone={invalid.length ? 'bad' : undefined}>{invalid.length} invalid</Chip>
            {resolving ? <span className="inline-flex items-center gap-1 text-xs text-[#666666]"><Loader2 className="h-3.5 w-3.5 animate-spin" />Checking brands &amp; models…</span> : null}
            <div className="ml-auto flex gap-2">
              <button type="button" className={BTN_OUTLINE} disabled={s.rows.length >= MAX_ROWS} onClick={() => setRows((rows) => [...rows, newRow()])}>
                <Plus className="h-4 w-4" aria-hidden="true" />Add Row
              </button>
              <button type="button" className={BTN_OUTLINE} disabled={!invalid.length} onClick={() => setRows((rows) => rows.filter((r) => r.result?.productId || !invalid.some((c) => c.row.key === r.key)))}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />Remove Invalid Rows
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {checked.map(({ row: r, errors }, i) => {
              const done = Boolean(r.result?.productId);
              const field = (k, label, props = {}) => (
                <label className="min-w-0">
                  <span className="mb-0.5 block text-[11px] font-semibold text-[#98A2B3]">{label}</span>
                  <input className={INPUT} value={r[k] ?? ''} disabled={done} onChange={(e) => updateRow(r.key, { [k]: e.target.value })} {...props} />
                </label>
              );
              return (
                <div key={r.key} className={cx('rounded-2xl border bg-white p-3', errors.length && !done ? 'border-red-200' : 'border-[#ECECEC]')}>
                  <div className="mb-2 flex items-center gap-2 text-[12.5px] font-semibold text-[#475467]">
                    <span>#{i + 1}{r.line ? ` · sheet line ${r.line}` : ''}</span>
                    {done ? <Chip>Created</Chip> : errors.length ? <Chip tone="bad">Invalid</Chip> : <Chip>Valid</Chip>}
                    {!done ? (
                      <button type="button" aria-label={`Remove row ${i + 1}`} onClick={() => setRows((rows) => rows.filter((x) => x.key !== r.key))} className="ml-auto rounded-full p-1 text-[#98A2B3] hover:bg-red-50 hover:text-[#B91C1C]">
                        <X className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                  <div className={cx('grid gap-2', type === 'DEVICE' ? 'grid-cols-2 sm:grid-cols-5 xl:grid-cols-10' : 'grid-cols-2 sm:grid-cols-4 xl:grid-cols-7')}>
                    {type === 'DEVICE' ? (
                      <>
                        {field('category', 'Category', { placeholder: 'Mobile' })}
                        {field('brand', 'Brand')}
                        {field('model', 'Model')}
                        {field('storage', 'Storage')}
                        {field('ram', 'RAM')}
                      </>
                    ) : (
                      <>
                        {field('title', type === 'SPARE_PART' ? 'Part Name' : 'Accessory Name')}
                        {field('brand', 'Brand')}
                        {type === 'SPARE_PART' ? field('model', 'Compatible Model') : null}
                      </>
                    )}
                    {field('color', 'Color')}
                    <label className="min-w-0">
                      <span className="mb-0.5 block text-[11px] font-semibold text-[#98A2B3]">Condition</span>
                      <select className={INPUT} value={r.condition} disabled={done} onChange={(e) => updateRow(r.key, { condition: e.target.value })}>
                        {r.condition && !['New', 'Used', 'Refurbished'].includes(r.condition) ? <option value={r.condition}>{r.condition}</option> : null}
                        <option value="">Select</option>
                        <option>New</option>
                        <option>Used</option>
                        <option>Refurbished</option>
                      </select>
                    </label>
                    {type === 'DEVICE' ? field('imei', 'IMEI/Serial (opt.)', { maxLength: 20 }) : null}
                    {field('price', 'Price (₹)', { inputMode: 'decimal' })}
                    {field('quantity', 'Qty', { inputMode: 'numeric' })}
                  </div>
                  {!done && errors.length ? (
                    <ul className="mt-2 flex flex-wrap gap-1.5">{errors.map((e) => <li key={e}><Chip tone="bad">{e}</Chip></li>)}</ul>
                  ) : null}
                  {r.master?.modelName && !errors.length ? <p className="mt-1.5 text-[12px] text-[#024A57]">✓ {r.master.brandName} {r.master.modelName}{r.master.storageLabel ? ` · ${r.master.storageLabel}` : ''}</p> : null}
                </div>
              );
            })}
            {!s.rows.length ? <p className="rounded-2xl bg-[#F8F8F8] px-4 py-8 text-center text-sm text-[#666666]">No rows yet. Add a row or go back and import a file.</p> : null}
          </div>

          <Footer step={1} caption={invalid.length ? 'Fix or remove invalid rows to continue' : null}>
            <button type="button" className={BTN_OUTLINE} onClick={() => patch({ step: 0 })}>Back</button>
            <button type="button" className={BTN_PRIMARY} disabled={!s.rows.length || invalid.length > 0 || resolving} onClick={() => patch({ step: 2 })}>Continue</button>
          </Footer>
        </>
      ) : null}

      {/* ---------------- STEP 3: photos ---------------- */}
      {s.step === 2 ? (
        <>
          <section className="rounded-3xl border border-[#ECECEC] bg-white p-4 sm:p-5">
            <h2 className="text-[16px] font-extrabold text-[#111111]">Shared photos (optional)</h2>
            <p className="text-[13px] text-[#666666]">Upload once and add them to every row. Each {BULK_TYPES[type].noun} needs {minPhotos(type)}+ photos to go live (max {MAX_PHOTOS}); with fewer it is saved as a draft.</p>
            <PhotoStrip photos={s.shared} busy={uploading === 'shared'} onAdd={(f) => addPhotos('shared', f)} onRemove={(u) => patch((cur) => ({ shared: cur.shared.filter((x) => x !== u) }))} />
            {s.shared.length ? <button type="button" className={cx(BTN_OUTLINE, 'mt-3')} onClick={applyShared}>Add to all rows</button> : null}
          </section>
          <div className="grid gap-3 md:grid-cols-2">
            {editable.map((r) => {
              const enough = r.photos.length >= minPhotos(type);
              return (
                <section key={r.key} className="rounded-2xl border border-[#ECECEC] bg-white p-3.5">
                  <div className="flex items-center gap-2">
                    <p className="min-w-0 flex-1 truncate text-[14px] font-bold text-[#111111]">{buildItem(r, type, s.batchId).title}</p>
                    <Chip tone={enough ? undefined : 'warn'}>{r.photos.length}/{minPhotos(type)}+ photos</Chip>
                  </div>
                  <p className="text-[12.5px] text-[#666666]">{rupees(r.price)} · Qty {r.quantity}{r.imei ? ` · ${r.imei}` : ''}</p>
                  <PhotoStrip photos={r.photos} busy={uploading === r.key} onAdd={(f) => addPhotos(r.key, f)} onRemove={(u) => updateRow(r.key, { photos: r.photos.filter((x) => x !== u) })} />
                </section>
              );
            })}
          </div>
          <Footer step={2}>
            <button type="button" className={BTN_OUTLINE} onClick={() => patch({ step: 1 })}>Back</button>
            <button type="button" className={BTN_PRIMARY} disabled={Boolean(uploading)} onClick={() => patch({ step: 3 })}>Continue</button>
          </Footer>
        </>
      ) : null}

      {/* ---------------- STEP 4: publish & results ---------------- */}
      {s.step === 3 ? (
        <>
          {s.submitted ? (
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                ['Created', counts.created, 'text-[#024A57]'],
                ['Already existed', counts.existing, 'text-[#035C6C]'],
                ['Published', counts.published, 'text-[#15803D]'],
                ['Drafts', counts.drafts, 'text-[#475467]'],
                ['Failed', counts.failed, 'text-[#B91C1C]'],
              ].map(([label, n, cls]) => (
                <div key={label} className="rounded-2xl border border-[#ECECEC] bg-white p-4">
                  <p className={cx('text-[24px] font-extrabold', cls)}>{n}</p>
                  <p className="text-[13px] text-[#475467]">{label}</p>
                </div>
              ))}
            </section>
          ) : (
            <section className="rounded-3xl border border-[#ECECEC] bg-white p-4 sm:p-5">
              <h2 className="text-[16px] font-extrabold text-[#111111]">Ready to list {s.rows.length} {BULK_TYPES[type].label.toLowerCase()}</h2>
              <p className="mt-1 text-[13.5px] text-[#475467]">
                <b>Publish All</b> makes every complete row live; rows without enough photos are saved as drafts. <b>Save as Draft</b> keeps everything hidden until you publish from My Listings.
              </p>
            </section>
          )}

          <div className="overflow-hidden rounded-2xl border border-[#ECECEC] bg-white">
            <ul className="divide-y divide-[#ECECEC]">
              {s.rows.map((r) => {
                const o = r.result?.outcome;
                const failed = r.result && (o === 'FAILED' || !r.result.productId);
                const notes = r.result ? [...(r.result.errors || []), ...(r.result.warnings || [])] : rowWarnings(r, type, true);
                return (
                  <li key={r.key} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      {failed ? <XCircle className="h-4 w-4 shrink-0 text-[#B91C1C]" /> : r.result ? <CheckCircle2 className="h-4 w-4 shrink-0 text-[#15803D]" /> : <span className="h-4 w-4 shrink-0 rounded-full border border-[#ECECEC]" />}
                      <span className="truncate text-[14px] font-semibold text-[#111111]">{buildItem(r, type, s.batchId).title}</span>
                    </span>
                    <span className="text-[13px] text-[#475467]">{rupees(r.price)} · Qty {r.quantity}</span>
                    {r.result ? <Chip tone={failed ? 'bad' : undefined}>{failed ? 'Failed' : `${o === 'EXISTING' ? 'Existing' : 'Created'} · ${String(r.result.status || '').toLowerCase()}`}</Chip> : null}
                    {notes.length ? <span className="w-full text-[12px] text-[#B45309] sm:order-last">{notes.join(' · ')}</span> : null}
                  </li>
                );
              })}
            </ul>
          </div>

          <Footer step={3} caption={s.submitted && counts.failed ? `${counts.failed} failed — retry sends only those rows` : null}>
            {!counts.created && !counts.existing ? <button type="button" className={BTN_OUTLINE} disabled={submitting} onClick={() => patch({ step: 2 })}>Back</button> : null}
            {s.submitted && !pendingRows(s.rows).length ? (
              <Link href="/shop-home/sell/my-listings" className={BTN_PRIMARY}>View in My Listings</Link>
            ) : s.submitted ? (
              <button type="button" className={BTN_PRIMARY} disabled={submitting || unsupported} onClick={() => submit(s.publish)}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Retry Failed ({pendingRows(s.rows).length})
              </button>
            ) : (
              <>
                <button type="button" className={BTN_OUTLINE} disabled={submitting || unsupported} onClick={() => submit(false)}>Save as Draft</button>
                <button type="button" className={BTN_PRIMARY} disabled={submitting || unsupported} onClick={() => submit(true)}>
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Publish All
                </button>
              </>
            )}
          </Footer>
        </>
      ) : null}

      {confirmReset ? (
        <ConfirmDialog
          title="Start a new bulk?"
          message={counts.created || counts.existing ? 'Listings already created stay in My Listings. Rows not yet created will be discarded.' : 'All rows and photos in this bulk will be discarded.'}
          confirmLabel="Start New"
          danger={!(counts.created || counts.existing)}
          onClose={() => setConfirmReset(false)}
          onConfirm={reset}
        />
      ) : null}
    </div>
  );
}

function PhotoStrip({ photos, busy, onAdd, onRemove }) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {photos.map((src, i) => (
        <div key={src} className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element -- uploaded listing photo */}
          <img src={src} alt="" className="h-16 w-16 rounded-xl border border-[#ECECEC] bg-[#F8F8F8] object-contain" />
          {i === 0 ? <span className="absolute bottom-0.5 left-0.5 rounded bg-[#035C6C] px-1 text-[9px] font-bold text-white">Cover</span> : null}
          <button type="button" aria-label="Remove photo" onClick={() => onRemove(src)} className="absolute -right-1.5 -top-1.5 rounded-full bg-white p-0.5 shadow ring-1 ring-[#ECECEC]">
            <X className="h-3 w-3 text-[#B91C1C]" />
          </button>
        </div>
      ))}
      {photos.length < MAX_PHOTOS ? (
        <label className={cx('flex h-16 w-16 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#035C6C]/40 text-[#035C6C]', busy && 'pointer-events-none opacity-60')}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
          <span className="text-[10px] font-semibold">Add</span>
          <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { onAdd(e.target.files); e.target.value = ''; }} />
        </label>
      ) : null}
    </div>
  );
}
