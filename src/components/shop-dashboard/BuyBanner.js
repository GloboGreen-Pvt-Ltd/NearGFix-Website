'use client';

/** Buy Home banner carousel (Upgrade Your Business + Professional Device Repair). Shared by Buy Home and the dashboard. */
import { useEffect, useState } from 'react';
import Link from '@/components/PortalLink';
import { BadgeCheck, ChevronRight, Wrench, Zap } from 'lucide-react';
import { cx } from '@/components/site/ui';

const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** The admin's Buy banners (each at its own aspect ratio), else the app's Nearby Deals card. */
const HERO_IMAGE = 'https://cdn.neargfix.com/buy&sell-categories-image/Sell-Phone.png';
const REPAIR_IMAGE = 'https://cdn.neargfix.com/banner/buy-a6253e97.png'; // admin "Buy" banner (Professional Device Repair)
const REPAIR_HREF = '/shop-home/services/book-service';

/** App OwnerBuyHomeScreen carousel: built-in "Upgrade Your Business" + admin BUY banners, auto-scrolling with dots. */
export default function BuyBanner({ banners = [], onBrowse, heroImage }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const slides = [{ id: '__hero' }, { id: '__repair', src: banners[0]?.src || REPAIR_IMAGE }];
  const count = slides.length;
  const current = Math.min(index, count - 1);

  useEffect(() => {
    if (count < 2 || paused || prefersReducedMotion()) return undefined;
    const t = setTimeout(() => setIndex((i) => (i + 1) % count), 1500); // loops last → first
    return () => clearTimeout(t);
  }, [count, current, paused]);

  const open = (b) => {
    if (b?.link && /^https?:\/\//i.test(b.link)) window.open(b.link, '_blank', 'noopener,noreferrer');
    else onBrowse();
  };

  // Swipe (touch or mouse drag): 40px either way moves one slide, wrapping around.
  const drag = { x: null };
  const onDown = (e) => { drag.x = e.clientX; setPaused(true); };
  const onUp = (e) => {
    if (drag.x != null) {
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 40) setIndex((i) => (i + (dx < 0 ? 1 : -1) + count) % count);
    }
    drag.x = null;
    setPaused(false);
  };

  return (
    <section aria-label="Buy offers" aria-roledescription="carousel" className="flex w-full flex-col items-center" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="w-full touch-pan-y overflow-hidden rounded-[22px] border border-[#E6EAEE] bg-white shadow-[0_4px_14px_rgba(3,92,108,0.08)] sm:h-[200px] lg:h-[230px]" onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => { drag.x = null; setPaused(false); }}>
        <div className="flex h-full transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `translateX(-${current * 100}%)` }}>
          {slides.map((x, i) => (
            <div key={x.id || x.src} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${count}`} aria-hidden={i === current ? undefined : 'true'} className="h-full w-full shrink-0">
              {x.id === '__hero' ? (
                <div className="relative flex aspect-[2/1] w-full items-center overflow-hidden bg-gradient-to-r from-[#EEF7F7] to-[#E2F1F1] p-5 sm:aspect-auto sm:h-full sm:p-7 lg:px-12">
                  <span aria-hidden="true" className="absolute -right-[10%] top-1/2 h-[150%] w-[52%] -translate-y-1/2 rounded-full bg-[#A3D8D3]" />
                  <span aria-hidden="true" className="absolute -right-[18%] top-[35%] h-[150%] w-[50%] rounded-full bg-[#1E6E78]" />
                  <div className="relative z-10 min-w-0 flex-1">
                    <h2 className="text-[20px] font-extrabold leading-tight text-[#111111] sm:text-[28px] lg:text-[32px]">Upgrade Your Business</h2>
                    <p className="mt-1.5 max-w-[340px] text-[13px] text-[#333333] sm:text-[17px]">Get the best deals on pre-owned devices</p>
                    <button type="button" tabIndex={i === current ? 0 : -1} onClick={onBrowse} aria-label="Explore deals" className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#035C6C] px-5 py-2 text-[13.5px] font-extrabold text-white sm:text-[15px]">
                      Explore Deals <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element -- app Buy art on cdn.neargfix.com. */}
                  <img src={heroImage || HERO_IMAGE} alt="" draggable={false} className="relative z-10 h-[120px] w-[38%] max-w-[320px] object-contain sm:h-[160px] lg:h-[190px]" />
                </div>
              ) : (
                // Same frame as Upgrade Your Business: text + Book Now on the left, the banner's repair photo
                // (its right part, full height, undistorted) with the warranty badge on the right.
                <div className="relative flex aspect-[2/1] w-full items-center overflow-hidden bg-gradient-to-r from-white via-[#F7FAFB] to-[#EEF4F6] sm:aspect-auto sm:h-full">
                  <span aria-hidden="true" className="absolute inset-y-0 right-0 w-[44%] max-w-[360px] bg-no-repeat sm:w-[300px] lg:w-[345px]" style={{ backgroundImage: `url("${x.src}")`, backgroundSize: 'auto 100%', backgroundPosition: 'right center' }} />
                  <span aria-hidden="true" className="absolute inset-y-0 right-[calc(min(44%,360px)-48px)] w-12 bg-gradient-to-r from-[#EEF4F6] to-transparent sm:right-[252px] lg:right-[297px]" />
                  <div className="relative z-10 min-w-0 flex-1 p-5 pr-[46%] sm:p-7 sm:pr-[320px] lg:px-12 lg:pr-[370px]">
                    <p className="flex items-center gap-1.5 text-[13px] font-extrabold text-[#111111]"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#035C6C] text-[12px] text-white">G</span>GGFIX <span className="hidden text-[10.5px] font-medium text-[#475467] sm:inline">Your Tech Service Partner</span></p>
                    <h2 className="mt-1 text-[20px] font-extrabold leading-[1.05] text-[#111111] sm:text-[28px] lg:text-[32px]">Professional <span className="block text-[#035C6C]">Device Repair</span></h2>
                    <p className="mt-1 hidden text-[13px] font-medium text-[#111111] sm:block">Original Parts • Expert Technicians • Quick Service</p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <Link href={REPAIR_HREF} tabIndex={i === current ? 0 : -1} className="inline-flex items-center gap-2 rounded-full bg-[#035C6C] px-5 py-2 text-[13.5px] font-extrabold text-white sm:text-[15px]">Book Now <ChevronRight className="h-4 w-4" aria-hidden="true" /></Link>
                      {[[BadgeCheck, 'Original Parts'], [Wrench, 'Expert Technicians'], [Zap, 'Quick Service']].map(([Icon, label]) => (
                        <span key={label} className="hidden items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#111111] shadow-[0_2px_6px_rgba(0,0,0,0.06)] lg:inline-flex"><Icon className="h-4 w-4 text-[#035C6C]" aria-hidden="true" />{label}</span>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      {count > 1 ? (
        <div className="mt-2.5 flex items-center justify-center gap-1.5">
          {slides.map((x, i) => (
            <button key={x.id || x.src} type="button" onClick={() => setIndex(i)} aria-label={`Show banner ${i + 1} of ${count}`} aria-current={i === current ? 'true' : undefined} className={cx('h-2 rounded-full transition-all', i === current ? 'w-5 bg-[#035C6C]' : 'w-2 bg-[#D0D5DD] hover:bg-[#98A2B3]')} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

