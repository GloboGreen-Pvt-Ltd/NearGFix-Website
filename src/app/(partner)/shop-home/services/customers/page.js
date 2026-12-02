'use client';

/**
 * /shop-home/services/customers — search-first customer screen, the web
 * counterpart of the Partner app's OwnerSearchScreen ("Device, ticket or
 * customer").
 *
 * Data: the same joined booking + ticket rows as the Bookings page
 * (useOrderRows -> GET {ORDER_BASE}/repair-bookings/shop + GET /tickets),
 * matched locally by tracking ID, customer name, mobile or device — with '#'
 * and spaces ignored, as the app does, so "#CSPEN 1386390" finds CSPEN1386390.
 * A result opens the booking's existing Device Details page.
 *
 * With nothing typed, the page lists the shop's customers — everyone who has
 * booked with this shop, built from the same bookings by deriveCustomers()
 * (src/lib/customerDirectory.js, shared with Book Service): name, mobile,
 * booking count, last visit and last device, newest first. A customer opens
 * their bookings (searches their mobile).
 *
 * Recent searches live in this browser only (localStorage, the app's
 * `owner.search.recents` key and 6-item cap); a term is saved on Enter or
 * when a result is opened. Clear removes only that list.
 *
 * Mic uses the browser's Web Speech API and Scan the browser's
 * BarcodeDetector on the camera (booking QR codes encode the tracking ID as
 * plain text — see bookings/view/qr). Both are feature-detected: where the
 * browser lacks one, its button is disabled with an explanation instead of
 * pretending to work.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from '@/components/PortalLink';
import { useRouter } from '@/lib/portalNavigation';
import { ArrowLeft, Camera, ChevronDown, Clock, Loader2, Mic, Phone, Search, Smartphone, User, X } from 'lucide-react';

import { cx } from '@/components/site/ui';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import { useOrderRows, withHash } from '@/components/shop-dashboard/OrdersList';
import { getDeviceImage, resolveMediaUrl } from '@/lib/deviceImage';
import { deriveCustomers } from '@/lib/customerDirectory';
import { buildOrderRows } from '@/lib/orderStages';
import { readShopOwner } from '@/lib/shopAuth';

const MIN_QUERY = 2;
const DEBOUNCE_MS = 350;
// Per shop, so one shop's searched names/numbers never show in another shop's session.
const RECENTS_PREFIX = 'owner.search.recents';
const recentsKey = () => `${RECENTS_PREFIX}:${readShopOwner()?.shopId || 'none'}`;
const MAX_RECENTS = 6;

const norm = (v) => String(v ?? '').toLowerCase().replace(/[#\s]/g, '');

// Ticket status -> label, as the Partner app's booking cards read them.
const STATUS_LABEL = {
  CREATED: 'Service Accepted',
  ASSIGNED: 'Technician Assigned',
  IN_DIAGNOSIS: 'In Diagnosis',
  IN_REPAIR: 'In Service Process',
  QUOTED: 'Re-Estimated',
  APPROVED: 'Customer Approved',
  READY: 'Ready for Delivery',
  INVOICE_GENERATED: 'Invoice Generated',
  INVOICE_READY: 'Invoice Ready',
  DELIVERED_PROCESSING: 'Delivered Processing',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  RETURNED: 'Returned',
};

function readRecents() {
  try {
    const list = JSON.parse(window.localStorage.getItem(recentsKey()) || '[]');
    return Array.isArray(list) ? list.filter((t) => typeof t === 'string') : [];
  } catch {
    return [];
  }
}
function writeRecents(list) {
  try {
    if (list.length) window.localStorage.setItem(recentsKey(), JSON.stringify(list));
    else window.localStorage.removeItem(recentsKey());
  } catch {
    // Storage blocked — recents just won't persist.
  }
}

function deviceNameOf(row) {
  const model = row.deviceDisplayName || row.modelName || '';
  const brand = row.brandName || '';
  if (!model) return 'Device not specified';
  return brand && !model.toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} ${model}` : model;
}

function rowMatches(row, needle) {
  return [row.bookingNumber, row.customerName, row.customerMobile, row.deviceDisplayName, row.modelName, row.brandName, deviceNameOf(row), row.id]
    .filter(Boolean)
    .some((v) => norm(v).includes(needle));
}

export default function CustomersSearchPage() {
  const router = useRouter();
  const { bookings, tickets, loading, error, reload } = useOrderRows();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(null);

  const rows = useMemo(() => buildOrderRows(bookings, tickets), [bookings, tickets]);
  // Partner App Customers: one card per mobile, newest visit first; tap to see their bookings.
  const customers = useMemo(
    () => deriveCustomers(rows).sort((x, y) => new Date(y.lastServiceAt || 0) - new Date(x.lastServiceAt || 0)),
    [rows],
  );
  const q = norm(query);
  const shown = q ? customers.filter((c) => norm(c.name).includes(q) || String(c.phone || '').replace(/\D/g, '').includes(q.replace(/\D/g, '') || '~')) : customers;
  const fmtDay = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

  return (
    <div className="-m-4 min-h-[calc(100vh-4rem)] bg-[#F7F8FA] sm:-m-6">
      <div className="sticky top-0 z-10 border-b border-[#ECECEC] bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-[900px] items-center gap-3">
          <button type="button" onClick={() => router.back()} aria-label="Back" className="text-[#111111]"><ArrowLeft className="h-6 w-6" aria-hidden="true" /></button>
          <h1 className="flex-1 text-[22px] font-extrabold text-[#111111]">Customers</h1>
          <span className="text-[17px] font-bold text-[#475467]">{loading ? '' : customers.length}</span>
        </div>
      </div>

      <div className="mx-auto max-w-[900px] px-4 py-4 sm:px-6">
        <label className="flex h-14 items-center gap-3 rounded-2xl border border-[#E5E7EB] bg-white px-4 shadow-[0_2px_8px_rgba(16,24,40,0.05)] focus-within:border-[#035C6C]">
          <Search className="h-5 w-5 shrink-0 text-[#475467]" aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or mobile..." aria-label="Search customers by name or mobile" className="min-w-0 flex-1 bg-transparent text-[16px] text-[#111111] outline-none placeholder:text-[#98A2B3]" />
          {query ? <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="rounded-full bg-[#F3F3F3] p-1"><X className="h-4 w-4" /></button> : null}
        </label>

        {error ? <div className="mt-3"><ErrorBanner message={error} onRetry={reload} /></div> : null}

        <ul className="mt-4 space-y-3">
          {loading ? [0, 1, 2].map((i) => <li key={i} className="h-[84px] animate-pulse rounded-2xl bg-white" />) : shown.length === 0 ? (
            <li className="pt-8 text-center text-[14px] text-[#98A2B3]">{q ? `No customers match “${query.trim()}”.` : 'No customers yet — people who book with your shop will appear here.'}</li>
          ) : shown.map((c) => {
            const isOpen = open === c.key;
            const list = (c.bookings || []).slice().sort((x, y) => new Date(y.createdAt || 0) - new Date(x.createdAt || 0));
            return (
              <li key={c.key} className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
                <div role="button" tabIndex={0} onClick={() => setOpen(isOpen ? null : c.key)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen(isOpen ? null : c.key))}
                  className="flex cursor-pointer items-center gap-3 px-4 py-3.5 hover:bg-[#FAFBFB]">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#035C6C] text-[18px] font-extrabold text-white">{String(c.name || '?').trim().charAt(0).toUpperCase()}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[17px] font-extrabold text-[#111111]">{c.name || 'Customer'}</span>
                    <span className="block truncate text-[14px] text-[#475467]">{[c.phone, `${c.totalBookings} booking${c.totalBookings === 1 ? '' : 's'}`, fmtDay(c.lastServiceAt)].filter(Boolean).join(' · ')}</span>
                  </span>
                  {c.phone ? (
                    <a href={`tel:${c.phone}`} onClick={(e) => e.stopPropagation()} aria-label={`Call ${c.name}`} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#E5F3F5] text-[#035C6C]"><Phone className="h-5 w-5" aria-hidden="true" /></a>
                  ) : null}
                  <ChevronDown className={cx('h-5 w-5 shrink-0 text-[#475467] transition', isOpen && 'rotate-180')} aria-hidden="true" />
                </div>
                {isOpen ? (
                  <ul className="border-t border-[#F1F2F4]">
                    {list.map((r) => (
                      <li key={r.id} className="border-b border-[#F1F2F4] last:border-b-0">
                        <Link href={`/shop-home/services/bookings/view/details/?id=${encodeURIComponent(r.id)}`} className="flex items-center gap-3 px-4 py-3 hover:bg-[#FAFBFB]">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px]"><b className="text-[#035C6C]">{withHash(r.trackingId || r.bookingNumber || r.id)}</b><span className="font-bold text-[#475467]"> · {r.reServiceOf || r.isReService ? 'Re-Service' : 'Original Service'}</span></span>
                            <span className="block truncate text-[14px] text-[#111111]">{[deviceNameOf(r), r.variant || [r.ramLabel, r.storageLabel].filter(Boolean).join(' + ')].filter(Boolean).join(' · ')}</span>
                          </span>
                          <span className="shrink-0 text-[13.5px] text-[#475467]">{fmtDay(r.createdAt)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function Thumb({ url }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);
  return (
    <span className="flex h-14 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F8F8F8] p-1">
      {url && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element -- device photos are arbitrary catalog URLs.
        <img src={url} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-contain" />
      ) : (
        <Smartphone className="h-5 w-5 text-[#8FA08F]" aria-hidden="true" />
      )}
    </span>
  );
}

function ResultCard({ row, onOpen }) {
  const status = STATUS_LABEL[String(row.ticketStatus || '').toUpperCase()] || row.statusLabel || String(row.status || '').replace(/_/g, ' ');
  const image = resolveMediaUrl(row.deviceImageUrl) || resolveMediaUrl(row.frontImageUrl) || getDeviceImage(row);
  return (
    <Link
      href={`/shop-home/services/bookings/view/details/?id=${encodeURIComponent(row.id)}`}
      onClick={onOpen}
      className="flex items-center gap-3 rounded-2xl border border-[#ECECEC] bg-[#F8F8F8] p-3 transition hover:border-[#ECECEC]"
    >
      <Thumb url={image} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[12px] font-extrabold text-[#024A57]">{withHash(row.bookingNumber || row.id)}</span>
          {status ? (
            <span className="shrink-0 rounded-full bg-[#F3F3F3] px-2 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wide text-[#024A57]">{status}</span>
          ) : null}
        </div>
        <p className="mt-0.5 truncate text-[15px] font-extrabold text-[#111111]">{deviceNameOf(row)}</p>
        <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[12.5px] text-[#666666]">
          <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{row.customerName || 'Customer'}</span>
          {row.customerMobile ? (
            <>
              <Phone className="ml-2 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="shrink-0">{row.customerMobile}</span>
            </>
          ) : null}
        </p>
      </div>
    </Link>
  );
}

/* -------------------------------------------------------------------------- */
/* Voice + scan                                                                */
/* -------------------------------------------------------------------------- */

const ICON_BTN = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F3F3F3] text-[#024A57] transition hover:bg-[#F3F3F3] disabled:cursor-not-allowed disabled:opacity-40';

function VoiceButton({ onResult }) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef(null);

  useEffect(() => {
    setSupported(Boolean(window.SpeechRecognition || window.webkitSpeechRecognition));
    return () => recRef.current?.abort();
  }, []);

  function toggle() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) return;
    const rec = new Rec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const text = e.results?.[0]?.[0]?.transcript?.trim();
      if (text) onResult(text);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={!supported}
      aria-label={listening ? 'Stop listening' : 'Search by voice'}
      title={supported ? (listening ? 'Listening… tap to stop' : 'Search by voice') : 'Voice search isn’t supported in this browser'}
      className={cx(ICON_BTN, listening && 'animate-pulse bg-[#024A57] text-white hover:bg-[#024A57]')}
    >
      <Mic className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

function ScanButton({ onOpen }) {
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    setSupported(Boolean(window.BarcodeDetector && navigator.mediaDevices?.getUserMedia));
  }, []);
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={!supported}
      aria-label="Scan a booking QR or barcode"
      title={supported ? 'Scan a booking QR or barcode' : 'Camera scanning isn’t supported in this browser'}
      className={ICON_BTN}
    >
      <Camera className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

function ScanDialog({ onClose, onCode }) {
  const videoRef = useRef(null);
  const [error, setError] = useState('');
  // Latest callbacks without restarting the camera on every parent render.
  const handlers = useRef({ onClose, onCode });
  handlers.current = { onClose, onCode };

  useEffect(() => {
    let stream;
    let timer;
    let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stopped) return;
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();
        const detector = new window.BarcodeDetector();
        const tick = async () => {
          if (stopped) return;
          try {
            const codes = await detector.detect(video);
            const value = codes?.[0]?.rawValue?.trim();
            if (value) {
              handlers.current.onCode(value);
              return;
            }
          } catch {
            // Frame not ready — try the next one.
          }
          timer = setTimeout(tick, 250);
        };
        tick();
      } catch (err) {
        if (!stopped) setError(err?.name === 'NotAllowedError' ? 'Camera access was blocked. Allow the camera for this site and try again.' : 'Could not start the camera.');
      }
    })();
    const onKey = (e) => e.key === 'Escape' && handlers.current.onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-[#0B1739]/60 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Scan booking code"
        onMouseDown={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full overflow-y-auto rounded-t-[28px] bg-white pb-[env(safe-area-inset-bottom)] sm:max-w-[480px] sm:rounded-[24px] sm:pb-0"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <div>
            <p className="text-[16px] font-extrabold text-[#111111]">Scan booking code</p>
            <p className="text-[12.5px] text-[#666666]">Point the camera at the booking’s QR or barcode.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 rounded-full p-2.5 text-[#98A2B3] sm:p-1.5 hover:bg-[#F3F3F3] hover:text-[#344054]">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="relative aspect-square max-h-[70dvh] bg-black sm:aspect-[4/3]">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption -- live camera preview, no audio track. */}
          <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
          {error ? (
            <p className="absolute inset-x-4 top-1/2 -translate-y-1/2 rounded-xl bg-white/95 px-4 py-3 text-center text-[13px] font-semibold text-[#B42318]">{error}</p>
          ) : (
            <span className="pointer-events-none absolute inset-[18%] rounded-2xl border-2 border-white/80" aria-hidden="true" />
          )}
        </div>
      </div>
    </div>
  );
}
