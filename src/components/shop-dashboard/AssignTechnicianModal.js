'use client';

/**
 * Assign / reassign the technician on a repair ticket (PATCH {TICKET}/tickets/{id} assignedTechnicianId).
 * Eligibility UI + revalidation come from the shared EmployeeAssignModal; the server enforces attendance.
 * onAssigned(ticket) receives the updated TicketResponse.
 */
import { UserCog } from 'lucide-react';

import EmployeeAssignModal from '@/components/shop-dashboard/EmployeeAssignModal';
import { assignTicketTechnician } from '@/lib/shopDashboard';
import { notifySuccess } from '@/lib/toast';

export default function AssignTechnicianModal({ open, ticketId, currentTechnicianId, bookingLabel, onClose, onAssigned }) {
  return (
    <EmployeeAssignModal
      open={open && Boolean(ticketId)}
      title={currentTechnicianId ? 'Reassign Technician' : 'Assign Technician'}
      subtitle={bookingLabel}
      icon={UserCog}
      currentId={currentTechnicianId ? String(currentTechnicianId) : null}
      onClose={onClose}
      onConfirm={async (e) => {
        const ticket = await assignTicketTechnician(ticketId, e.id);
        notifySuccess('Technician assigned');
        onAssigned?.(ticket);
      }}
    />
  );
}
