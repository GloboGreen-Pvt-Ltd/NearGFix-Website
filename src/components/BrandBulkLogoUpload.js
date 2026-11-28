'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ImageUp, RotateCcw, Search, Trash2, TriangleAlert, Upload, X } from 'lucide-react';
import { Button } from '@/components/PageHeader';
import { previewBulkBrandLogos, uploadBulkBrandLogo } from '@/lib/modelMedia';
import {
  LIMITS,
  collectImages,
  hasLogo,
  recommendedFileName,
  runPool,
  standardizeLogo,
} from '@/lib/brandLogoBulk';
import { notifyError, notifySuccess } from '@/lib/toast';

const MODES = [
  { value: 'MISSING_ONLY', label: 'Upload only missing logos', hint: 'Brands that already have a logo are skipped.' },
  { value: 'REPLACE', label: 'Replace existing logos', hint: 'Matched brands get the new logo, even if they have one.' },
];

const newBatchId = () =>
  (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`);

let seq = 0;

/** Searchable brand list, opened inline in the cell (no clipping inside the scrolling table). */
function BrandPicker({ brands, value, suggested, onChange, disabled }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const selected = brands.find((b) => b.id === value);
  const options = useMemo(() => {
    const s = q.trim().toLowerCase();
    const all = s ? brands.filter((b) => String(b.name || '').toLowerCase().includes(s)) : brands;
    const first = new Set((suggested || []).map((m) => m.id));
    return [...all.filter((b) => first.has(b.id)), ...all.filter((b) => !first.has(b.id))].slice(0, 80);
  }, [brands, q, suggested]);

  return (
    <div className="min-w-[11rem]">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={`w-full rounded-lg border px-2.5 py-1.5 text-left text-sm disabled:opacity-60 ${
          selected ? 'border-admin-border bg-white text-slate-900' : 'border-amber-300 bg-amber-50 text-amber-800'
        }`}
      >
        {selected ? selected.name : 'Choose brand…'}
      </button>
      {open && !disabled && (
        <div className="mt-1 rounded-lg border border-admin-border bg-white shadow-sm">
          <div className="flex items-center gap-1.5 border-b border-admin-border px-2">
            <Search className="h-3.5 w-3.5 text-admin-muted" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search brands"
              className="w-full py-1.5 text-sm focus:outline-none"
            />
          </div>
          <ul className="max-h-48 overflow-y-auto py-1 text-sm">
            {value && (
              <li>
                <button type="button" className="w-full px-2.5 py-1 text-left text-admin-muted hover:bg-admin-dark"
                  onClick={() => { onChange(null); setOpen(false); setQ(''); }}>
                  — No brand (skip this file)
                </button>
              </li>
            )}
            {options.map((b) => (
              <li key={b.id}>
                <button
                  type="button"
                  className={`flex w-full items-center justify-between gap-2 px-2.5 py-1 text-left hover:bg-admin-dark ${b.id === value ? 'font-semibold text-admin-accent' : 'text-slate-800'}`}
                  onClick={() => { onChange(b.id); setOpen(false); setQ(''); }}
                >
                  <span className="truncate">{b.name}</span>
                  {hasLogo(b) && <span className="shrink-0 text-[10px] text-admin-muted">has logo</span>}
                </button>
              </li>
            ))}
            {options.length === 0 && <li className="px-2.5 py-1.5 text-admin-muted">No brand found</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

function Count({ label, value, tone = 'slate' }) {
  const tones = {
    slate: 'text-slate-900', teal: 'text-admin-accent', amber: 'text-amber-700',
    green: 'text-emerald-700', red: 'text-red-600', muted: 'text-admin-muted',
  };
  return (
    <div className="rounded-lg border border-admin-border bg-white px-3 py-2">
      <div className={`text-lg font-semibold leading-tight ${tones[tone]}`}>{value}</div>
      <div className="text-[11px] uppercase tracking-wide text-admin-muted">{label}</div>
    </div>
  );
}

/**
 * Bulk logo upload for Master Data → Brands. Files are standardised in the browser
 * (512 × 512 PNG on white), matched by the server, then uploaded a few at a time.
 */
export default function BrandBulkLogoUpload({ brands, onClose, onUploaded }) {
  const [rows, setRows] = useState([]);
  const [rejected, setRejected] = useState([]);
  const [mode, setMode] = useState('MISSING_ONLY');
  const [dragging, setDragging] = useState(false);
  const [adding, setAdding] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const batchId = useRef(newBatchId());
  const inputRef = useRef(null);
  const urls = useRef(new Set());

  const brandById = useMemo(() => new Map((brands || []).map((b) => [b.id, b])), [brands]);
  const sortedBrands = useMemo(
    () => [...(brands || [])].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))),
    [brands],
  );

  useEffect(() => () => { urls.current.forEach((u) => URL.revokeObjectURL(u)); }, []);

  const update = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  /** Match every file name in the batch (duplicates are judged across the whole batch). */
  const rematch = async (list) => {
    if (!list.length) return;
    try {
      const res = await previewBulkBrandLogos(list.map((r) => r.fileName));
      const byIndex = res?.items || [];
      setRows((rs) => rs.map((r) => {
        const i = list.findIndex((x) => x.key === r.key);
        const item = i >= 0 ? byIndex[i] : null;
        if (!item) return r;
        const auto = item.status === 'MATCHED' ? item.matches[0]?.id || null : null;
        return { ...r, matchStatus: item.status, matches: item.matches || [], brandId: r.userPicked ? r.brandId : auto };
      }));
    } catch (e) {
      notifyError(e.message || 'Could not match file names to brands');
    }
  };

  const addFiles = async (fileList) => {
    if (!fileList?.length || adding || running) return;
    setAdding(true);
    try {
      const { images, rejected: bad } = await collectImages(fileList);
      const room = Math.max(0, LIMITS.maxFiles - rows.length);
      const taken = images.slice(0, room);
      const over = images.slice(room).map((i) => ({ name: i.name, reason: `Batch limit of ${LIMITS.maxFiles} images reached` }));
      setRejected((r) => [...r, ...bad, ...over]);
      const fresh = taken.map((img) => {
        seq += 1;
        return {
          key: `f${seq}`, fileName: img.name, source: img.blob, png: null, thumbUrl: null, processing: true,
          error: null, lowRes: false, matchStatus: null, matches: [], brandId: null, userPicked: false,
          state: 'ready', message: null,
        };
      });
      const all = [...rows, ...fresh];
      setRows(all);
      rematch(all);
      // Standardise one at a time: big photos decode into a lot of memory.
      for (const row of fresh) {
        try {
          // eslint-disable-next-line no-await-in-loop
          const out = await standardizeLogo(row.source);
          const thumbUrl = URL.createObjectURL(out.blob);
          urls.current.add(thumbUrl);
          update(row.key, { png: out.blob, thumbUrl, lowRes: out.lowRes, processing: false, source: null });
        } catch (e) {
          update(row.key, { processing: false, error: e.message || 'Not a readable image', source: null });
        }
      }
    } finally {
      setAdding(false);
    }
  };

  const removeRow = (key) => {
    const row = rows.find((r) => r.key === key);
    if (row?.thumbUrl) { URL.revokeObjectURL(row.thumbUrl); urls.current.delete(row.thumbUrl); }
    const left = rows.filter((r) => r.key !== key);
    setRows(left);
    rematch(left);
  };

  // What each row would do now.
  const firstRowForBrand = new Map();
  rows.forEach((r) => {
    if (r.brandId && !r.error && !firstRowForBrand.has(r.brandId)) firstRowForBrand.set(r.brandId, r.key);
  });
  const view = rows.map((r) => {
    const brand = r.brandId ? brandById.get(r.brandId) : null;
    let label;
    let tone;
    let eligible = false;
    if (r.processing) { label = 'Processing…'; tone = 'muted'; }
    else if (r.error) { label = r.error; tone = 'red'; }
    else if (r.state === 'uploading') { label = 'Uploading…'; tone = 'teal'; }
    else if (r.state === 'uploaded') { label = 'Uploaded'; tone = 'green'; }
    else if (r.state === 'skipped') { label = r.message || 'Skipped — brand already has a logo'; tone = 'amber'; }
    else if (!brand) {
      label = r.matchStatus === 'AMBIGUOUS' ? `${r.matches.length} brands match — choose one`
        : r.matchStatus === 'DUPLICATE' ? 'Duplicate file name — choose a brand or remove'
          : r.matchStatus ? 'No matching brand — choose one' : 'Matching…';
      tone = 'amber';
    } else if (firstRowForBrand.get(r.brandId) !== r.key) { label = 'Brand already used by another file'; tone = 'amber'; }
    else if (r.state === 'failed') { label = `Failed: ${r.message || 'upload error'}`; tone = 'red'; eligible = true; }
    else if (mode === 'MISSING_ONLY' && hasLogo(brand)) { label = 'Will skip — already has a logo'; tone = 'amber'; }
    else { label = r.lowRes ? 'Ready (low resolution source)' : 'Ready'; tone = r.lowRes ? 'amber' : 'teal'; eligible = true; }
    return { ...r, brand, label, tone, eligible };
  });

  const counts = {
    selected: view.length,
    matched: view.filter((r) => r.brand).length,
    unmatched: view.filter((r) => !r.brand && !r.error && !r.processing).length,
    skipped: view.filter((r) => r.state === 'skipped' || r.label.startsWith('Will skip') || r.label.startsWith('Brand already used')).length,
    successful: view.filter((r) => r.state === 'uploaded').length,
    failed: view.filter((r) => r.state === 'failed' || r.error).length,
  };
  const pending = view.filter((r) => r.eligible && r.state !== 'failed');
  const failed = view.filter((r) => r.eligible && r.state === 'failed');

  const upload = async (targets) => {
    if (!targets.length || running) return;
    setRunning(true);
    setProgress({ done: 0, total: targets.length });
    let ok = 0;
    let bad = 0;
    await runPool(targets, LIMITS.concurrency, async (row) => {
      update(row.key, { state: 'uploading', message: null });
      try {
        const res = await uploadBulkBrandLogo(row.brandId, row.png, {
          mode, batchId: batchId.current, fileName: row.fileName, uploadName: recommendedFileName(row.brand?.name),
        });
        if (res?.status === 'SKIPPED') update(row.key, { state: 'skipped', message: res.message || null });
        else { ok += 1; update(row.key, { state: 'uploaded', message: null }); }
      } catch (e) {
        bad += 1;
        update(row.key, { state: 'failed', message: e.message || 'Upload failed' });
      } finally {
        setProgress((p) => ({ ...p, done: p.done + 1 }));
      }
    });
    setRunning(false);
    if (ok) onUploaded?.();
    if (bad) notifyError(`${bad} logo${bad === 1 ? '' : 's'} failed — use Retry failed.`);
    else if (ok) notifySuccess(`${ok} brand logo${ok === 1 ? '' : 's'} uploaded.`);
  };

  const close = () => {
    if (running && !confirm('Uploads are still running. Close anyway? Logos already uploaded are kept.')) return;
    onClose();
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer?.files);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2 sm:p-4">
      <div className="flex max-h-[94dvh] w-full max-w-6xl flex-col rounded-xl border border-admin-border bg-admin-card shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-admin-border px-4 py-3 sm:px-6">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Bulk logo upload</h2>
            <p className="text-xs text-admin-muted">
              Name each file after its brand (e.g. <span className="font-mono">samsung.png</span>). Logos are saved as
              512 × 512 PNG on white, centred with at least 64 px padding.
            </p>
          </div>
          <button type="button" onClick={close} className="rounded-lg p-1.5 text-admin-muted hover:bg-admin-dark" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
              dragging ? 'border-admin-accent bg-[#E5F3F5]' : 'border-admin-border bg-admin-dark/50'
            }`}
          >
            <ImageUp className="h-8 w-8 text-admin-accent" />
            <p className="text-sm text-slate-700">
              Drag & drop logos or a ZIP here, or{' '}
              <button type="button" className="font-semibold text-admin-accent underline" onClick={() => inputRef.current?.click()} disabled={adding || running}>
                browse
              </button>
            </p>
            <p className="text-xs text-admin-muted">
              PNG, JPG, JPEG, WebP or ZIP · up to {LIMITS.maxFiles} images per batch · {Math.round(LIMITS.maxImageBytes / 1048576)} MB per image
            </p>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".png,.jpg,.jpeg,.webp,.zip,image/png,image/jpeg,image/webp,application/zip"
              className="hidden"
              onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }}
            />
            {adding && <p className="text-xs font-medium text-admin-accent">Reading files…</p>}
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {MODES.map((m) => (
              <label key={m.value} className={`flex cursor-pointer gap-2 rounded-lg border px-3 py-2 ${mode === m.value ? 'border-admin-accent bg-[#E5F3F5]' : 'border-admin-border bg-white'}`}>
                <input type="radio" name="bulk-logo-mode" value={m.value} checked={mode === m.value} disabled={running}
                  onChange={() => setMode(m.value)} className="mt-1 accent-[#035C6C]" />
                <span>
                  <span className="block text-sm font-medium text-slate-900">{m.label}{m.value === 'MISSING_ONLY' ? ' (default)' : ''}</span>
                  <span className="block text-xs text-admin-muted">{m.hint}</span>
                </span>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            <Count label="Selected" value={counts.selected} />
            <Count label="Matched" value={counts.matched} tone="teal" />
            <Count label="Unmatched" value={counts.unmatched} tone="amber" />
            <Count label="Skipped" value={counts.skipped} tone="muted" />
            <Count label="Successful" value={counts.successful} tone="green" />
            <Count label="Failed" value={counts.failed} tone="red" />
          </div>

          {progress.total > 0 && (
            <div>
              <div className="mb-1 flex justify-between text-xs text-admin-muted">
                <span>{running ? 'Uploading…' : 'Last run'}</span>
                <span>{progress.done} / {progress.total}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-admin-dark">
                <div className="h-full rounded-full bg-admin-accent transition-all" style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }} />
              </div>
            </div>
          )}

          {rejected.length > 0 && (
            <details className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <summary className="flex cursor-pointer items-center gap-1.5">
                <TriangleAlert className="h-4 w-4" /> {rejected.length} file{rejected.length === 1 ? '' : 's'} not added
              </summary>
              <ul className="mt-1 max-h-32 overflow-y-auto text-xs">
                {rejected.map((r, i) => <li key={`${r.name}-${i}`}><span className="font-mono">{r.name}</span> — {r.reason}</li>)}
              </ul>
            </details>
          )}

          {view.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-admin-border">
              <table className="w-full text-sm">
                <thead className="bg-admin-dark text-left text-xs uppercase tracking-wide text-admin-muted">
                  <tr>
                    <th className="px-3 py-2">Image</th>
                    <th className="px-3 py-2">File name</th>
                    <th className="px-3 py-2">Matched brand</th>
                    <th className="px-3 py-2">Existing logo</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-admin-border bg-white">
                  {view.map((r) => (
                    <tr key={r.key} className="align-top">
                      <td className="px-3 py-2">
                        {r.thumbUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={r.thumbUrl} alt={r.fileName} className="h-12 w-12 rounded-md border border-admin-border bg-white object-contain" />
                        ) : (
                          <div className="h-12 w-12 rounded-md border border-admin-border bg-admin-dark" />
                        )}
                      </td>
                      <td className="max-w-[14rem] break-all px-3 py-2 font-mono text-xs text-slate-700">{r.fileName}</td>
                      <td className="px-3 py-2">
                        <BrandPicker
                          brands={sortedBrands}
                          value={r.brandId}
                          suggested={r.matches}
                          disabled={running || r.state === 'uploaded' || !!r.error}
                          onChange={(id) => update(r.key, { brandId: id, userPicked: true, state: r.state === 'skipped' ? 'ready' : r.state })}
                        />
                      </td>
                      <td className="px-3 py-2">
                        {r.brand && hasLogo(r.brand) ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={r.brand.imageUrl || r.brand.imageBase64} alt={r.brand.name} className="h-12 w-12 rounded-md border border-admin-border bg-white object-contain p-0.5" />
                        ) : (
                          <span className="text-xs text-admin-muted">{r.brand ? 'None' : '—'}</span>
                        )}
                      </td>
                      <td className={`px-3 py-2 text-xs ${{ muted: 'text-admin-muted', red: 'text-red-600', teal: 'text-admin-accent', green: 'text-emerald-700', amber: 'text-amber-700' }[r.tone]}`}>
                        {r.label}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex justify-end gap-1">
                          {r.state === 'failed' && r.eligible && (
                            <button type="button" title="Retry" disabled={running} onClick={() => upload([r])}
                              className="rounded-md p-1.5 text-admin-accent hover:bg-admin-dark disabled:opacity-50">
                              <RotateCcw className="h-4 w-4" />
                            </button>
                          )}
                          <button type="button" title="Remove from batch" disabled={running || r.state === 'uploading'} onClick={() => removeRow(r.key)}
                            className="rounded-md p-1.5 text-admin-muted hover:bg-admin-dark hover:text-red-600 disabled:opacity-50">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-admin-border px-4 py-3 sm:px-6">
          <Button type="button" variant="secondary" onClick={close}>{counts.successful ? 'Done' : 'Cancel'}</Button>
          <Button type="button" variant="secondary" icon={RotateCcw} disabled={running || adding || !failed.length} onClick={() => upload(failed)}>
            Retry failed{failed.length ? ` (${failed.length})` : ''}
          </Button>
          <Button type="button" variant="primary" icon={Upload} disabled={running || adding || !pending.length} onClick={() => upload(pending)}>
            {running ? `Uploading ${progress.done}/${progress.total}…` : `Upload ${pending.length || ''} logo${pending.length === 1 ? '' : 's'}`}
          </Button>
        </div>
      </div>
    </div>
  );
}
