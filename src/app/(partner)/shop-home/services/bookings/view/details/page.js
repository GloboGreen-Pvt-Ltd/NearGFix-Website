'use client';

/**
 * /shop-home/services/bookings/view/details/?id=… — Booking Details for one
 * booking, laid out like the Partner app's TicketDetailScreen (the screen a
 * job card's VIEW opens): header "Booking Details" + tracking-ID pill, then
 * one card — device hero with the status pill, CUSTOMER, DEVICE PHOTOS,
 * ACCESSORIES, MISSING / DAMAGED PARTS, WARRANTY, PRICE SUMMARY, SERVICE INFO,
 * RE-ESTIMATED, INVOICE, TECHNICIAN — and the app's bottom action bar.
 * Opened by the Bookings list's VIEW and by the dashboard's Recent Bookings.
 *
 * Data (no other calls): GET {ORDER_BASE}/repair-bookings/shop/{id}
 * (RepairBookingResponse; device names / photo / variant resolved from
 * master data with enrichWithCatalog + loadVariantOptions), and the repair
 * ticket it points at, GET /tickets/{ticketId} — status, tracking ID,
 * price items, payment, accessories, parts, photos, schedule, technician,
 * invoice number. A booking without a ticket yet shows the booking's own
 * copy of what it has.
 *
 * Actions, mapped to what the web already does: Re-Est → Book Service edit
 * mode (book-service/?edit=<ticketId>, as the Re-Quote page); Resched. →
 * RescheduleModal; Status → ServiceStatusSheet; technician Assign / Change →
 * AssignTechnicianModal; History / Receipt / Barcode → the pages under
 * ../; View Invoice / Generate → the Invoice report / generator. Edit → ../edit
 * (PATCH /tickets/{id}); IMEI "+ Add" stays disabled.
 * Not on the web, so left out: Price Revised, Re-Service, the re-estimate
 * request card, the WhatsApp confirmation card, alt. mobile / email / ID
 * proof (customer lookup) and the device security lock.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { useRouter, useSearchParams } from '@/lib/portalNavigation';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Loader2,
  Check,
  Share2,
  Calculator,
  Calendar,
  CalendarClock,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  FileText,
  Headphones,
  History,
  IndianRupee,
  ListChecks,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  QrCode,
  Receipt,
  RefreshCcw,
  ScanLine,
  ShieldCheck,
  Smartphone,
  TriangleAlert,
  User,
  UserPlus,
  Users,
  Wrench,
} from 'lucide-react';

// Booking Details tabs (reference: Booking Details tab bar). Order as in the Partner App sections.
const DETAIL_TABS = [
  { key: 'customer', label: 'Customer Details', icon: User },
  { key: 'history', label: 'Service History', icon: Clock },
  { key: 'price', label: 'Price Summary', icon: IndianRupee },
  { key: 'info', label: 'Service Info', icon: Wrench },
  { key: 'tech', label: 'Technician', icon: Users },
  { key: 'actions', label: 'Actions', icon: ListChecks },
];

import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import ErrorBanner from '@/components/shop-dashboard/ErrorBanner';
import ImagePreviewModal from '@/components/shop-dashboard/ImagePreviewModal';
import AssignTechnicianModal from '@/components/shop-dashboard/AssignTechnicianModal';
import RescheduleModal from '@/components/shop-dashboard/RescheduleModal';
import RepairDeliveryCard from '@/components/shop-dashboard/RepairDeliveryCard';
import { BookingQrPanel } from '@/components/shop-dashboard/BookingQrPanel';
import ShareReceiptModal from '@/components/shop-dashboard/ShareReceiptModal';
import ServiceStatusSheet from '@/components/shop-dashboard/ServiceStatusSheet';
import { withHash } from '@/components/shop-dashboard/OrdersList';
import { fetchShopBookingDetail, fetchTicket } from '@/lib/shopDashboard';
import { shopRequest } from '@/lib/shopApi';
import { TICKET_BASE } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/toast';
import { bookingEstimatedAmount, formatPickupAddress } from '@/lib/bookingFormat';
import { priceItemsFromTicket } from '@/lib/invoice';
import { bookingRef } from '@/lib/orderStages';
import { buildTimelineGroups } from '@/lib/serviceTimeline';
import { enrichWithCatalog, getDeviceImage, loadVariantOptions, resolveMediaUrl, variantLabel } from '@/lib/deviceImage';

const TEAL = '#035C6C';
// The app's tool-tile colours (TicketDetailScreen HOME_TILE_TONES); icons sit on them at 0.8 opacity.
const TILE_TONES = ['#035C6C', '#0788C9', '#609138', '#E08E00', '#1C3053', '#F32C26', '#357D89', '#0571A8'];
const tone = (i) => `${TILE_TONES[i % TILE_TONES.length]}CC`;
// Section-header and row-icon colour indexes, as the app's ICON_TONE.
const SECTION_TONE = { CUSTOMER: 0, 'DEVICE PHOTOS': 2, ACCESSORIES: 3, 'MISSING / DAMAGED PARTS': 5, WARRANTY: 4, 'PRICE SUMMARY': 3, 'SERVICE INFO': 1, 'RE-ESTIMATED': 7, INVOICE: 0, TECHNICIAN: 4 };
const ROW_TONE = { Name: 0, Mobile: 1, Address: 4, Complaint: 3, 'Est. Time': 1, Delivery: 2, IMEI: 4, Approval: 0, Revised: 2, Services: 3, Original: 4, 'New Delivery': 7 };

// Ticket status -> label + tone (TicketDetailScreen STATUS_VARIANT / TONE).
const STATUS_VARIANT = {
  CREATED: ['Order Placed', 'amber'],
  ASSIGNED: ['Technician Assigned', 'teal'],
  IN_DIAGNOSIS: ['In Diagnosis', 'purple'],
  IN_REPAIR: ['In Service', 'purple'],
  QUOTED: ['Re-Estimated', 'amber'],
  APPROVED: ['Approved', 'teal'],
  READY: ['Ready for Delivery', 'teal'],
  RETURN_DELIVERY: ['Return Delivery', 'amber'],
  INVOICE_GENERATED: ['Billing & Delivery Invoice Generated', 'amber'],
  INVOICE_READY: ['Invoice Sent', 'amber'],
  DELIVERED_PROCESSING: ['Out of Delivery', 'amber'],
  DELIVERED: ['Delivered', 'teal'],
  CANCELLED: ['Cancelled', 'red'],
};
const TONE_STYLE = {
  amber: { bg: 'rgba(245,158,11,0.12)', fg: '#B45309', border: 'rgba(245,158,11,0.35)' },
  teal: { bg: 'rgba(3,92,108,0.12)', fg: TEAL, border: 'rgba(3,92,108,0.35)' },
  purple: { bg: 'rgba(53,125,137,0.12)', fg: TEAL, border: 'rgba(53,125,137,0.35)' },
  red: { bg: 'rgba(220,38,38,0.12)', fg: '#B91C1C', border: 'rgba(220,38,38,0.35)' },
};
// Statuses where the technician has picked the job up (app ACCEPTED_STATUSES).
const ACCEPTED_STATUSES = ['IN_DIAGNOSIS', 'IN_REPAIR', 'QUOTED', 'APPROVED', 'READY', 'INVOICE_GENERATED', 'INVOICE_READY', 'DELIVERED_PROCESSING', 'DELIVERED'];
// Re-Est is open until the repair is done (the Re-Quote page's window).
const RE_ESTIMABLE = ['CREATED', 'ASSIGNED', 'IN_DIAGNOSIS', 'QUOTED', 'APPROVED', 'IN_REPAIR'];
const PHOTO_KEYS = ['front', 'back', 'left', 'right', 'top', 'bottom'];

function humanize(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  return s
    .toLowerCase()
    .split(/[_\s]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const inr = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN')}`;

// App fmtInstant: "Mon Jul 20 2026 1:34 pm".
function fmtInstant(value) {
  const d = value ? new Date(value) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return `${d.toDateString()} ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase()}`;
}
const fmtShortDate = (value) => {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
};

// Warranty text ("3 Months", "1 Year", "15 Days") -> end date from `start`.
function warrantyEnd(start, text) {
  const d = start ? new Date(start) : null;
  const m = String(text || '').match(/(\d+)\s*(day|week|month|year)/i);
  if (!d || Number.isNaN(d.getTime()) || !m) return null;
  const n = Number(m[1]);
  const unit = m[2].toLowerCase();
  const end = new Date(d);
  if (unit === 'day') end.setDate(end.getDate() + n);
  else if (unit === 'week') end.setDate(end.getDate() + n * 7);
  else if (unit === 'month') end.setMonth(end.getMonth() + n);
  else end.setFullYear(end.getFullYear() + n);
  return end;
}

const safeParse = (v) => {
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
};

// Booking photos from the ticket's devicePhotosJson (app utils/bookingPhotos.js).
function photoUrlsOf(ticket) {
  const v = safeParse(ticket?.devicePhotosJson);
  const urlOf = (x) => (typeof x === 'string' ? x : x?.url || x?.uri || '');
  let list = [];
  if (Array.isArray(v)) list = v.map(urlOf);
  else if (v && typeof v === 'object') {
    const keys = [...PHOTO_KEYS, ...Object.keys(v).filter((k) => !PHOTO_KEYS.includes(k) && !/video/i.test(k))];
    list = keys.map((k) => urlOf(v[k]));
  }
  return [...new Set(list.filter((u) => typeof u === 'string' && u.trim()).map((u) => resolveMediaUrl(u) || u))];
}

// The app's paymentFromTicket: null when nothing was collected.
function paymentFromTicket(ticket, total) {
  const amount = Number(ticket?.paymentAmount);
  if (!ticket?.paymentType || !Number.isFinite(amount) || amount <= 0) return null;
  const stored = Number(ticket.balanceAmount);
  const balance = ticket.balanceAmount != null && Number.isFinite(stored) ? Math.max(0, stored) : Math.max(0, (Number(total) || 0) - amount);
  return { label: ticket.paymentType === 'FULL' ? 'Full Payment' : 'Advance Payment', amount, balance };
}

/** "#GTS-138" -> letters dark, digits teal (the app's split tracking ID). */
function TrackingText({ value }) {
  const m = String(value || '').match(/^(#?[A-Za-z-]*?)(\d[\s\S]*)?$/);
  return (
    <>
      {m ? m[1] : value}
      {m?.[2] ? <span className="text-pt-primary">{m[2]}</span> : null}
    </>
  );
}

function SectionHeader({ icon: Icon, label }) {
  return (
    <div className="flex items-center gap-2 px-3.5 pb-[7px] pt-[17px]">
      <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: tone(SECTION_TONE[label] ?? 0) }}>
        <Icon className="h-3 w-3 text-white" aria-hidden="true" />
      </span>
      <span className="text-[12px] font-semibold tracking-[0.08em] text-pt-ink">{label}</span>
      <span className="h-px flex-1 bg-pt-line" aria-hidden="true" />
    </div>
  );
}

function DetailRow({ icon: Icon, label, value, children, full = false }) {
  return (
    <div className="flex items-start gap-2.5 py-[5px]">
      <span className="flex h-[24.5px] w-[24.5px] shrink-0 items-center justify-center rounded-[7px]" style={{ backgroundColor: tone(ROW_TONE[label] ?? 0) }}>
        <Icon className="h-3.5 w-3.5 text-white" aria-hidden="true" />
      </span>
      <span className="w-[78px] shrink-0 pt-1 text-[12px] text-pt-muted">{label}</span>
      <div className="flex min-w-0 flex-1 items-start gap-2 pt-1">
        <span className={cx('min-w-0 flex-1 break-words text-[12px] font-bold text-pt-ink', !full && 'line-clamp-2')}>{value}</span>
        {children}
      </div>
    </div>
  );
}

function Pill({ ok, okLabel = 'Approved', pendingLabel = 'Pending' }) {
  return ok ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-pt-tint px-2 py-0.5 text-[11px] font-semibold text-pt-primary">
      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      {okLabel}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-semibold text-[#B45309]">
      <AlertCircle className="h-3 w-3" aria-hidden="true" />
      {pendingLabel}
    </span>
  );
}

function DisabledPill({ label, title }) {
  return (
    <span title={title} className="shrink-0 cursor-not-allowed rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[11px] font-semibold text-[#9CA3AF]">
      {label}
    </span>
  );
}

function DeviceThumb({ src }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  return (
    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-pt-tint">
      {src && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote catalog photo, not an app asset Next can optimize.
        <img src={src} alt="" onError={() => setBroken(true)} className="h-full w-full object-contain" />
      ) : (
        <Smartphone className="h-6 w-6 text-pt-muted" aria-hidden="true" />
      )}
    </span>
  );
}

/** One bottom-bar tile: 40px disc + label. `href` = link, `onClick` = button, `disabled` greys it with a reason. */
function ActionTile({ icon: Icon, label, color, href, onClick, disabled, title }) {
  const body = (
    <>
      <span className="flex h-10 w-10 items-center justify-center rounded-full" style={{ backgroundColor: disabled ? '#E5E7EB' : color }}>
        <Icon className={cx('h-[18px] w-[18px]', disabled ? 'text-[#9CA3AF]' : 'text-white')} aria-hidden="true" />
      </span>
      <span className={cx('mt-1.5 max-w-full truncate text-[11px] font-semibold', disabled ? 'text-[#9CA3AF]' : 'text-pt-ink')}>{label}</span>
    </>
  );
  const cls = cx('flex min-w-0 flex-col items-center rounded-xl px-1 py-1.5 transition', disabled ? 'cursor-not-allowed' : 'hover:bg-[#F3F4F6] active:opacity-70');
  if (href && !disabled) {
    return (
      <Link href={href} title={title || label} className={cls}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" onClick={disabled ? undefined : onClick} disabled={disabled} title={title || label} className={cls}>
      {body}
    </button>
  );
}

export default function BookingDetailsPage() {
  const id = useSearchParams().get('id');
  const router = useRouter();
  const [booking, setBooking] = useState(null);
  const [ticket, setTicket] = useState(null);
  const [variant, setVariant] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const [barOpen, setBarOpen] = useState(true);
  const [photo, setPhoto] = useState(null);
  const [assigning, setAssigning] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // Partner App return flow: Cancel / Return / Close with a mandatory reason.
  const [tab, setTab] = useState('customer'); // selected section; survives the 10 s live refresh
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [returnSaving, setReturnSaving] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const closePhoto = useCallback(() => setPhoto(null), []);

  useEffect(() => {
    if (!id) return undefined;
    let alive = true;
    setLoading(true);
    setError('');
    fetchShopBookingDetail(id)
      .then(async (data) => {
        if (!data) return;
        // Fill device name/photo from the master catalog, and the variant
        // label from the ram/storage option ids — the booking has only ids.
        const [[enriched], options] = await Promise.all([enrichWithCatalog([data]), loadVariantOptions()]);
        if (!alive) return;
        setBooking(enriched);
        setVariant(variantLabel(data, options));
        if (data.ticketId) {
          fetchTicket(data.ticketId)
            .then((t) => alive && setTicket(t || null))
            .catch(() => {});
        }
      })
      .catch((err) => {
        if (alive) setError(err.message || 'Could not load this booking.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id, reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);
  // Live sync: updates from the Customer, Partner and Employee apps show up on their own
  // (every 10 s while visible, and at once when the tab comes back into focus).
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') setReloadKey((k) => k + 1); };
    const t = setInterval(tick, 10000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ticketId = ticket?.id || booking?.ticketId || null;
  const ref = withHash(bookingRef({ trackingId: ticket?.trackingId, bookingNumber: booking?.bookingNumber, id: booking?.id }) || id);
  const statusKey = String(ticket?.status || '').toUpperCase();
  const delivered = statusKey === 'DELIVERED';

  // Status pill: the ticket's status as the app labels it; before a ticket
  // exists, the booking's current Service History step.
  const timelineLabel = useMemo(() => {
    if (!booking) return '';
    const current = [...buildTimelineGroups(booking).flatMap((g) => g.steps)].reverse().find((s) => s.done);
    return current?.label || humanize(booking.status) || 'Status not available';
  }, [booking]);
  const variantMeta = STATUS_VARIANT[statusKey];
  const statusLabel = variantMeta ? variantMeta[0] : statusKey ? humanize(statusKey) : timelineLabel;
  const statusTone = TONE_STYLE[variantMeta ? variantMeta[1] : 'amber'];

  const brand = booking?.brandName || '';
  const model = booking?.deviceDisplayName || booking?.modelName || ticket?.deviceDisplayName || '';
  const deviceName = model ? (brand && !model.toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} ${model}` : model) : 'Device';
  const specLine = [ticket?.modelNumber || booking?.modelNumber, variant].filter(Boolean).join(' - ');
  const image = booking ? resolveMediaUrl(ticket?.deviceImageUrl) || resolveMediaUrl(booking.deviceImageUrl) || resolveMediaUrl(booking.frontImageUrl) || getDeviceImage(booking) : null;

  const customerName = ticket?.customerName || booking?.customerName || '';
  const phone = ticket?.customerPhone || booking?.customerMobile || '';
  const phoneDigits = String(phone).replace(/\D/g, '').slice(-10);
  const address =
    ticket?.customerAddress || booking?.customerAddress || (booking?.pickupAddress || booking?.pickupAddressText ? formatPickupAddress(booking) : '');

  const photos = useMemo(() => photoUrlsOf(ticket), [ticket]);
  const accessories = String(ticket?.accessories || '')
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
  const flaggedParts = useMemo(() => {
    const list = safeParse(ticket?.missingPartsJson);
    return (Array.isArray(list) ? list : []).filter((p) => p && (p.missing || p.damage));
  }, [ticket]);

  // Price items: the ticket's, else the booking's services.
  const items = useMemo(() => {
    const fromTicket = ticket ? priceItemsFromTicket(ticket) : [];
    const list = fromTicket.length ? fromTicket : (booking?.services || []).map((s) => ({ label: s.serviceName || s.serviceCode, amount: s.estimatedPrice }));
    return list.map((i) => ({ label: i.label || i.serviceName || i.name || 'Service', amount: Number(i.amount ?? i.price ?? 0) || 0, warranty: i.warranty || '' }));
  }, [ticket, booking]);
  const itemsSum = items.reduce((sum, i) => sum + i.amount, 0);
  const total =
    ticket?.estimatedPrice != null
      ? Number(ticket.estimatedPrice)
      : booking
        ? Number(booking.finalAmount ?? booking.estimateAmount ?? bookingEstimatedAmount(booking) ?? itemsSum) || 0
        : 0;
  const payment = paymentFromTicket(ticket, total);
  const warranties = items.filter((i) => /\d/.test(i.warranty) && Number(String(i.warranty).match(/\d+/)?.[0]) > 0);
  const deliveredAt = ticket?.deliveredAt || null;

  const complaint = String(ticket?.issueDescription || booking?.issueSummary || booking?.issueDescription || '')
    .split('\n')
    .filter((l) => !/imei not provided/i.test(l))
    .join('\n')
    .trim();
  const imei = ticket?.imei || booking?.imei || '';
  const approvalRaw = String(ticket?.customerApproval ?? booking?.customerApproval ?? '').toUpperCase();
  const approved = ticket?.customerApproval === true || booking?.customerApproval === true || ['DONE', 'APPROVED', 'TRUE'].includes(approvalRaw);
  const readyAt = ticket?.estimatedReadyAt || booking?.estimatedReadyAt;
  const deliveryAt = ticket?.estimatedDeliveryAt || booking?.estimatedDeliveryAt;

  const hasInvoice = Boolean(ticket?.invoiceNo || ticket?.invoiceId || ticket?.invoiceGeneratedAt);
  const techName = ticket?.assignedTechnicianName || booking?.technicianName || '';
  const techAccepted = Boolean(techName) && ACCEPTED_STATUSES.includes(statusKey);
  const techLocked = delivered || techAccepted;
  const initials = techName
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const label = [ref, deviceName].filter(Boolean).join(' · ');

  function copyRef() {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard
      .writeText(ref)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      })
      .catch(() => {});
  }

  const qid = encodeURIComponent(booking?.id || id || '');
  const noTicket = 'This booking has no repair ticket yet';
  // The app's bottom bar (Edit · Re-Est · Resched. · Status; delivered: Re-Service,
  // which the web lacks), plus History · Receipt · Barcode.
  const tiles = [
    delivered ? null : { key: 'edit', label: 'Edit', icon: Pencil, href: ticketId ? `/shop-home/services/bookings/view/edit/?id=${qid}&ticket=${encodeURIComponent(ticketId)}` : null, disabled: !ticketId || statusKey === 'CANCELLED', title: ticketId ? 'Edit booking details' : noTicket },
    delivered
      ? null
      : {
          key: 'reest',
          label: 'Re-Est',
          icon: Calculator,
          href: ticketId ? `/shop-home/services/bookings/view/re-estimate/?id=${qid}&ticket=${encodeURIComponent(ticketId)}` : null,
          disabled: !ticketId || !RE_ESTIMABLE.includes(statusKey),
          title: !ticketId ? noTicket : RE_ESTIMABLE.includes(statusKey) ? 'Re-estimate this repair' : 'Re-estimate is closed once the repair is ready',
        },
    delivered ? null : { key: 'resched', label: 'Resched.', icon: CalendarClock, onClick: () => setRescheduling(true), disabled: !ticketId, title: ticketId ? 'Change the ready and delivery date & time' : noTicket },
    delivered ? null : { key: 'status', label: 'Status', icon: ListChecks, onClick: () => setStatusOpen(true), disabled: !ticketId, title: ticketId ? 'Update service status' : noTicket },
    { key: 'history', label: 'History', icon: History, href: `/shop-home/services/bookings/view/?id=${qid}` },
    { key: 'receipt', label: 'Receipt', icon: Receipt, href: `/shop-home/services/bookings/view/receipt/?id=${qid}` },
    { key: 'barcode', label: 'Barcode', icon: QrCode, href: `/shop-home/services/bookings/view/qr/?id=${qid}` },
  ].filter(Boolean);

  const CARDX = 'overflow-hidden rounded-xl border border-pt-line bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]';
  const Head = ({ icon: Icon, title, right }) => (
    <div className="mb-4 flex items-center gap-2.5">
      <Icon className="h-5 w-5 shrink-0 text-pt-primary" aria-hidden="true" />
      <h2 className="flex-1 text-pt-sub font-semibold text-pt-ink">{title}</h2>
      {right}
    </div>
  );
  // Compact label / value row (reference: label column + value).
  const KV = ({ label: l, children }) => (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-3 py-2 sm:grid-cols-[150px_minmax(0,1fr)]">
      <dt className="text-pt-label font-medium text-pt-muted">{l}</dt>
      <dd className="min-w-0 break-words text-pt-body text-pt-ink">{children}</dd>
    </div>
  );
  const missingText = flaggedParts.length ? flaggedParts.map((p) => `${p.partName || 'Part'} (${p.damage ? 'Damaged' : 'Missing'})`).join(', ') : booking?.missingDamageParts || '';
  const actionTiles = [
    { key: 'edit', label: 'Edit Booking', icon: Pencil, color: '#035C6C', t: tiles.find((x) => x.key === 'edit') },
    { key: 'reest', label: 'Re-Estimate', icon: Calculator, color: '#0788C9', t: tiles.find((x) => x.key === 'reest') },
    { key: 'price', label: 'Price Revised', icon: Pencil, color: '#609138', t: { href: ticketId ? `/shop-home/services/bookings/view/price-revised/?id=${qid}&ticket=${encodeURIComponent(ticketId)}` : null, disabled: !ticketId || delivered || statusKey === 'CANCELLED', title: 'Revise the service prices' } },
    { key: 'resched', label: 'Reschedule', icon: CalendarClock, color: '#E08E00', t: tiles.find((x) => x.key === 'resched') },
    { key: 'barcode', label: 'QR E-Print', icon: QrCode, color: '#1C3053', t: { onClick: () => setQrOpen(true), title: 'Print QR label' } },
    { key: 'receipt', label: 'Receipt', icon: Share2, color: '#C8211B', t: { onClick: () => setShareOpen(true), title: 'Share the booking receipt' } },
  ].filter((x) => x.t);

  return (
    <div className="-mx-4 -my-5 min-h-[calc(100vh-4rem)] bg-pt-page sm:-mx-6 sm:-my-6">
      <div className="mx-auto max-w-[1280px] px-4 pb-8 pt-4 lg:px-6">
        <div className="mb-4 flex items-center gap-3">
          <button type="button" onClick={() => router.back()} aria-label="Back" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-pt-line bg-white text-pt-ink transition hover:bg-pt-page">
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <h1 className="min-w-0 truncate text-[20px] font-semibold text-pt-ink sm:text-[24px]">Booking Details</h1>
          {booking ? (
            <button type="button" onClick={copyRef} title="Copy tracking ID" className="shrink-0 whitespace-nowrap rounded-full bg-pt-tint px-3 py-1 text-pt-label font-semibold text-pt-primary">
              {copied ? 'Copied' : ref}
            </button>
          ) : null}
        </div>

        {!id ? (
          <EmptyState icon={AlertTriangle} tone="muted" title="No booking selected" description="Open a booking from Recent Bookings or the Bookings list." />
        ) : loading && !booking ? (
          <div className="h-[520px] animate-pulse rounded-xl border border-pt-line bg-white" />
        ) : error ? (
          <ErrorBanner message={error} onRetry={reload} />
        ) : !booking ? (
          <EmptyState icon={AlertTriangle} tone="muted" title="Booking not found" description="We couldn't find this booking." />
        ) : (
          <div className="space-y-4">
            {/* Tabs: only the selected section shows under the device card (state kept across live refreshes). */}
            <nav role="tablist" aria-label="Booking sections" className="flex overflow-x-auto rounded-xl border border-pt-line bg-white p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {DETAIL_TABS.map(({ key, label, icon: Icon }) => {
                const on = tab === key;
                return (
                  <button key={key} type="button" role="tab" aria-selected={on} onClick={() => setTab(key)}
                    className={cx('relative flex min-w-[128px] flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-pt-body font-medium transition', on ? 'bg-pt-tint text-pt-primary after:absolute after:inset-x-3 after:bottom-0 after:h-[2px] after:rounded-full after:bg-pt-primary' : 'text-pt-muted hover:bg-pt-page hover:text-pt-ink')}>
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    <span className="whitespace-nowrap">{label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Device card: device · status | tracking · booked on */}
            <section className={cx(CARDX, 'flex flex-col gap-4 sm:flex-row sm:items-center')}>
              <div className="flex min-w-0 flex-1 items-center gap-4">
                <DeviceThumb src={image} />
                <div className="min-w-0">
                  <p className="break-words text-pt-section font-semibold leading-tight text-pt-ink">{deviceName}</p>
                  <p className="mt-0.5 text-pt-body text-pt-muted">{[specLine, booking.color || ticket?.color].filter(Boolean).join('  |  ')}</p>
                  <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-pt-meta font-semibold uppercase" style={{ backgroundColor: statusTone.bg, color: statusTone.fg, borderColor: statusTone.border }}>
                    {statusKey === 'CANCELLED' ? <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    {statusLabel}
                  </span>
                </div>
              </div>
              <dl className="grid shrink-0 grid-cols-2 gap-6 border-t border-pt-line pt-3 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                <div><dt className="text-pt-label text-pt-muted">Tracking ID</dt><dd className="text-pt-body font-semibold text-pt-primary">{ref}</dd></div>
                <div><dt className="text-pt-label text-pt-muted">Booked on</dt><dd className="text-pt-body font-semibold text-pt-ink">{fmtInstant(booking.createdAt) || '—'}</dd></div>
              </dl>
            </section>

            <div className="space-y-4">
                {tab === 'customer' ? (
                <section className={CARDX}>
                  <Head icon={User} title="Customer Details" right={<button type="button" onClick={() => setBarOpen((x) => !x)} className="inline-flex items-center gap-1 text-pt-label font-semibold text-pt-primary">{barOpen ? 'Hide' : 'Show'}<ChevronDown className={cx('h-4 w-4 transition', barOpen && 'rotate-180')} aria-hidden="true" /></button>} />
                  <div className="flex flex-col gap-4 md:flex-row md:items-start">
                    <dl className="min-w-0 flex-1 divide-y divide-[#F1F2F4]">
                      <KV label="Name">{customerName || '—'}</KV>
                      <KV label="Mobile">{phone || '—'}</KV>
                      {barOpen ? (<>
                        <KV label="Address">{address || 'None'}</KV>
                        <KV label="Accessories">{accessories.length ? accessories.join(', ') : 'None'}</KV>
                        <KV label="Missing Parts">{missingText || 'None reported'}</KV>
                      </>) : null}
                    </dl>
                    {phoneDigits ? (
                      <div className="flex shrink-0 gap-2 md:w-44 md:flex-col">
                        <a href={`tel:${phoneDigits}`} aria-label={`Call ${phone}`} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-[10px] border border-pt-primary bg-white px-4 text-pt-body font-semibold text-pt-primary transition hover:bg-pt-tint md:flex-none"><Phone className="h-4 w-4" aria-hidden="true" />Call</a>
                        <a href={`https://wa.me/91${phoneDigits}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${phone}`} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-[10px] bg-[#25D366] px-4 text-pt-body font-semibold text-white transition hover:brightness-95 md:flex-none"><MessageCircle className="h-4 w-4" aria-hidden="true" />WhatsApp</a>
                      </div>
                    ) : null}
                  </div>
                  {barOpen && photos.length ? (
                    <div className="mt-3 flex gap-2 overflow-x-auto border-t border-[#F1F2F4] pt-3">
                      {photos.map((u) => (
                        <button key={u} type="button" onClick={() => setPhoto(u)} aria-label="View device photo" className="h-16 w-16 shrink-0 overflow-hidden rounded-[10px] border border-pt-line bg-pt-page">
                          {/* eslint-disable-next-line @next/next/no-img-element -- booking photo from the media service. */}
                          <img src={u} alt="" className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </section>
                ) : null}

                {tab === 'price' ? (
                <section className={CARDX}>
                  <Head icon={IndianRupee} title="Price Summary" />
                  <div className="overflow-hidden rounded-[10px] border border-pt-line">
                    <table className="w-full text-pt-body">
                      <thead className="bg-pt-page text-left text-pt-label text-pt-muted">
                        <tr><th className="w-12 px-3 py-2 font-medium">#</th><th className="px-3 py-2 font-medium">Service</th><th className="px-3 py-2 text-right font-medium">Price</th></tr>
                      </thead>
                      <tbody>
                        {items.length ? items.map((it, i) => (
                          <tr key={`${it.label}-${i}`} className="border-t border-pt-line">
                            <td className="px-3 py-2.5 text-pt-muted">{i + 1}</td>
                            <td className="px-3 py-2.5 text-pt-ink">{it.label}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-pt-ink">{inr(it.amount)}</td>
                          </tr>
                        )) : <tr className="border-t border-pt-line"><td colSpan={3} className="px-3 py-2.5 text-pt-muted">No services listed</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  <div className="ml-auto mt-3 w-full space-y-1 sm:max-w-sm">
                    <p className="flex items-center justify-between rounded-[10px] bg-pt-tint px-3 py-2.5"><span className="text-pt-body font-semibold text-pt-ink">Estimated Total</span><span className="tabular-nums text-pt-sub font-semibold text-pt-primary">{inr(total)}</span></p>
                    {payment ? (<>
                      <p className="flex justify-between px-3 py-1 text-pt-body"><span className="text-pt-muted">Amount Paid <span className="text-pt-meta">({payment.label})</span></span><span className="tabular-nums font-medium text-pt-ink">− {inr(payment.amount)}</span></p>
                      <p className="flex justify-between border-t border-pt-line px-3 pt-2 text-pt-body"><span className="font-semibold text-pt-ink">Balance Amount</span><span className={cx('tabular-nums font-semibold', payment.balance > 0 ? 'text-[#B45309]' : 'text-pt-primary')}>{inr(payment.balance)}</span></p>
                    </>) : null}
                  </div>
                </section>
                ) : null}

                {tab === 'info' ? (
                <section className={CARDX}>
                  <Head icon={Wrench} title="Service Info" />
                  <div className="flex flex-col-reverse gap-5 md:flex-row">
                    <dl className="grid min-w-0 flex-1 gap-x-8 lg:grid-cols-2">
                      {booking.serviceMode ? <KV label="Service Type">{humanize(booking.serviceMode)}</KV> : null}
                      {booking.categoryName ? <KV label="Category">{booking.categoryName}</KV> : null}
                      <KV label="Device">{deviceName}</KV>
                      <KV label="Complaint">{complaint || 'Not provided'}</KV>
                      <KV label="Booking Date & Time">{fmtInstant(booking.createdAt) || '—'}</KV>
                      <KV label="Est. Delivery Date & Time">{fmtInstant(deliveryAt || readyAt) || '-'}</KV>
                      {booking.estimatedDurationHours ? <KV label="Estimated Time">{`${booking.estimatedDurationHours} hrs`}</KV> : null}
                      {warranties.length ? <KV label="Warranty">{warranties.map((w) => `${w.label}: ${w.warranty}`).join(', ')}</KV> : null}
                      <KV label="Approval"><Pill ok={approved} /></KV>
                      {imei ? <KV label="IMEI">{imei}</KV> : null}
                      <KV label="Security">{humanize(ticket?.deviceSecurityType || booking.deviceSecurityType) || 'None'}</KV>
                      {accessories.length ? <KV label="Accessories">{accessories.join(', ')}</KV> : null}
                      {missingText ? <KV label="Missing Parts">{missingText}</KV> : null}
                      {ticket?.notes || booking.notes ? <KV label="Notes">{ticket?.notes || booking.notes}</KV> : null}
                    </dl>
                    <div className="flex shrink-0 justify-center md:w-40 md:justify-end">
                      <span className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-xl border border-pt-line bg-pt-page p-2">
                        {image ? (
                          // eslint-disable-next-line @next/next/no-img-element -- remote catalog photo.
                          <img src={image} alt={deviceName} className="h-full w-full object-contain" />
                        ) : <Smartphone className="h-10 w-10 text-pt-muted" aria-hidden="true" />}
                      </span>
                    </div>
                  </div>
                </section>
                ) : null}

                {/* Return Delivery (doorstep repairs): schedule / assign / reschedule, as in the Partner App. */}
                {tab === 'actions' && ticketId ? <RepairDeliveryCard ticketId={ticketId} /> : null}
                {tab === 'history' ? (
                <section className={CARDX}>
                  <Head icon={ListChecks} title="Service History" right={<Link href={`/shop-home/services/bookings/view/?id=${qid}`} className="text-pt-label font-semibold text-pt-primary hover:underline">View full history</Link>} />
                  {(() => {
                    const all = buildTimelineGroups(booking).flatMap((g) => g.steps);
                    let lastDone = -1;
                    all.forEach((s, i) => { if (s.done) lastDone = i; });
                    if (lastDone < 0) return <p className="text-pt-body text-pt-muted">No updates yet.</p>;
                    // Completed steps, then the next few pending ones (the full list is on History).
                    const shown = all.slice(0, Math.min(all.length, lastDone + 4)).filter((s, i) => s.done || i > lastDone);
                    const curIdx = shown.findIndex((s) => !s.done);
                    const fmt = (v) => (v ? new Date(v).toLocaleString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
                    return (
                      <ol>
                        {shown.map((s, i) => {
                          const state = s.done ? 'done' : i === curIdx ? 'current' : 'pending';
                          return (
                            <li key={s.key || i} className="relative flex gap-3 pb-4 last:pb-0">
                              {i < shown.length - 1 ? <span className={cx('absolute left-[11px] top-6 h-[calc(100%-24px)] w-0.5', s.done ? 'bg-pt-success' : 'bg-pt-line')} aria-hidden="true" /> : null}
                              <span className={cx('relative z-[1] flex h-6 w-6 shrink-0 items-center justify-center rounded-full', state === 'done' ? 'bg-pt-success text-white' : state === 'current' ? 'bg-pt-primary text-white ring-4 ring-pt-tint' : 'border-2 border-pt-line bg-white')}>
                                {state === 'done' ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" /> : state === 'current' ? <Clock className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                              </span>
                              <div className="min-w-0 pt-0.5">
                                <p className={cx('text-pt-body font-medium', state === 'pending' ? 'text-pt-muted' : state === 'current' ? 'text-pt-primary' : 'text-pt-ink')}>{s.label}</p>
                                <p className="text-pt-meta text-pt-muted">{s.done ? fmt(s.event?.createdAt) : state === 'current' ? 'In progress' : 'Pending'}</p>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    );
                  })()}
                  {(() => {
                    const recorded = buildTimelineGroups(booking).flatMap((g) => g.steps).filter((s) => s.done).map((s) => s.key);
                    const onReturnPath = ['REPAIR_NOT_COMPLETED', 'CUSTOMER_REJECTED', 'RETURN_DELIVERY'].some((k) => recorded.includes(k));
                    if (!ticketId || delivered || statusKey === 'CANCELLED' || onReturnPath) return null;
                    async function submitReturn() {
                      const note = returnReason.trim();
                      if (note.length < 3 || returnSaving) return;
                      if (!window.confirm('Return device to customer? The booking moves to Return to Customer → Out for Delivery. Deliver it after handover.')) return;
                      setReturnSaving(true);
                      try {
                        await shopRequest(TICKET_BASE(), `/tickets/${encodeURIComponent(ticketId)}/progress-events`, { method: 'POST', body: JSON.stringify({ statusKey: 'CUSTOMER_REJECTED', actor: 'OWNER', note }) });
                        notifySuccess('Return started — Out for Delivery. Mark it delivered after handover.');
                        setReturnOpen(false);
                        setReturnReason('');
                        reload();
                      } catch (e) {
                        notifyError(e, 'Could not update the booking.');
                      } finally {
                        setReturnSaving(false);
                      }
                    }
                    return returnOpen ? (
                      <div className="mt-5 rounded-[10px] border border-[#FECACA] bg-white p-3 sm:max-w-xl">
                        <p className="text-pt-label font-semibold text-[#B91C1C]">Cancel / Return / Close — reason</p>
                        <textarea rows={3} value={returnReason} onChange={(e) => setReturnReason(e.target.value)} placeholder="Why is the device going back? (required)" className="mt-2 w-full resize-none rounded-[10px] border border-pt-line p-2.5 text-pt-body outline-none focus:border-pt-error" />
                        <div className="mt-2 flex justify-end gap-2">
                          <button type="button" disabled={returnSaving} onClick={() => { setReturnOpen(false); setReturnReason(''); }} className="h-10 rounded-[10px] border border-pt-line px-5 text-pt-body font-semibold text-pt-ink hover:bg-pt-page">Back</button>
                          <button type="button" disabled={returnSaving || returnReason.trim().length < 3} onClick={submitReturn} className="flex h-10 items-center justify-center gap-2 rounded-[10px] bg-pt-error px-5 text-pt-body font-semibold text-white disabled:bg-[#FCA5A5]">
                            {returnSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Submit
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-5 flex justify-end border-t border-pt-line pt-4">
                        <button type="button" onClick={() => setReturnOpen(true)} className="h-10 rounded-[10px] border border-pt-error px-5 text-pt-body font-semibold text-pt-error transition hover:bg-pt-error-bg">
                          Cancel / Return / Close
                        </button>
                      </div>
                    );
                  })()}
                </section>
                ) : null}

                {tab === 'tech' ? (
                <section className={CARDX}>
                  <Head icon={Users} title="Technician" />
                  <div className="flex items-center gap-3 rounded-[10px] border border-pt-line p-3">
                    {techName ? <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pt-primary text-pt-label font-semibold text-white">{initials || 'T'}</span> : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-dashed border-pt-muted text-pt-muted"><User className="h-5 w-5" aria-hidden="true" /></span>}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-pt-body font-semibold text-pt-ink">{techName || 'No technician assigned'}</p>
                      <p className="text-pt-label text-pt-muted">{techName ? (techAccepted ? 'Accepted' : 'Waiting for acceptance') : delivered ? 'Delivered without a technician' : 'Assign a technician to start the repair.'}</p>
                    </div>
                    <button type="button" onClick={() => setAssigning(true)} disabled={!ticketId || techLocked} className={cx('inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[10px] px-4 text-pt-body font-semibold transition disabled:cursor-not-allowed disabled:opacity-50', techName ? 'border border-pt-primary bg-white text-pt-primary hover:bg-pt-tint' : 'bg-pt-primary text-white hover:bg-pt-primary-hover')}>
                      {techName ? <RefreshCcw className="h-4 w-4" aria-hidden="true" /> : <UserPlus className="h-4 w-4" aria-hidden="true" />}{techName ? 'Change' : 'Assign'}
                    </button>
                  </div>
                  <div className="mt-4 flex gap-2.5 rounded-[10px] bg-pt-tint p-3">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-pt-primary" aria-hidden="true" />
                    <div>
                      <p className="text-pt-label font-semibold text-pt-ink">Assignment Rules</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-pt-label text-pt-muted">
                        <li>Employee must be checked-in (attendance)</li>
                        <li>Only eligible employees will be shown</li>
                      </ul>
                    </div>
                  </div>
                </section>
                ) : null}

                {/* Invoice (when billed / ready) */}
                {tab === 'actions' && ticketId && (hasInvoice || statusKey === 'READY') ? (
                  <section className={CARDX}>
                    <Head icon={FileText} title="Invoice" />
                    <Link href={hasInvoice ? `/shop-home/services/invoice/report/?ticketId=${encodeURIComponent(ticketId)}` : `/shop-home/services/invoice/generate/?ticketId=${encodeURIComponent(ticketId)}`} className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] border border-pt-primary px-4 text-pt-body font-semibold text-pt-primary hover:bg-pt-tint">
                      <Eye className="h-4 w-4" aria-hidden="true" />{hasInvoice ? `View Invoice ${ticket?.invoiceNo || ''}` : 'Generate Invoice'}
                    </Link>
                  </section>
                ) : null}

                {tab === 'actions' ? (
                <section className={CARDX}>
                  <Head icon={ListChecks} title="Actions" />
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    {actionTiles.map(({ key, label: l, icon: Icon, color, t }) => {
                      const inner = (<><span className="flex h-9 w-9 items-center justify-center rounded-full text-white" style={{ background: t.disabled ? '#D0D5DD' : color }}><Icon className="h-[18px] w-[18px]" aria-hidden="true" /></span><span className={cx('text-pt-label font-medium', t.disabled ? 'text-pt-muted' : 'text-pt-ink')}>{l}</span></>);
                      const cls = cx('flex flex-col items-center gap-2 rounded-[10px] border border-pt-line bg-white px-2 py-4 text-center transition', t.disabled ? 'cursor-not-allowed bg-pt-page opacity-60' : 'hover:border-pt-primary/40 hover:bg-pt-tint');
                      return t.href && !t.disabled ? <Link key={key} href={t.href} title={t.title || l} className={cls}>{inner}</Link> : <button key={key} type="button" onClick={t.onClick} disabled={t.disabled} title={t.title || l} className={cls}>{inner}</button>;
                    })}
                  </div>
                </section>
                ) : null}
            </div>
          </div>
        )}
      </div>

      {qrOpen ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#111111]/60 p-3" role="presentation" onClick={() => setQrOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="QR E-Print" onClick={(e) => e.stopPropagation()} className="flex max-h-[94dvh] w-full max-w-[min(920px,calc(100vw-24px))] flex-col overflow-hidden rounded-xl bg-white shadow-[0_24px_60px_rgba(16,24,40,0.25)]">
            <BookingQrPanel id={booking?.id || id} onClose={() => setQrOpen(false)} />
          </div>
        </div>
      ) : null}
      <ShareReceiptModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        data={booking ? {
          ref,
          statusLabel,
          bookedAt: booking.createdAt,
          customerName,
          phone,
          deviceName,
          color: booking.color || ticket?.color,
          image,
          items,
          accessories,
          missing: flaggedParts.length ? flaggedParts.map((p) => `${p.partName || 'Part'} (${p.damage ? 'Damaged' : 'Missing'})`).join(', ') : booking.missingDamageParts || '',
          deliveryAt,
          total,
          paid: payment ? payment.amount : 0,
        } : null}
      />
      <ImagePreviewModal open={Boolean(photo)} src={photo} title={deviceName} subtitle="Device photo" onClose={closePhoto} />
      <AssignTechnicianModal
        open={assigning}
        ticketId={ticketId}
        currentTechnicianId={ticket?.assignedTechnicianId}
        bookingLabel={label}
        onClose={() => setAssigning(false)}
        onAssigned={(t) => {
          if (t?.id) setTicket((prev) => ({ ...(prev || {}), ...t }));
        }}
      />
      <RescheduleModal
        open={rescheduling}
        ticketId={ticketId}
        bookingLabel={label}
        bookedAt={booking?.createdAt}
        durationHours={booking?.estimatedDurationHours}
        onClose={() => setRescheduling(false)}
        onSaved={(t) => {
          if (t?.id) setTicket((prev) => ({ ...(prev || {}), ...t }));
        }}
      />
      {/* Keyed per ticket so the sheet never shows another booking's steps. */}
      <ServiceStatusSheet
        key={ticketId || 'closed'}
        open={statusOpen && Boolean(ticketId)}
        ticketId={ticketId}
        bookingRef={ref}
        lifecycleStatus={ticket?.status}
        statusLabel={statusLabel}
        onClose={() => setStatusOpen(false)}
        onUpdated={reload}
      />
    </div>
  );
}
