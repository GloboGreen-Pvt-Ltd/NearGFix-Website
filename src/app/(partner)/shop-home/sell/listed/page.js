'use client';

/**
 * /shop-home/sell/listed/ — Partner App SellListingSuccessScreen: a party-popper
 * burst, the green verified badge with rays, "Listing Published!", the listing
 * card (photo, title, Active, specs, price, Listing ID with copy) and
 * My Listings / View Listing / Back to Sell Home. Every action clears the draft.
 */

import { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Copy, Eye, House, LayoutList, Package, Rocket } from 'lucide-react';

import { SellLoading, SellMissingDraft, SellShell } from '@/components/shop-dashboard/SellStep';
import { useRouter } from '@/lib/portalNavigation';
import { clearSellDraft, useSellDraft } from '@/lib/sellListing';
import { notifySuccess } from '@/lib/toast';

const COLORS = ['#01AC77', '#F5B70A', '#035C6C', '#5BE3A8', '#EF4444', '#2F6FE0'];

/** Party popper: ~70 pieces fly up and fall once (CSS only; off for reduced motion). */
function Confetti() {
  const pieces = useMemo(
    () => Array.from({ length: 70 }, (_, i) => ({
      left: 50 + (Math.random() - 0.5) * 30,
      dx: (Math.random() - 0.5) * 900,
      dy: -(220 + Math.random() * 380),
      rot: Math.random() * 720 - 360,
      delay: Math.random() * 0.15,
      w: 6 + Math.random() * 6,
      h: 8 + Math.random() * 10,
      color: COLORS[i % COLORS.length],
      round: i % 4 === 0,
    })),
    [],
  );
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 overflow-hidden motion-reduce:hidden">
      <style>{`@keyframes ngf-pop{0%{transform:translate(0,0) rotate(0);opacity:1}55%{transform:translate(var(--dx),var(--dy)) rotate(var(--rot));opacity:1}100%{transform:translate(calc(var(--dx)*1.15),calc(var(--dy)*-1.4)) rotate(calc(var(--rot)*2));opacity:0}}`}</style>
      {pieces.map((p, i) => (
        <span
          key={i}
          className="absolute bottom-[30%]"
          style={{ left: `${p.left}%`, width: p.w, height: p.h, background: p.color, borderRadius: p.round ? '50%' : 2, '--dx': `${p.dx}px`, '--dy': `${p.dy}px`, '--rot': `${p.rot}deg`, animation: `ngf-pop 2.4s cubic-bezier(.15,.7,.3,1) ${p.delay}s forwards` }}
        />
      ))}
    </div>
  );
}

/** The app's badge: green circle with a verified tick on a pill base, rays around it. */
function Badge() {
  const rays = [[-150, -60, '#01AC77'], [-185, -15, '#F5B70A'], [-120, 10, '#01AC77'], [-205, 55, '#F5B70A'], [150, -60, '#01AC77'], [185, -15, '#F5B70A'], [205, 45, '#01AC77']];
  return (
    <div className="relative mx-auto h-[190px] w-[320px]" aria-hidden="true">
      {rays.map(([x, y, c], i) => (
        <span key={i} className="absolute left-1/2 top-[70px] h-[5px] w-[22px] rounded-full" style={{ background: c, transform: `translate(${x / 2}px, ${y}px) rotate(${x < 0 ? 40 : -40}deg)` }} />
      ))}
      <span className="absolute bottom-[14px] left-1/2 h-[30px] w-[175px] -translate-x-1/2 rounded-[14px] bg-[#7FDCB8]" />
      <span className="absolute bottom-[28px] left-1/2 flex h-[112px] w-[112px] -translate-x-1/2 items-center justify-center rounded-full bg-[#20A877] shadow-[0_8px_20px_rgba(1,172,119,0.25)]">
        <BadgeCheck className="h-[62px] w-[62px] text-white" strokeWidth={2.2} />
      </span>
    </div>
  );
}

export default function ListedPage() {
  const router = useRouter();
  const draft = useSellDraft();
  const listed = draft?.listed;
  const [pop, setPop] = useState(false);
  useEffect(() => {
    if (!listed) return undefined;
    setPop(true);
    const t = setTimeout(() => setPop(false), 3200);
    return () => clearTimeout(t);
  }, [listed]);

  if (draft === undefined) return <SellShell title="Listing Published"><SellLoading /></SellShell>;
  if (!listed) return <SellShell title="Listing Published"><SellMissingDraft /></SellShell>;

  const shortId = listed.id ? String(listed.id).replace(/-/g, '').slice(0, 10).toUpperCase() : null;
  const go = (href) => {
    clearSellDraft();
    router.push(href);
  };
  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(`#${shortId}`);
      notifySuccess('Listing ID copied');
    } catch {
      /* clipboard blocked — the ID is on screen */
    }
  };
  const actions = [
    { label: 'My Listings', Icon: LayoutList, href: '/shop-home/sell/my-listings/?tab=ACTIVE' },
    { label: 'View Listing', Icon: Eye, href: listed.id ? `/shop-home/sell/listing/?id=${encodeURIComponent(listed.id)}` : '/shop-home/sell/my-listings/?tab=ACTIVE' },
    { label: 'Back to Sell Home', Icon: House, href: '/shop-home/sell/select-brand/' },
  ];

  return (
    <div className="relative -m-4 min-h-full overflow-hidden bg-white sm:-m-6">
      {pop ? <Confetti /> : null}
      <div className="absolute inset-x-0 top-0 h-[300px] bg-[#EAF7F2] [clip-path:ellipse(85%_100%_at_50%_0%)]" aria-hidden="true" />
      <div className="absolute inset-x-0 bottom-0 h-[220px] bg-[#D8F1E7] [clip-path:ellipse(90%_100%_at_50%_100%)]" aria-hidden="true" />

      <div className="relative mx-auto w-full max-w-[560px] px-4 pb-24 pt-8">
        <Badge />
        <h1 className="mt-2 text-center text-[30px] font-semibold tracking-tight text-[#0B2E24] sm:text-[36px]">Listing Published!</h1>
        <p className="mt-4 flex items-center justify-center gap-2 rounded-full bg-pt-success-bg px-4 py-3 text-center text-[14px] font-semibold text-pt-ink sm:text-[15px]">
          <Rocket className="h-5 w-5 shrink-0 text-pt-success" aria-hidden="true" /> Your item is now live on the marketplace.
        </p>

        <div className="mt-5 rounded-xl border border-pt-line bg-white p-4 shadow-[0_6px_20px_rgba(0,0,0,0.06)]">
          <div className="flex gap-3.5">
            <span className="flex h-[96px] w-[96px] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F3F5F4]">
              {listed.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- uploaded listing photo.
                <img src={listed.image} alt="" className="h-full w-full object-cover" />
              ) : (
                <Package className="h-8 w-8 text-pt-primary/60" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-start gap-2">
                <p className="min-w-0 flex-1 text-[17px] font-semibold leading-snug text-pt-ink">{listed.title}</p>
                <span className="shrink-0 rounded-full bg-pt-success-bg px-2.5 py-0.5 text-[12px] font-semibold text-pt-success">Active</span>
              </div>
              {listed.specs ? <p className="mt-1 text-[13px] text-pt-muted">{listed.specs}</p> : null}
              <p className="mt-1 text-[24px] font-semibold text-pt-success">₹{Number(listed.price || 0).toLocaleString('en-IN')}</p>
            </div>
          </div>
          {shortId ? (
            <div className="mt-3 flex items-center gap-2.5 rounded-xl bg-[#F7F8FA] px-3 py-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-pt-success-bg"><svg viewBox="0 0 24 24" className="h-4 w-4 text-pt-success" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z" /><circle cx="7.5" cy="7.5" r="1" /></svg></span>
              <span className="flex-1 text-[14px] text-pt-muted">Listing ID</span>
              <span className="text-[14px] font-semibold text-pt-ink">#{shortId}</span>
              <button type="button" onClick={copyId} aria-label="Copy listing ID" className="rounded-lg border border-pt-line bg-white p-1.5 text-pt-success"><Copy className="h-4 w-4" /></button>
            </div>
          ) : null}
        </div>

        <div className="mt-5 grid grid-cols-3 gap-3">
          {actions.map(({ label, Icon, href }) => (
            <button key={label} type="button" onClick={() => go(href)} className="flex flex-col items-center rounded-xl border border-pt-line bg-white px-2 py-4 text-center shadow-[0_4px_14px_rgba(0,0,0,0.05)] transition hover:-translate-y-0.5">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-pt-success-bg text-pt-success"><Icon className="h-6 w-6" aria-hidden="true" /></span>
              <span className="mt-2.5 text-[13.5px] font-semibold leading-tight text-pt-ink sm:text-[14.5px]">{label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
