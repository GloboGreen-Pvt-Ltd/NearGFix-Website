'use client';

/**
 * Partner App "Share image" sheet: the booking receipt card and Share to WhatsApp.
 * Shown as a popup from Booking Details › Receipt. All values come from the booking /
 * ticket already loaded on that page plus the shop's public profile.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarClock, CheckCircle2, Hash, Headphones, MessageCircle, Phone, Receipt, TriangleAlert, Wrench, X } from 'lucide-react';

import { Button, IconButton, buttonClass } from '@/components/shop-dashboard/pt';
import { readShopOwner } from '@/lib/shopAuth';
import { getShopPublic } from '@/lib/repairBooking';
import { resolveMediaUrl } from '@/lib/deviceImage';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const fmt = (v) => (v ? new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

export default function ShareReceiptModal({ open, onClose, data }) {
  const [shop, setShop] = useState(null);
  useEffect(() => {
    if (!open || shop) return;
    const id = readShopOwner()?.shopId;
    if (id) getShopPublic(id).then((s) => s && setShop(s)).catch(() => {});
  }, [open, shop]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open || typeof document === 'undefined' || !data) return null;

  const { ref, statusLabel, bookedAt, customerName, phone, deviceName, color, image, items = [], accessories = [], missing, deliveryAt, total, paid } = data;
  const shopName = shop?.name || shop?.shopName || readShopOwner()?.shopName || 'Your Shop';
  const shopPhone = shop?.mobile || shop?.phone || shop?.contactNumber || '';
  const logo = resolveMediaUrl(shop?.logoUrl || shop?.imageUrl || shop?.profileImageUrl) || '/logo.png';
  const balance = Math.max(0, Number(total || 0) - Number(paid || 0));
  const digits = String(phone || '').replace(/\D/g, '').slice(-10);
  const text = [
    `Dear ${customerName || 'Customer'},`,
    `Your device repair booking has been successfully registered with ${shopName}.`,
    `Booking ID: ${ref}`,
    `Device: ${deviceName}${color ? ` (${color})` : ''}`,
    `Repair: ${items.map((i) => `${i.label} ${inr(i.amount)}`).join(', ') || '—'}`,
    `Estimated Delivery: ${deliveryAt ? fmt(deliveryAt) : 'To Be Confirmed'}`,
    `Estimated Total: ${inr(total)} · Paid: ${inr(paid)} · Balance: ${inr(balance)}`,
    shopPhone ? `Shop contact: ${shopName} ${shopPhone}` : `— ${shopName}`,
  ].join('\n');
  const wa = `https://wa.me/${digits ? `91${digits}` : ''}?text=${encodeURIComponent(text)}`;

  const Row = ({ label, children, strong }) => (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <span className={strong ? 'font-semibold text-pt-ink' : 'text-pt-muted'}>{label}</span>
      <span className={strong ? 'text-right text-pt-sub text-pt-primary' : 'min-w-0 text-right font-medium text-pt-ink'}>{children}</span>
    </div>
  );
  const Section = ({ icon: Icon, title, children }) => (
    <div className="border-t border-pt-line px-5 py-4">
      <p className="mb-2 flex items-center gap-1.5 text-pt-meta font-semibold uppercase tracking-wide text-pt-muted"><Icon className="h-4 w-4 text-pt-primary" aria-hidden="true" />{title}</p>
      {children}
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-[#0F172A]/40 sm:items-center sm:p-4" onClick={onClose} role="presentation">
      <div role="dialog" aria-modal="true" aria-label="Share receipt" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94dvh] w-full max-w-[640px] flex-col rounded-t-xl bg-white shadow-pt-pop sm:rounded-xl">
        <div className="flex shrink-0 items-start gap-3 border-b border-pt-line px-5 py-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-pt-tint text-pt-primary"><Receipt className="h-[18px] w-[18px]" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-pt-sub text-pt-ink">Booking Receipt</h2>
            <p className="truncate text-pt-meta text-pt-muted">Share this booking receipt on WhatsApp</p>
          </div>
          <IconButton icon={X} label="Close" variant="text" size="sm" onClick={onClose} />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-pt-page px-4 py-4 sm:px-5">
          {/* The receipt itself — no modal controls inside it. */}
          <article className="overflow-hidden rounded-xl border border-pt-line bg-white text-pt-body">
            <header className="flex items-center gap-3 px-5 py-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- shop logo */}
              <img src={logo} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-pt-line object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-pt-card text-pt-ink">{shopName}</p>
                {shopPhone ? <p className="text-pt-meta text-pt-muted">{shopPhone}</p> : null}
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-pt-success-bg px-2 py-1 text-pt-meta font-medium text-pt-success">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />Service Booking Confirmed
              </span>
            </header>

            <div className="grid grid-cols-2 gap-px border-t border-pt-line bg-pt-line">
              <div className="bg-white px-5 py-3">
                <p className="flex items-center gap-1 text-pt-meta text-pt-muted"><Hash className="h-3.5 w-3.5" aria-hidden="true" />Booking ID</p>
                <p className="font-semibold text-pt-ink">{ref}</p>
                <p className="text-pt-meta text-pt-muted">{statusLabel}</p>
              </div>
              <div className="bg-white px-5 py-3 text-right">
                <p className="text-pt-meta text-pt-muted">Booked on</p>
                <p className="font-medium text-pt-ink">{bookedAt ? fmt(bookedAt) : '—'}</p>
              </div>
            </div>

            <div className="border-t border-pt-line px-5 py-4">
              <p className="text-pt-ink">Dear <span className="font-semibold">{customerName || 'Customer'}</span>,</p>
              <p className="text-pt-label text-pt-muted">Your device repair booking has been successfully registered with <span className="font-medium text-pt-ink">{shopName}</span>.</p>
              {phone ? <p className="mt-1.5 flex items-center gap-1.5 text-pt-label text-pt-muted"><Phone className="h-3.5 w-3.5" aria-hidden="true" />Mobile <span className="font-medium text-pt-ink">{phone}</span></p> : null}
            </div>

            <div className="flex items-center gap-3 border-t border-pt-line px-5 py-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-pt-line bg-pt-page">
                {/* eslint-disable-next-line @next/next/no-img-element -- device image */}
                {image ? <img src={image} alt="" className="h-[88%] w-[88%] object-contain" /> : <Wrench className="h-5 w-5 text-pt-muted" aria-hidden="true" />}
              </span>
              <div className="min-w-0">
                <p className="text-pt-meta text-pt-muted">Device</p>
                <p className="font-semibold leading-tight text-pt-ink">{deviceName}</p>
                {color ? <p className="text-pt-meta text-pt-muted">{color}</p> : null}
              </div>
            </div>

            <Section icon={Wrench} title="Repair Services">
              {items.length ? items.map((it, i) => (
                <div key={`${it.label}-${i}`} className="flex items-start justify-between gap-4 py-1">
                  <span className="min-w-0 text-pt-ink">{i + 1}. {it.label}</span>
                  <span className="shrink-0 font-medium text-pt-ink">{inr(it.amount)}</span>
                </div>
              )) : <p className="text-pt-label text-pt-muted">No services listed</p>}
              <div className="mt-2 space-y-1 border-t border-dashed border-pt-line pt-2 text-pt-label">
                <p className="flex items-start gap-2"><Headphones className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pt-muted" aria-hidden="true" /><span className="w-40 shrink-0 text-pt-muted">Accessories</span><span className="min-w-0 flex-1 text-right font-medium text-pt-ink">{accessories.length ? accessories.join(', ') : 'None'}</span></p>
                <p className="flex items-start gap-2"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pt-muted" aria-hidden="true" /><span className="w-40 shrink-0 text-pt-muted">Missing / Damaged Parts</span><span className="min-w-0 flex-1 text-right font-medium text-pt-ink">{missing || 'None'}</span></p>
                <p className="flex items-start gap-2"><CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pt-muted" aria-hidden="true" /><span className="w-40 shrink-0 text-pt-muted">Estimated Delivery</span><span className="min-w-0 flex-1 text-right font-medium text-pt-ink">{deliveryAt ? fmt(deliveryAt) : 'To Be Confirmed'}</span></p>
              </div>
            </Section>

            <Section icon={Receipt} title="Payment Summary">
              <Row label="Estimated Repair Total">{inr(total)}</Row>
              <Row label="Amount Paid">{inr(paid)}</Row>
              <div className="mt-1 rounded-lg bg-pt-tint px-3"><Row label="Balance Amount" strong>{inr(balance)}</Row></div>
            </Section>

            <footer className="flex items-center gap-3 border-t border-pt-line bg-pt-page px-5 py-3 text-pt-meta text-pt-muted">
              <span className="min-w-0 flex-1">Thank you for choosing <span className="font-medium text-pt-ink">{shopName}</span>! Your trust means a lot to us.{shopPhone ? <> · Contact <span className="font-medium text-pt-ink">{shopPhone}</span></> : null}</span>
              <span className="shrink-0">Powered by <span className="font-semibold text-pt-primary">NearGFix</span></span>
            </footer>
          </article>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-pt-line px-5 py-3">
          <Button variant="outline" onClick={onClose} className="flex-1 sm:flex-none">Close</Button>
          <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass({ className: 'flex-1 sm:flex-none' })}>
            <MessageCircle className="h-[18px] w-[18px]" aria-hidden="true" />Share to WhatsApp
          </a>
        </div>
      </div>
    </div>,
    document.body,
  );
}
