'use client';

/** Buy Home banner carousel (Upgrade Your Business + Professional Device Repair). Shared by Buy Home and the dashboard. */
import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { cx } from '@/components/site/ui';

const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** The admin's Buy banners (each at its own aspect ratio), else the app's Nearby Deals card. */
const HERO_IMAGE = 'https://cdn.neargfix.com/buy&sell-categories-image/Sell-Phone.png';

/** App OwnerBuyHomeScreen carousel: built-in "Upgrade Your Business" + admin BUY banners, auto-scrolling with dots. */
export default function BuyBanner({ banners = [], onBrowse, heroImage }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  // Two slides: the 'Buy Quality Devices & Spares' banner, then Upgrade Your Business.
  const slides = [{ id: '__quality' }, { id: '__hero' }];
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
      <div className="w-full touch-pan-y overflow-hidden rounded-[22px] border border-[#E6EAEE] bg-white shadow-[0_4px_14px_rgba(3,92,108,0.08)] h-[177px] sm:h-[248px] lg:h-[304px]" onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => { drag.x = null; setPaused(false); }}>
        <div className="flex h-full transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `translateX(-${current * 100}%)` }}>
          {slides.map((x, i) => (
            <div key={x.id || x.src} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${count}`} aria-hidden={i === current ? undefined : 'true'} className="h-full w-full shrink-0">
              {x.id === '__quality' ? (
                // The artwork sits whole in the middle; the asset continues its own edges (mirrored) on every side,
                // so it fills the frame at any width with no crop, stretch or gap. Asset = 3× the artwork each way.
                <div className="h-full w-full [container-type:size]">
                  <button type="button" onClick={onBrowse} tabIndex={i === current ? 0 : -1} aria-label="Buy quality devices and spares — explore deals" className="block h-full w-full cursor-pointer" style={{ backgroundImage: 'url("/images/buy-banner-quality.webp")', backgroundRepeat: 'no-repeat', backgroundPosition: 'center', backgroundSize: 'min(300cqw, 900cqh) auto' }} />
                </div>
              ) : x.id === '__hero' ? (
                <div className="relative flex h-full w-full items-center overflow-hidden bg-gradient-to-r from-[#EEF7F7] to-[#E2F1F1] p-5 sm:p-7 lg:px-12">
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
                  <img src={heroImage || HERO_IMAGE} alt="" draggable={false} className="relative z-10 h-[130px] w-[38%] max-w-[360px] object-contain sm:h-[190px] lg:h-[240px]" />
                </div>
              ) : null}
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

