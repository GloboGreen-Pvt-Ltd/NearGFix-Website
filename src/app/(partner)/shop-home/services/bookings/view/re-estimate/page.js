'use client';

/**
 * /shop-home/services/bookings/view/re-estimate/?id=<booking>&ticket=<ticket> — Re-Estimate.
 *
 * Mirrors the Partner app's ReEstimateScreen: ADDITIONAL issues found during
 * repair, priced on top of the current estimate. Original services stay
 * read-only. One POST /tickets/{id}/re-estimate (items, reason,
 * estimatedDeliveryAt, customerApproved) — the server moves the status by its
 * own re-estimate rules. Supporting photos are added from the app only.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from '@/lib/portalNavigation';
import { ArrowLeft, Camera, ChevronDown, ImageIcon, Circle, CircleCheck, Clock, Loader2, MessageSquarePlus, Search, Smartphone, X } from 'lucide-react';

import { cx } from '@/components/site/ui';
import { Button, Card, IconButton, SectionHeader, buttonClass } from '@/components/shop-dashboard/pt';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { IssueCheckRow, IssueSheet, SelectedIssueRow } from '@/components/shop-dashboard/RepairIssuePieces';
import { iconForRepairCategory, iconForRepairService } from '@/lib/repairIcons';
import { TICKET_BASE, masterApi } from '@/lib/api';
import { shopRequest } from '@/lib/shopApi';
import { fetchTicket } from '@/lib/shopDashboard';
import { priceItemsFromTicket } from '@/lib/invoice';
import { bookingRef } from '@/lib/orderStages';
import { notifyError, notifySuccess } from '@/lib/toast';
import { uploadShopDevicePhoto } from '@/lib/shopBooking';
import { enrichWithCatalog, getDeviceImage, resolveMediaUrl } from '@/lib/deviceImage';

/** Device photo: the ticket's own image, else the catalogue model image, else the category art. */
function useDeviceImage(ticket) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!ticket) return undefined;
    let live = true;
    setSrc(resolveMediaUrl(ticket.deviceImageUrl) || '');
    enrichWithCatalog([ticket])
      .then(([t]) => { if (live) setSrc(resolveMediaUrl(t?.deviceImageUrl) || getDeviceImage(t || ticket) || ''); })
      .catch(() => { if (live) setSrc(getDeviceImage(ticket) || ''); });
    return () => { live = false; };
  }, [ticket]);
  return src;
}


const RE_ESTIMABLE = ['CREATED', 'ASSIGNED', 'IN_DIAGNOSIS', 'QUOTED', 'APPROVED', 'IN_REPAIR'];
const SERVICE_CHARGE_CODE = 'SERVICE_CHARGE';
// Extra repair time on top of the current estimate (0 = keep the delivery time).
const EXTRA_HOURS = [0, 1, 2, 3, 4, 6, 12, 24, 48];
const INPUT = 'w-full rounded-lg border border-pt-line bg-white px-3 py-2.5 text-sm text-pt-ink outline-none placeholder:text-[#9CA3AF] focus:border-pt-primary';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const unwrap = (list) => (Array.isArray(list) ? list : list?.content ?? list?.data ?? []);
const fmtDateTime = (d) => {
  const x = d ? (d instanceof Date ? d : new Date(d)) : null;
  if (!x || Number.isNaN(x.getTime())) return '—';
  return `${x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${x.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })}`;
};
const nameOf = (s) => String(s?.name || s?.serviceName || '').trim();
const ISSUE_FIRST_TILES = 8;
// Partner app TILE_ORDER: these groups first, the rest in catalogue order.
const ISSUE_TILE_ORDER = [/dead|no power/i, /display|screen/i, /battery/i, /motherboard|mainboard|sub-?board/i, /network/i, /security/i];
const issueTileRank = (name) => {
  const i = ISSUE_TILE_ORDER.findIndex((re) => re.test(String(name || '')));
  return i === -1 ? ISSUE_TILE_ORDER.length : i;
};

export default function ReEstimatePage() {
  const router = useRouter();
  const params = useSearchParams();
  const bookingId = params.get('id') || '';
  const ticketId = params.get('ticket') || '';
  const backHref = `/shop-home/services/bookings/view/details/?id=${encodeURIComponent(bookingId)}`;

  const [ticket, setTicket] = useState(null);
  const deviceImg = useDeviceImage(ticket);
  const [catalog, setCatalog] = useState([]);
  const [mainCats, setMainCats] = useState([]);
  const [grouped, setGrouped] = useState([]);
  const [sheetId, setSheetId] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [added, setAdded] = useState([]); // { key, serviceId, serviceCode, serviceName, group, price, charge, warranty, note }
  const [query, setQuery] = useState('');
  const [otherName, setOtherName] = useState('');
  const [reason, setReason] = useState('');
  const [extraHours, setExtraHours] = useState(0);
  const [approvedNow, setApprovedNow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);

  const load = useCallback(async () => {
    if (!ticketId) { setLoadError('This booking has no repair ticket yet.'); setLoading(false); return; }
    setLoading(true);
    setLoadError('');
    try {
      const [t, svcs, cats] = await Promise.all([
        fetchTicket(ticketId),
        masterApi.get('/master/repair-services').then(unwrap).catch(() => []),
        masterApi.get('/master/repair-categories').then(unwrap).catch(() => []),
      ]);
      setTicket(t);
      setCatalog(Array.isArray(svcs) ? svcs : []);
      setMainCats(Array.isArray(cats) ? cats : []);
      // Device-category issue groups (as the app's RepairIssuesPicker): model → categoryId → grouped.
      if (t.brandId && t.modelId) {
        try {
          const models = unwrap(await masterApi.get(`/master/brands/${encodeURIComponent(t.brandId)}/models`));
          const m = models.find((x) => x.id === t.modelId);
          if (m?.categoryId) {
            const g = unwrap(await masterApi.get(`/master/repair-services/grouped?deviceCategoryId=${encodeURIComponent(m.categoryId)}`));
            setGrouped(Array.isArray(g) ? g : []);
          }
        } catch { /* falls back to grouping by repair category */ }
      }
    } catch (e) {
      setLoadError(e?.message || 'Could not load this booking.');
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => { load(); }, [load]);

  const original = useMemo(() => (ticket ? priceItemsFromTicket(ticket) : []), [ticket]);
  const originalTotal = ticket ? Number(ticket.estimatedPrice ?? original.reduce((a, i) => a + (Number(i.amount) || 0), 0)) || 0 : 0;
  const takenIds = useMemo(() => new Set([...original.map((i) => i.id || i.serviceId), ...added.map((x) => x.serviceId)].filter(Boolean)), [original, added]);
  const originalIds = useMemo(() => new Set(original.map((i) => i.id || i.serviceId).filter(Boolean)), [original]);
  const groups = useMemo(() => {
    let list;
    if (grouped.length) {
      const byId = new Map(catalog.map((x) => [x.id, x]));
      list = grouped.map((g) => ({ id: g.id, name: g.name, services: (g.issues || []).map((i) => byId.get(i.id) || i).filter((x) => x?.id) }));
    } else {
      const catName = Object.fromEntries(mainCats.map((c) => [c.id, c.name]));
      const byCat = new Map();
      catalog.forEach((x) => {
        if (!x?.id) return;
        const key = x.categoryId || '__other__';
        if (!byCat.has(key)) byCat.set(key, { id: key, name: catName[key] || 'Other', services: [] });
        byCat.get(key).services.push(x);
      });
      list = Array.from(byCat.values());
    }
    return list
      .map((g, i) => ({ ...g, i, services: g.services.filter((x) => !originalIds.has(x.id)) }))
      .filter((g) => g.services.length)
      .sort((a, b) => issueTileRank(a.name) - issueTileRank(b.name) || a.i - b.i);
  }, [grouped, catalog, mainCats, originalIds]);
  const q = query.trim().toLowerCase();
  const matches = q
    ? groups.flatMap((g) => g.services.filter((x) => nameOf(x).toLowerCase().includes(q) || g.name.toLowerCase().includes(q)).map((x) => ({ x, group: g.name }))).slice(0, 30)
    : [];
  const sheetGroup = sheetId ? groups.find((g) => g.id === sheetId) || null : null;
  const visibleGroups = showAll ? groups : groups.slice(0, ISSUE_FIRST_TILES);
  const addOther = (name) => { if (name.trim()) addItem({ serviceId: null, serviceCode: 'OTHER', serviceName: name.trim(), group: 'Other Issue' }); };
  const toggleIssue = (svc, group) => {
    if (takenIds.has(svc.id)) setAdded((a) => a.filter((x) => x.serviceId !== svc.id));
    else addItem({ serviceId: svc.id, serviceCode: svc.code || svc.serviceCode || null, serviceName: nameOf(svc), group });
  };

  const extra = added.reduce((a, x) => a + (Number(x.price) || 0) + (Number(x.charge) || 0), 0);
  const unpriced = added.filter((x) => String(x.price).trim() === '' || !(Number(x.price) >= 0));
  const revisedTotal = originalTotal + extra;
  const now = useMemo(() => new Date(), []);
  const currentDelivery = ticket?.estimatedDeliveryAt ? new Date(ticket.estimatedDeliveryAt) : null;
  const proposedDelivery = extraHours > 0
    ? new Date(Math.max(now.getTime(), currentDelivery ? currentDelivery.getTime() : now.getTime()) + extraHours * 3600000)
    : null;
  const status = String(ticket?.status || '').toUpperCase();
  const closed = !!ticket && !RE_ESTIMABLE.includes(status);
  const [photos, setPhotos] = useState([]);
  const [uploading, setUploading] = useState(false);
  async function addPhotos(files) {
    const list = Array.from(files || []).filter((f) => f.type.startsWith('image/')).slice(0, 8 - photos.length);
    if (!list.length) return;
    setUploading(true);
    try {
      for (const f of list) {
        const url = await uploadShopDevicePhoto(f, 'reestimate');
        if (url) setPhotos((p) => [...p, url]);
      }
    } catch (e) {
      notifyError(e, 'Could not upload the photo.');
    } finally {
      setUploading(false);
    }
  }
  const reasonText = [
    ...added.map((x) => (x.note?.trim() ? `${x.serviceName}: ${x.note.trim()}` : '')),
    reason.trim(),
  ].filter(Boolean).join('\n') || `Additional work: ${added.filter((x) => x.serviceCode !== SERVICE_CHARGE_CODE).map((x) => x.serviceName).join(', ')}`;
  const canSubmit = added.length > 0 && unpriced.length === 0 && approvedNow && !saving && !closed; // app: customer approval is required
  const hint = !added.length ? 'Add at least one additional issue.'
    : unpriced.length ? `Enter a price for ${unpriced[0].serviceName}.` : !approvedNow ? 'Confirm the customer approved the re-estimate.' : '';
  const dirty = added.length > 0 || !!reason.trim();

  const addItem = (item) => setAdded((a) => [...a, { key: `${Date.now()}-${a.length}`, price: '', charge: '', warranty: '', note: '', ...item }]);
  const patchItem = (key, patch) => setAdded((a) => a.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  async function submit() {
    if (!canSubmit) { setTried(true); return; }
    setSaving(true);
    try {
      await shopRequest(TICKET_BASE(), `/tickets/${encodeURIComponent(ticketId)}/re-estimate`, {
        method: 'POST',
        body: JSON.stringify({
          // Each issue's service charge is its own line, as in the Partner app.
          items: added.flatMap((x) => {
            const line = { id: x.serviceId || null, code: x.serviceCode || null, label: x.serviceName, amount: Number(x.price) || 0, warranty: x.warranty ? `${x.warranty} months` : null };
            const charge = Number(x.charge) || 0;
            return charge > 0 ? [line, { id: null, code: SERVICE_CHARGE_CODE, label: `Service Charge – ${x.serviceName}`, amount: charge, warranty: null }] : [line];
          }),
          reason: reasonText,
          imagesJson: photos.length ? JSON.stringify(photos) : null,
          estimatedDeliveryAt: proposedDelivery ? proposedDelivery.toISOString() : null,
          customerApproved: approvedNow,
        }),
      });
      notifySuccess(approvedNow ? 'Re-estimate submitted — approved by the customer.' : 'Re-estimate submitted — waiting for customer approval.');
      router.push(backHref);
    } catch (e) {
      notifyError(e, e?.status === 409 ? "Another re-estimate is already waiting for the customer's decision." : 'Could not submit the re-estimate.');
    } finally {
      setSaving(false);
    }
  }

  function cancel() {
    if (dirty && !window.confirm('Discard re-estimate? The additional issues will not be saved.')) return;
    router.push(backHref);
  }

  const deviceName = String(ticket?.deviceDisplayName || ticket?.modelName || 'Device').split(' (')[0].split(' · ')[0];

  return (
    <div className="min-h-full bg-pt-page">
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-6 pt-5 lg:px-8">
        <div className="mb-4 flex items-start gap-3">
          <IconButton icon={ArrowLeft} label="Go back" onClick={cancel} />
          <div className="min-w-0">
            <h1 className="text-pt-title text-pt-ink">Re-Estimate</h1>
            <p className="text-pt-body text-pt-muted">Add issues found during repair and price them on top of the current estimate.</p>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-pt-body text-pt-muted"><Loader2 className="h-4 w-4 animate-spin" /> Loading booking…</div>
        ) : loadError ? (
          <ErrorBanner message={loadError} onRetry={ticketId ? load : undefined} />
        ) : ticket ? (
          <>
            {closed ? <div className="mb-3"><ErrorBanner message="Re-estimate is closed once the repair is ready." /></div> : null}
            <Card className="mb-4 flex flex-wrap items-center gap-3 !p-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-pt-page">{deviceImg ? <img src={deviceImg} alt="" className="h-[88%] w-[88%] object-contain" /> : <Smartphone className="h-5 w-5 text-pt-primary" aria-hidden="true" />}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-pt-card text-pt-ink">{deviceName}</p>
                <p className="text-pt-meta text-pt-muted">#{bookingRef(ticket)}{status ? ` · ${status.replace(/_/g, ' ')}` : ''}</p>
              </div>
              <div className="rounded-lg border border-pt-line bg-pt-page px-4 py-2 text-right">
                <p className="text-pt-meta text-pt-muted">Current Estimate</p>
                <p className="text-pt-sub text-pt-primary">{inr(originalTotal)}</p>
              </div>
            </Card>

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
              <div className="min-w-0 space-y-4">
                <Card>
                  <SectionHeader title="Original Estimated Cost" hint="Read-only" />
                  <div className="rounded-lg border border-pt-line bg-pt-page px-3">
                    {original.map((i, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-3 border-b border-pt-line py-2 text-pt-body last:border-0">
                        <span className="min-w-0 text-pt-ink">{idx + 1}. {i.label || i.serviceName || 'Service'}</span>
                        <span className="shrink-0 font-medium text-pt-ink">{inr(i.amount)}</span>
                      </div>
                    ))}
                    <div className={cx('flex justify-between py-2.5 text-pt-body', original.length && 'border-t border-pt-line')}>
                      <span className="font-medium text-pt-muted">Original Estimated Cost</span>
                      <span className="font-semibold text-pt-ink">{inr(originalTotal)}</span>
                    </div>
                  </div>
                </Card>

                <Card>
                  <SectionHeader title={<>Repair Issue <span className="text-pt-error">*</span></>} hint="Click a category to pick issues" />
                  <label className="flex h-11 items-center gap-2 rounded-lg border border-pt-line bg-white px-3 focus-within:border-pt-primary focus-within:ring-2 focus-within:ring-pt-primary/15">
                    <Search className="h-[18px] w-[18px] shrink-0 text-pt-muted" aria-hidden="true" />
                    <input value={query} onChange={(e) => setQuery(e.target.value)} disabled={closed} placeholder="Search issue (e.g. display, battery)" aria-label="Search repair issue"
                      className="min-w-0 flex-1 bg-transparent text-base text-pt-ink outline-none placeholder:text-[#94A3B8] sm:text-pt-body" />
                    {query ? (
                      <button type="button" onClick={() => setQuery('')} aria-label="Clear issue search" className="rounded-full p-0.5 text-pt-muted"><X className="h-4 w-4" aria-hidden="true" /></button>
                    ) : null}
                  </label>

                  {q ? (
                    <div className="mt-3 grid grid-cols-1 gap-1.5">
                      {matches.map(({ x, group }) => (
                        <IssueCheckRow key={x.id} name={nameOf(x)} sub={group} Icon={iconForRepairService(nameOf(x), group)} on={takenIds.has(x.id)} onClick={() => !closed && toggleIssue(x, group)} />
                      ))}
                      {!matches.length ? (
                        <button type="button" disabled={closed} onClick={() => { addOther(query); setQuery(''); }}
                          className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg border border-dashed border-pt-primary bg-pt-tint px-3 text-left text-pt-body text-pt-ink">
                          <MessageSquarePlus className="h-[18px] w-[18px] shrink-0 text-pt-primary" strokeWidth={1.75} aria-hidden="true" />
                          <span className="min-w-0 flex-1">No matching issue — add <span className="font-semibold">“{query.trim()}”</span> as Other Issue</span>
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <>
                      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                        {visibleGroups.map((g) => (
                          <CategoryCard key={g.id} name={g.name} Icon={iconForRepairCategory(g.name)} picked={g.services.filter((x) => takenIds.has(x.id)).length} disabled={closed} onClick={() => setSheetId(g.id)} />
                        ))}
                        <CategoryCard name="Other Issue" Icon={MessageSquarePlus} picked={added.filter((x) => !x.serviceId).length} disabled={closed} onClick={() => setSheetId('__other__')} />
                      </div>
                      {groups.length > ISSUE_FIRST_TILES ? (
                        <button type="button" onClick={() => setShowAll((v) => !v)} className="mx-auto mt-2 flex items-center gap-0.5 rounded-md py-1 text-pt-label font-medium text-pt-primary">
                          {showAll ? 'Show less' : `View All (${groups.length})`}
                          <ChevronDown className={cx('h-4 w-4 transition', showAll && 'rotate-180')} aria-hidden="true" />
                        </button>
                      ) : null}
                      {!groups.length ? <p className="mt-2 text-pt-meta text-pt-muted">No repair issues are set up for this device yet — use Other Issue.</p> : null}
                    </>
                  )}

                  {added.length ? (
                    <div className="mt-4 border-t border-pt-line pt-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-pt-label text-pt-ink">Selected Issues ({added.length})</p>
                        <p className={cx('text-pt-label', extra > 0 ? 'text-pt-primary' : 'text-pt-muted')}>{extra > 0 ? inr(extra) : 'Not Estimated'}</p>
                      </div>
                      <div className="space-y-2">
                        {added.map((x) => (
                          <div key={x.key} className={cx('rounded-[14px]', tried && unpriced.includes(x) && 'ring-1 ring-[#FECACA]')}>
                            <SelectedIssueRow
                              name={x.serviceName}
                              sub={x.group}
                              Icon={x.serviceId ? iconForRepairService(x.serviceName, x.group || '') : MessageSquarePlus}
                              price={x.price}
                              charge={x.charge}
                              warranty={x.warranty}
                              note={x.note}
                              onPrice={(v) => patchItem(x.key, { price: v })}
                              onCharge={(v) => patchItem(x.key, { charge: v })}
                              onWarranty={(v) => patchItem(x.key, { warranty: v })}
                              onNote={(v) => patchItem(x.key, { note: v })}
                              onRemove={() => setAdded((a) => a.filter((y) => y.key !== x.key))}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </Card>

                {sheetGroup ? (
                  <IssueSheet title={sheetGroup.name} Icon={iconForRepairCategory(sheetGroup.name)} onClose={() => setSheetId(null)}>
                    {sheetGroup.services.map((x) => (
                      <IssueCheckRow key={x.id} name={nameOf(x)} Icon={iconForRepairService(nameOf(x), sheetGroup.name)} on={takenIds.has(x.id)}
                        onClick={() => { toggleIssue(x, sheetGroup.name); setSheetId(null); }} />
                    ))}
                  </IssueSheet>
                ) : sheetId === '__other__' ? (
                  <IssueSheet title="Other Issue" Icon={MessageSquarePlus} onClose={() => setSheetId(null)}>
                    <form onSubmit={(e) => { e.preventDefault(); addOther(otherName); setOtherName(''); setSheetId(null); }} className="flex gap-2 p-0.5">
                      <input autoFocus className={INPUT} placeholder="Describe the issue (e.g. Face ID not working)" value={otherName} onChange={(e) => setOtherName(e.target.value)} />
                      <Button type="submit" disabled={!otherName.trim()}>Add</Button>
                    </form>
                  </IssueSheet>
                ) : null}

                <Card>
                  <SectionHeader title="Supporting Photos" hint="Optional" />
                  <div className="grid grid-cols-2 gap-2">
                    <label className={cx(buttonClass({ variant: 'secondary' }), 'cursor-pointer', (closed || uploading) && 'pointer-events-none opacity-50')}>
                      <Camera className="h-[18px] w-[18px]" aria-hidden="true" />Camera
                      <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
                    </label>
                    <label className={cx(buttonClass({ variant: 'secondary' }), 'cursor-pointer', (closed || uploading) && 'pointer-events-none opacity-50')}>
                      <ImageIcon className="h-[18px] w-[18px]" aria-hidden="true" />Gallery
                      <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
                    </label>
                  </div>
                  <p className="mb-2 mt-4 flex items-center text-pt-label text-pt-ink">Technician Uploaded Photos ({photos.length}){uploading ? <Loader2 className="ml-1.5 h-3.5 w-3.5 animate-spin" /> : null}</p>
                  {photos.length ? (
                    <div className="flex flex-wrap gap-2">
                      {photos.map((u) => (
                        <span key={u} className="relative block h-16 w-16 overflow-hidden rounded-lg border border-pt-line">
                          {/* eslint-disable-next-line @next/next/no-img-element -- uploaded photo */}
                          <img src={u} alt="" className="h-full w-full object-cover" />
                          <button type="button" aria-label="Remove photo" onClick={() => setPhotos((p) => p.filter((x) => x !== u))} className="absolute right-0.5 top-0.5 rounded-full bg-white/90 p-0.5"><X className="h-3 w-3" /></button>
                        </span>
                      ))}
                    </div>
                  ) : <p className="rounded-lg border border-dashed border-pt-line px-3 py-3 text-center text-pt-meta text-pt-muted">No photos uploaded by the technician.</p>}
                </Card>
              </div>

              <div className="min-w-0 space-y-4">
                <Card>
                  <SectionHeader title="Additional Repair Time" />
                  <div className="flex flex-wrap gap-2">
                    {EXTRA_HOURS.map((h) => (
                      <button key={h} type="button" onClick={() => setExtraHours(h)} disabled={closed} aria-pressed={extraHours === h}
                        className={cx('h-9 rounded-lg border px-3 text-pt-label transition', extraHours === h ? 'border-pt-primary bg-pt-tint font-semibold text-pt-primary' : 'border-pt-line bg-white text-pt-ink hover:border-pt-primary/50')}>
                        {h === 0 ? 'No change' : `+${h} hr`}
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 space-y-1.5 rounded-lg bg-pt-page px-3 py-2.5 text-pt-label">
                    <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-pt-muted"><Clock className="h-4 w-4" aria-hidden="true" />Current delivery</span><span className="font-medium text-pt-ink">{fmtDateTime(currentDelivery)}</span></div>
                    {proposedDelivery ? <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-pt-warning"><Clock className="h-4 w-4" aria-hidden="true" />Proposed delivery</span><span className="font-medium text-pt-warning">{fmtDateTime(proposedDelivery)}</span></div> : null}
                  </div>
                </Card>

                <Card>
                  <SectionHeader title="Revised Summary" />
                  <div className="space-y-2 text-pt-body">
                    <div className="flex justify-between"><span className="text-pt-muted">Previous Total</span><span className="font-medium text-pt-ink">{inr(originalTotal)}</span></div>
                    <div className="flex justify-between"><span className="text-pt-muted">Adjustment</span><span className="font-medium text-pt-warning">+ {inr(extra)}</span></div>
                  </div>
                  <div className="mt-3 flex items-center justify-between rounded-lg bg-pt-tint px-3 py-2.5">
                    <span className="text-pt-body font-semibold text-pt-ink">Revised Total</span>
                    <span className="text-pt-sub text-pt-primary">{inr(revisedTotal)}</span>
                  </div>
                </Card>

                <Card>
                  <SectionHeader title={<>Customer Re-Estimate Approval <span className="text-pt-error">*</span></>} />
                  <button type="button" onClick={() => setApprovedNow((v) => !v)} disabled={closed} aria-pressed={approvedNow}
                    className={cx('flex w-full items-start gap-2.5 rounded-lg border p-3 text-left transition', approvedNow ? 'border-pt-primary bg-pt-tint' : tried ? 'border-pt-error' : 'border-pt-line hover:border-pt-primary/50')}>
                    {approvedNow ? <CircleCheck className="h-5 w-5 shrink-0 text-pt-primary" aria-hidden="true" /> : <Circle className="h-5 w-5 shrink-0 text-[#CBD5E1]" aria-hidden="true" />}
                    <span>
                      <span className="block text-pt-body font-medium text-pt-ink">Customer approved at the counter</span>
                      <span className="block text-pt-meta text-pt-muted">{approvedNow ? `Approved ${inr(originalTotal)} → ${inr(revisedTotal)}.` : 'Required — confirm the customer approved the re-estimate.'}</span>
                    </span>
                  </button>
                </Card>
              </div>
            </div>

            <div className="sticky bottom-0 z-30 -mx-4 mt-4 border-t border-pt-line bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(15,23,42,0.04)] lg:mx-0 lg:rounded-xl lg:border">
              <div className="flex flex-wrap items-center justify-end gap-2">
                {tried && hint ? <span role="alert" className="mr-auto w-full text-pt-meta font-medium text-pt-error sm:w-auto">{hint}</span> : null}
                <Button variant="outline" onClick={cancel} className="flex-1 sm:flex-none">Cancel</Button>
                <Button onClick={submit} loading={saving} disabled={closed} className="flex-1 sm:flex-none">Submit Re-Estimate</Button>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

function CategoryCard({ name, Icon, picked, disabled, onClick }) {
  const on = picked > 0;
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={on} aria-label={`${name}${on ? `, ${picked} selected` : ''}`}
      className={cx('relative flex min-h-[48px] min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pt-primary/40 disabled:opacity-50',
        on ? 'border-pt-primary bg-pt-tint' : 'border-pt-line bg-white hover:border-pt-primary/50')}>
      <Icon className={cx('h-[18px] w-[18px] shrink-0', on ? 'text-pt-primary' : 'text-pt-muted')} strokeWidth={1.75} aria-hidden="true" />
      <span className={cx('min-w-0 flex-1 text-pt-label leading-tight', on ? 'font-semibold text-pt-primary' : 'text-pt-ink')}>{name}</span>
      {on ? <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-pt-primary px-1.5 text-[11px] font-semibold text-white">{picked}</span> : null}
    </button>
  );
}
