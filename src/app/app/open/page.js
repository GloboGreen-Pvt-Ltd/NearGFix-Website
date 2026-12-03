'use client';

import { Suspense } from 'react';

/**
 * /app/open/?app=partner&to=buy-order&id=<orderId>&action=<action> — target of the
 * "Continue in Partner App" QR. On a phone it tries the app link for that order; if the
 * app does not open it offers the install page. Carries no customer data or credentials:
 * the app loads the order with the signed-in user's own session (backend checks access).
 */

import { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';

import { useSearchParams } from '@/lib/portalNavigation';
import { APPS, MOBILE_ACTIONS, appLink } from '@/lib/appHandoff';

function AppOpen() {
  const q = useSearchParams();
  const appKey = q?.get('app') === 'employee' ? 'employee' : 'partner';
  const id = q?.get('id');
  const action = q?.get('action');
  const app = APPS[appKey];
  const link = appLink({ app: appKey, id, action });
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!link) return undefined;
    // Try the app; if the page is still visible after a moment, the app is not installed (or has no link support yet).
    window.location.href = link;
    const t = setTimeout(() => setTried(true), 1800);
    return () => clearTimeout(t);
  }, [link]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-white p-6">
      <div className="w-full max-w-sm text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#E5F3F5]"><Smartphone className="h-8 w-8 text-[#035C6C]" /></span>
        <h1 className="mt-4 text-[20px] font-extrabold text-[#111111]">{link ? `Opening the ${app.name}…` : 'This link is not valid'}</h1>
        {link ? <p className="mt-1 text-[14px] text-[#475467]">{MOBILE_ACTIONS[action]?.title} for this order. Sign in with your shop account if asked.</p> : null}
        {link ? <a href={link} className="mt-5 inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#035C6C] text-[15px] font-extrabold text-white">Open {app.name}</a> : null}
        {tried || !link ? (
          <>
            <p className="mt-4 text-[13px] text-[#6B7280]">Don’t have the app yet? Install it, sign in, then scan the QR code again.</p>
            <a href={app.store} className="mt-2 inline-flex h-11 w-full items-center justify-center rounded-xl border-[1.5px] border-[#035C6C] text-[15px] font-extrabold text-[#035C6C]">Install {app.name}</a>
          </>
        ) : null}
      </div>
    </main>
  );
}

// Static export: useSearchParams() needs a Suspense boundary.
export default function AppOpenPage() {
  return (
    <Suspense fallback={null}>
      <AppOpen />
    </Suspense>
  );
}
