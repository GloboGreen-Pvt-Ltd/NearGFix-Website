'use client';

// QR E-Print page; the same panel opens as a popup from Booking Details.
import { useSearchParams } from '@/lib/portalNavigation';
import { BookingQrPanel } from '@/components/shop-dashboard/BookingQrPanel';

export default function BookingQrPage() {
  const id = useSearchParams().get('id');
  return <BookingQrPanel id={id} />;
}
