'use client';

/**
 * Partner App "Share image" sheet: the booking receipt card and Share to WhatsApp.
 * Shown as a popup from Booking Details › Receipt. All values come from the booking /
 * ticket already loaded on that page plus the shop's public profile.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarClock, CheckCircle2, Hash, Headphones, MessageCircle, Phone, Receipt, TriangleAlert, Wrench, X } from 'lucide-react';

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

  const Line = ({ icon: Icon, label, value }) => (
    <div className="flex items-start gap-2 py-1 text-[12.5px]">
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#035C6C]" aria-hidden="true" />
      <span className="w-28 shrink-0 text-[#6B7280]">{label}</span>
      <span className="min-w-0 flex-1 font-bold text-[#111111]">{value}</span>
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-[#111111]/60 sm:items-center sm:p-4" onClick={onClose} role="presentation">
      <div role="dialog" aria-modal="true" aria-label="Share image" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94dvh] w-full max-w-[560px] flex-col rounded-t-[28px] bg-white shadow-[0_24px_60px_rgba(16,24,40,0.25)] sm:rounded-[24px]">
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
          <div>
            <h2 className="text-[19px] font-extrabold text-[#111111]">Share image</h2>
            <p className="text-[13px] text-[#6B7280]">Share this booking receipt on WhatsApp</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full bg-[#F3F4F6] p-2 text-[#111111]"><X className="h-4 w-4" /></button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3">
          <div className="space-y-2.5 rounded-[20px] border border-[#E5E7EB] bg-white p-3.5 shadow-[0_2px_10px_rgba(16,24,40,0.06)]">
            <div className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element -- shop logo */}
              <img src={logo} alt="" className="h-9 w-9 rounded-full object-cover" />
              <p className="min-w-0 flex-1 truncate text-[16px] font-extrabold text-[#111111]">{shopName}</p>
              <span className="flex items-center gap-1.5 rounded-xl bg-[#E6F7F0] px-2 py-1">
                <CheckCircle2 className="h-5 w-5 text-[#01AC77]" aria-hidden="true" />
                <span className="leading-tight"><span className="block text-[9px] text-[#047857]">Service Booking</span><span className="block text-[12px] font-extrabold text-[#035C6C]">Confirmed</span></span>
              </span>
            </div>

            <div className="flex items-center gap-2 rounded-xl bg-[#F5FAFB] p-2.5">
              <Hash className="h-4 w-4 text-[#035C6C]" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-[10px] text-[#6B7280]">Booking ID</p>
                <p className="text-[14px] font-extrabold text-[#111111]">{ref}</p>
                {bookedAt ? <p className="text-[10.5px] text-[#6B7280]">Booked on {fmt(bookedAt)}</p> : null}
              </div>
              <span className="rounded-full bg-[#E6F7F0] px-2.5 py-1 text-[11px] font-extrabold text-[#047857]">{statusLabel}</span>
            </div>

            <p className="text-[13px] text-[#111111]">Dear <b>{customerName || 'Customer'}</b>,<br /><span className="text-[12px] text-[#475467]">Your device repair booking has been successfully registered with <b className="text-[#047857]">{shopName}</b>.</span></p>
            {phone ? <span className="inline-flex items-center gap-1 rounded-full bg-[#F3F4F6] px-2.5 py-1 text-[11.5px] text-[#475467]"><Phone className="h-3 w-3" aria-hidden="true" />Mobile <b className="text-[#111111]">{phone}</b></span> : null}

            <div className="flex items-center gap-3 rounded-xl border border-[#E5E7EB] p-2.5">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#E6F7F0]">
                {/* eslint-disable-next-line @next/next/no-img-element -- device image */}
                {image ? <img src={image} alt="" className="h-[88%] w-[88%] object-contain" /> : <Wrench className="h-6 w-6 text-[#01AC77]" />}
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-[#6B7280]">DEVICE</p>
                <p className="text-[14px] font-extrabold leading-tight text-[#111111]">{deviceName}</p>
                {color ? <p className="text-[11.5px] text-[#475467]">{color}</p> : null}
              </div>
            </div>

            <div className="rounded-xl border border-[#E5E7EB] p-2.5">
              <p className="mb-1 flex items-center gap-1.5 text-[10.5px] font-extrabold text-[#035C6C]"><Wrench className="h-3.5 w-3.5" aria-hidden="true" />REPAIR SERVICES</p>
              {items.length ? items.map((it, i) => (
                <div key={`${it.label}-${i}`} className="flex items-center gap-2 py-0.5 text-[13px]">
                  <span className="flex h-5 w-5 items-center justify-center rounded bg-[#E5F3F5] text-[10px] font-extrabold text-[#035C6C]">{i + 1}</span>
                  <span className="min-w-0 flex-1 font-bold text-[#111111]">{it.label}</span>
                  <span className="font-extrabold text-[#111111]">{inr(it.amount)}</span>
                </div>
              )) : <p className="text-[12px] text-[#6B7280]">No services listed</p>}
              <Line icon={Headphones} label="Accessories" value={accessories.length ? accessories.join(', ') : 'None'} />
              <Line icon={TriangleAlert} label="Missing / Damaged Parts" value={missing || 'None'} />
              <div className="mt-1.5 flex items-center gap-2 rounded-lg bg-[#E6F7F0] p-2">
                <CalendarClock className="h-4 w-4 text-[#035C6C]" aria-hidden="true" />
                <span><span className="block text-[9.5px] font-extrabold text-[#047857]">ESTIMATED DELIVERY DATE &amp; TIME</span><span className="block text-[13px] font-extrabold text-[#035C6C]">{deliveryAt ? fmt(deliveryAt) : 'To Be Confirmed'}</span></span>
              </div>
            </div>

            <div className="rounded-xl border border-[#E5E7EB] p-2.5 text-[12.5px]">
              <p className="mb-1 flex items-center gap-1.5 text-[10.5px] font-extrabold text-[#035C6C]"><Receipt className="h-3.5 w-3.5" aria-hidden="true" />PAYMENT SUMMARY</p>
              <p className="flex justify-between py-0.5"><span>Estimated Repair Total</span><b>{inr(total)}</b></p>
              <p className="flex justify-between py-0.5"><span>Amount Paid</span><b>{inr(paid)}</b></p>
              <p className="mt-1 flex justify-between border-t border-[#E5E7EB] pt-1.5 text-[13.5px]"><b>Balance Amount</b><b className="text-[#047857]">{inr(balance)}</b></p>
            </div>

            <div className="flex items-center gap-2.5 rounded-xl border border-[#E5E7EB] p-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element -- shop logo */}
              <img src={logo} alt="" className="h-8 w-8 rounded-full object-cover" />
              <span className="min-w-0 flex-1"><span className="block text-[10px] text-[#6B7280]">Shop Contact</span><span className="block truncate text-[13px] font-extrabold text-[#035C6C]">{shopName}</span></span>
              {shopPhone ? <span className="inline-flex items-center gap-1.5 text-[13px] font-extrabold text-[#111111]"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#01AC77] text-white"><Phone className="h-3 w-3" /></span>{shopPhone}</span> : null}
            </div>

            <div className="flex items-center gap-2 rounded-xl bg-[#035C6C] p-2.5 text-white">
              <span className="min-w-0 flex-1 text-[11.5px]">Thank you for choosing <b>{shopName}</b>!<br /><span className="opacity-90">Your trust means a lot to us. 💚</span></span>
              <span className="rounded-lg bg-white px-2 py-1 text-right leading-tight"><span className="block text-[8.5px] text-[#6B7280]">Powered by</span><span className="block text-[11px] font-extrabold text-[#035C6C]">NearGFix</span></span>
            </div>
          </div>
        </div>

        <div className="border-t border-[#E5E7EB] px-4 py-3">
          <a href={wa} target="_blank" rel="noopener noreferrer" className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#035C6C] text-[16px] font-extrabold text-white hover:bg-[#024A57]">
            <MessageCircle className="h-5 w-5" aria-hidden="true" />Share to WhatsApp
          </a>
        </div>
      </div>
    </div>,
    document.body,
  );
}
