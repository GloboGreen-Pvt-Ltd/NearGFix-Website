'use client';

/**
 * Assign / reassign the pickup person on a repair doorstep booking (works before a ticket exists).
 * POST {ORDER}/repair-bookings/{id}/assign-pickup { pickupPersonId, pickupPersonName, pickupPersonPhone }
 * Eligibility UI + revalidation come from the shared EmployeeAssignModal; the server enforces attendance.
 */
import { Truck } from 'lucide-react';

import EmployeeAssignModal from '@/components/shop-dashboard/EmployeeAssignModal';
import { ORDER_BASE } from '@/lib/api';
import { shopRequest } from '@/lib/shopApi';
import { notifySuccess } from '@/lib/toast';

const pickupRole = (e) => /pickup/i.test(e.role);

export default function AssignPickupPersonModal({ open, bookingId, currentId, bookingLabel, onClose, onAssigned }) {
  return (
    <EmployeeAssignModal
      open={open}
      title={currentId ? 'Reassign Pickup Person' : 'Assign Pickup Person'}
      subtitle={bookingLabel}
      icon={Truck}
      currentId={currentId ? String(currentId) : null}
      filter={pickupRole}
      onClose={onClose}
      onConfirm={async (e) => {
        await shopRequest(ORDER_BASE(), `/repair-bookings/${encodeURIComponent(bookingId)}/assign-pickup`, {
          method: 'POST',
          body: JSON.stringify({ pickupPersonId: e.id, pickupPersonName: e.name, pickupPersonPhone: e.phone }),
        });
        notifySuccess(`${e.name} assigned for pickup`);
        onAssigned?.();
      }}
    />
  );
}
