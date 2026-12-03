'use client';

import { Suspense } from 'react';
import PickupsBoard from '@/components/shop-dashboard/PickupsBoard';
import { useSearchParams } from '@/lib/portalNavigation';

// Pickup Report = the Pickups board limited to pickup-person work:
// ?employee=<id> (or legacy ?employeeId=&name=) shows that person's pickups,
// no param shows every pickup that has a pickup person assigned.
function PickupReport() {
  const p = useSearchParams();
  const id = p.get('employee') || p.get('employeeId');
  const name = p.get('name') || '';
  return <PickupsBoard personId={id || (name ? 'none' : '*')} personName={name} />;
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PickupReport />
    </Suspense>
  );
}
