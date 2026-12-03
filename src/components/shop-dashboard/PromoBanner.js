'use client';

/**
 * PromoBanner — the Buy Home banner layout as a reusable block (Sell Home, Jobs).
 * Same frame (177 / 248 / 304px, 22px radius), same type scale and background as the Buy banner:
 * HTML text, real CTA link and pills on the left; only the product group is an image on the right,
 * blended into one white + teal-wave background, so nothing is cropped at any width.
 */
import Link from '@/components/PortalLink';
import { ChevronRight } from 'lucide-react';
import { cx } from '@/components/site/ui';

export default function PromoBanner({ title, accent, description, cta, href, pills = [], image, imageAlt = '', brand = null, features = [], ctaIcon: CtaIcon = ChevronRight, fade = 11 }) {
  return (
    <section aria-label={`${title} ${accent}`} className="h-[177px] w-full overflow-hidden rounded-[22px] border border-[#E6EAEE] bg-white shadow-[0_4px_14px_rgba(3,92,108,0.08)] sm:h-[248px] lg:h-[304px]">
      <div className="relative flex h-full w-full items-center overflow-hidden bg-white">
        <span aria-hidden="true" className="absolute -bottom-[38%] -left-[8%] h-[70%] w-[75%] rounded-[50%] bg-[#D7EEEE]" />
        <span aria-hidden="true" className="absolute -bottom-[52%] left-[22%] h-[70%] w-[60%] rounded-[50%] bg-[#BFE3E2]/70" />
        <span aria-hidden="true" className="absolute -top-[40%] right-[8%] h-[70%] w-[45%] rounded-[50%] bg-[#E3F4F3]" />
        <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-center py-3 pl-4 pr-2 sm:pl-7 lg:pl-12">
          {brand || (
          <p className="flex items-center gap-2 text-[11px] text-pt-muted sm:text-[13px] lg:text-[14px]">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-pt-primary text-[10px] font-semibold text-white sm:h-7 sm:w-7 sm:text-[13px]">G</span>
            <span className="font-semibold text-pt-ink">GGFIX</span>
            <span className="hidden border-l border-pt-line pl-2 md:inline">Your Tech Service Partner</span>
          </p>
          )}
          <h2 className={cx('mt-1.5 text-[15px] font-semibold leading-[1.1] text-pt-ink min-[400px]:text-[18px] sm:mt-2 sm:text-[26px]', features.length ? 'lg:text-[26px] xl:text-[30px] 2xl:text-[34px]' : 'lg:text-[32px] xl:text-[38px]')}>{title}<span className="block text-pt-primary">{accent}</span></h2>
          {description ? <p className="mt-1.5 hidden text-[13px] text-pt-ink lg:block xl:text-[15px]">{description}</p> : null}
          {features.length ? (
            <div className="mt-2 hidden gap-2 xl:flex">
              {features.map(([Icon, a, b2]) => (
                <span key={a + b2} className="flex w-[88px] flex-col items-center rounded-xl bg-[#E3F4F3]/80 px-1 py-1.5 text-center text-[11.5px] font-semibold leading-tight text-pt-ink xl:w-[100px]"><Icon className="mb-0.5 h-5 w-5 text-pt-primary" aria-hidden="true" />{a}<br />{b2}</span>
              ))}
            </div>
          ) : null}
          <div className="mt-2.5 flex flex-wrap items-center gap-2 sm:mt-3">
            <Link href={href} className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-full bg-pt-primary px-3 text-[12px] min-[400px]:px-4 min-[400px]:text-[12.5px] font-semibold text-white hover:bg-pt-primary-hover sm:h-10 sm:px-6 sm:text-[15px]">{cta} <CtaIcon className="h-4 w-4" aria-hidden="true" /></Link>
            {pills.map(([Icon, label]) => (
              <span key={label} className="hidden items-center gap-1.5 rounded-full bg-[#E3F4F3] px-3 py-1.5 text-[12.5px] font-semibold text-pt-ink 2xl:inline-flex"><Icon className="h-4 w-4 text-pt-primary" aria-hidden="true" />{label}</span>
            ))}
          </div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- banner product art (local asset). */}
        <img src={image} alt={imageAlt} draggable={false} style={{ '--pb-fade': `linear-gradient(to right, transparent, black ${fade}%)` }} className="relative z-10 h-full w-auto max-w-[46%] shrink-0 object-contain object-right [mask-image:var(--pb-fade)] sm:max-w-[52%] lg:max-w-[56%]" />
      </div>
    </section>
  );
}
