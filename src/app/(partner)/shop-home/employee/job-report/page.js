'use client';

import { Suspense } from 'react';
import BookingsBoard from '@/components/shop-dashboard/BookingsBoard';
import { useSearchParams } from '@/lib/portalNavigation';

// Job Report = the Jobs board (same rail, tiles, search) limited to technician work:
// ?employee=<technicianId> (or legacy ?employeeId=) shows that employee's jobs,
// no param shows every job that has a technician assigned.
function JobReport() {
  const p = useSearchParams();
  const id = p.get('employee') || p.get('employeeId');
  return <BookingsBoard technicianId={id || '*'} />;
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <JobReport />
    </Suspense>
  );
}
