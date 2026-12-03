'use client';

import { ArrowLeft } from 'lucide-react';
import { useRouter } from '@/lib/portalNavigation';
/**
 * PageHeader — the one page banner every dashboard page uses: a plain
 * #F8F8F8 card, 30–34px title, 14–15px subtitle, optional `action` on the
 * right (buttons / a summary pill) and optional `children` under the text
 * (e.g. a month picker). Same size on every page.
 */
export default function PageHeader({ title, subtitle, action, children, back = true }) {
  const router = useRouter();
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {back ? (
            <button type="button" onClick={() => router.back()} aria-label="Back" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-pt-line bg-white text-pt-ink transition hover:bg-pt-page">
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : null}
          <div className="min-w-0">
            <h1 className="break-words text-pt-title text-pt-ink">{title}</h1>
            {subtitle ? <p className="text-pt-body text-pt-muted">{subtitle}</p> : null}
          </div>
        </div>
        {action ? <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
      </div>
      {children ? <div className="mt-4">{children}</div> : null}
    </div>
  );
}
