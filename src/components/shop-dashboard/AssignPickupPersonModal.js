'use client';

/**
 * Assign / reassign the pickup person on a doorstep booking (works before a repair ticket exists).
 * POST {ORDER}/repair-bookings/{id}/assign-pickup { pickupPersonId, pickupPersonName, pickupPersonPhone }
 * The server still enforces attendance (only checked-in staff can be assigned).
 */
import { useEffect, useState } from 'react';
import { Check, Loader2, Truck, X } from 'lucide-react';

import { cx } from '@/components/site/ui';
import { ORDER_BASE } from '@/lib/api';
import { shopRequest } from '@/lib/shopApi';
import { fetchTechnicians } from '@/lib/shopDashboard';
import { notifyError, notifySuccess } from '@/lib/toast';

const isPickupRole = (t) => /pickup/i.test(String(t.roleLabel || t.role || ''));

export default function AssignPickupPersonModal({ open, bookingId, currentId, bookingLabel, onClose, onAssigned }) {
  const [staff, setStaff] = useState(null);
  const [selected, setSelected] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelected(currentId || null);
    setStaff(null);
    fetchTechnicians().then((r) => {
      const rows = Array.isArray(r) ? r : [];
      setStaff(rows);
      const p = rows.filter(isPickupRole);
      const pool = p.length ? p : rows;
      if (!currentId && pool.length === 1) setSelected(pool[0].id);
    }).catch(() => setStaff([]));
  }, [open, currentId]);

  if (!open) return null;
  const pickup = (staff || []).filter(isPickupRole);
  const list = pickup.length ? pickup : staff || [];

  async function save() {
    const t = list.find((x) => x.id === selected);
    if (!t || !bookingId) return;
    setSaving(true);
    try {
      await shopRequest(ORDER_BASE(), `/repair-bookings/${encodeURIComponent(bookingId)}/assign-pickup`, {
        method: 'POST',
        body: JSON.stringify({ pickupPersonId: t.id, pickupPersonName: t.name || '', pickupPersonPhone: t.phone || t.mobile || '' }),
      });
      notifySuccess(`${t.name} assigned for pickup`);
      onAssigned?.();
      onClose();
    } catch (e) {
      notifyError(e, 'Could not assign pickup person');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Assign pickup person">
      <div className="w-full max-w-[440px] rounded-[22px] bg-white p-5 shadow-xl">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#E5F3F5] text-[#035C6C]"><Truck className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[18px] font-extrabold text-[#111111]">Assign Pickup Person</h2>
            {bookingLabel ? <p className="truncate text-[13px] text-[#6B7280]">{bookingLabel}</p> : null}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F3F4F6]"><X className="h-4 w-4" /></button>
        </div>

        <div className="mt-4 max-h-[320px] space-y-2 overflow-y-auto">
          {staff === null ? <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-[#035C6C]" /></div>
            : list.length === 0 ? <p className="py-8 text-center text-[14px] text-[#6B7280]">No employees found. Add a pickup person under Employee → Team.</p>
            : list.map((t) => {
              const on = selected === t.id;
              return (
                <button key={t.id} type="button" onClick={() => setSelected(t.id)} className={cx('flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left', on ? 'border-[#035C6C] bg-[#E5F3F5]' : 'border-[#E5E7EB] hover:border-[#035C6C]')}>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#035C6C] text-[15px] font-extrabold text-white">{String(t.name || '?').charAt(0).toUpperCase()}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-bold text-[#111111]">{t.name}</span><span className="block text-[12.5px] text-[#6B7280]">{t.roleLabel || 'Employee'}{t.phone ? ` · ${t.phone}` : ''}</span></span>
                  {on ? <Check className="h-5 w-5 text-[#035C6C]" /> : null}
                </button>
              );
            })}
        </div>

        <button type="button" disabled={!selected || saving || (Boolean(currentId) && selected === currentId)} onClick={save} className="mt-4 w-full rounded-full bg-[#035C6C] py-3 text-[15px] font-extrabold text-white disabled:opacity-50">
          {saving ? 'Assigning…' : !selected ? 'Select a pickup person' : currentId ? 'Reassign' : 'Assign'}
        </button>
      </div>
    </div>
  );
}
