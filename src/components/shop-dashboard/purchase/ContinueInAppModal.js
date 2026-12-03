'use client';

/**
 * "Continue in Partner App" — shown instead of a website form for physical steps
 * (inspection, device received, shop handover / TPIN, re-inspection). Shows the order,
 * an order-specific QR (handoff link: order id + action only), Open / Install buttons,
 * and that this page updates by itself when the step is done in the app.
 */

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { RefreshCw, Smartphone, X } from 'lucide-react';

import { APPS, MOBILE_ACTIONS, appLink, handoffUrl } from '@/lib/appHandoff';

export default function ContinueInAppModal({ action, order, onClose }) {
  const meta = MOBILE_ACTIONS[action];
  const app = APPS[meta?.app || 'partner'];
  const [qr, setQr] = useState(null);
  const url = typeof window !== 'undefined' ? handoffUrl(window.location.origin, { id: order?.id, action, app: meta?.app }) : null;

  useEffect(() => {
    let alive = true;
    if (url) QRCode.toDataURL(url, { margin: 1, width: 220, color: { dark: '#035C6C', light: '#FFFFFF' } }).then((d) => alive && setQr(d)).catch(() => setQr(null));
    return () => { alive = false; };
  }, [url]);

  if (!meta || !order) return null;
  const number = `#${String(order.orderNumber || String(order.id).slice(0, 8)).replace(/^#+/, '')}`;
  const price = Number(order.amount ?? order.quotedPrice ?? 0).toLocaleString('en-IN');
  const deep = appLink({ app: meta.app, id: order.id, action });

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="cia-title" className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className="relative w-full max-w-md rounded-t-3xl bg-white p-5 sm:rounded-3xl sm:p-6" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 rounded-full p-1.5 hover:bg-[#F3F4F6]"><X className="h-5 w-5" /></button>
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E5F3F5]"><Smartphone className="h-7 w-7 text-[#035C6C]" /></span>
        <h2 id="cia-title" className="mt-3 text-center text-[19px] font-extrabold text-[#111111]">Continue in {app.name}</h2>
        <p className="mt-1 text-center text-[13.5px] text-[#475467]"><b className="text-[#111111]">{meta.title}.</b> {meta.text}</p>

        <div className="mt-4 rounded-2xl border border-[#E6EAEE] p-3 text-[13.5px]">
          <div className="flex justify-between gap-3"><span className="text-[#6B7280]">Order ID</span><b className="text-[#111111]">{number}</b></div>
          <div className="mt-1 flex justify-between gap-3"><span className="text-[#6B7280]">Product</span><b className="truncate text-right text-[#111111]">{order.productName || order.modelName || 'Device'}</b></div>
          <div className="mt-1 flex justify-between gap-3"><span className="text-[#6B7280]">Quotation</span><b className="text-[#035C6C]">₹{price}</b></div>
        </div>

        <div className="mt-4 flex flex-col items-center">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- generated QR data URL
            <img src={qr} alt={`QR code to open order ${number} in the ${app.name}`} className="h-[180px] w-[180px] rounded-xl border border-[#E6EAEE] p-1.5" />
          ) : <span className="h-[180px] w-[180px] animate-pulse rounded-xl bg-[#F3F4F6]" />}
          <p className="mt-2 text-[13px] font-bold text-[#111111]">Scan QR to Continue</p>
          <p className="text-[12px] text-[#6B7280]">Opens this order in the {app.name} on your phone</p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <a href={deep || url || '#'} className="inline-flex h-11 items-center justify-center rounded-xl bg-[#035C6C] text-[14px] font-extrabold text-white">Open {app.name}</a>
          <a href={app.store} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center justify-center rounded-xl border-[1.5px] border-[#035C6C] text-[14px] font-extrabold text-[#035C6C]">Install {app.name}</a>
        </div>
        <button type="button" onClick={onClose} className="mt-2 h-10 w-full rounded-xl text-[13.5px] font-bold text-[#475467] hover:bg-[#F3F4F6]">Continue Later</button>
        <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[11.5px] text-[#6B7280]"><RefreshCw className="h-3.5 w-3.5" />This page updates automatically when the step is done in the app.</p>
      </div>
    </div>
  );
}
