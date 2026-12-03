'use client';

/**
 * Shared employee assignment popup (pickups, delivery, technician jobs).
 * - Reloads eligibility every time it opens (fetchAssignableEmployees).
 * - Eligible employees first and selectable; checked-out / not-checked-in / inactive below, disabled, with times.
 * - Before confirming it re-reads eligibility; the server still enforces attendance on the assign call.
 * - An attendance error refreshes the list and is shown inline.
 *
 * Props: open, title, subtitle, icon, currentId, keyOf (employee → id the API needs; default e.id),
 *        filter (optional employee predicate, e.g. pickup roles first), onConfirm(employee) → Promise, onClose.
 */
import { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, RefreshCw, UserCog, X } from 'lucide-react';

import { cx } from '@/components/site/ui';
import { STATUS_LABEL, fetchAssignableEmployees, isAttendanceError, timeLabel } from '@/lib/employeeEligibility';

const TONE = {
  ELIGIBLE: 'bg-[#E3F6EA] text-[#15803D]',
  OWNER: 'bg-[#E5F3F5] text-[#035C6C]',
  UNKNOWN: 'bg-[#F3F4F6] text-[#475467]',
  CHECKED_OUT: 'bg-[#FFF4DC] text-[#B45309]',
  NOT_CHECKED_IN: 'bg-[#F3F4F6] text-[#6B7280]',
  INACTIVE: 'bg-[#FDECEC] text-[#B42318]',
};

export default function EmployeeAssignModal({ open, title = 'Assign Employee', subtitle, icon: Icon = UserCog, currentId, keyOf = (e) => e.id, filter, onConfirm, onClose }) {
  const [list, setList] = useState(null);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setList(null);
    try {
      const all = await fetchAssignableEmployees();
      const scoped = filter ? all.filter(filter) : all;
      const rows = scoped.length ? scoped : all;
      setList(rows);
      return rows;
    } catch (e) {
      setError(e?.message || 'Could not load employees.');
      setList([]);
      return [];
    }
  }, [filter]);

  useEffect(() => {
    if (!open) return;
    setError('');
    setSelected(null);
    load().then((rows) => {
      const ok = rows.filter((e) => e.eligible && keyOf(e) && keyOf(e) !== currentId);
      if (ok.length === 1) setSelected(keyOf(ok[0]));
    });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;
  const pick = (list || []).find((e) => keyOf(e) === selected);

  async function confirm() {
    if (!pick) return;
    setSaving(true);
    setError('');
    try {
      // Revalidate right before assigning: attendance may have changed while the popup was open.
      const fresh = (await load()).find((e) => keyOf(e) === selected);
      if (!fresh || !fresh.eligible) {
        setError(`${pick.name} is no longer available (${STATUS_LABEL[fresh?.status] || 'not found'}). Choose a checked-in employee.`);
        setSelected(null);
        return;
      }
      await onConfirm(fresh);
      onClose();
    } catch (e) {
      if (isAttendanceError(e)) {
        await load();
        setSelected(null);
      }
      setError(e?.message || 'Could not assign. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0B1739]/40 p-4" onMouseDown={() => !saving && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()} className="flex max-h-[85dvh] w-full max-w-[460px] flex-col rounded-[22px] bg-white p-5 shadow-xl">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#E5F3F5] text-[#035C6C]"><Icon className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[18px] font-extrabold text-[#111111]">{title}</h2>
            {subtitle ? <p className="truncate text-[13px] text-[#6B7280]">{subtitle}</p> : null}
          </div>
          <button type="button" onClick={() => load()} disabled={saving || list === null} aria-label="Refresh attendance" className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F3F4F6] text-[#035C6C] disabled:opacity-50"><RefreshCw className={cx('h-4 w-4', list === null && 'animate-spin')} /></button>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F3F4F6]"><X className="h-4 w-4" /></button>
        </div>

        {error ? <p role="alert" className="mt-3 rounded-xl bg-[#FEF3F2] px-3 py-2 text-[13px] font-semibold text-[#B42318]">{error}</p> : null}

        <ul role="radiogroup" aria-label="Employees" className="mt-3 min-h-[120px] flex-1 space-y-2 overflow-y-auto">
          {list === null ? <li className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-[#035C6C]" /></li>
            : list.length === 0 ? <li className="py-8 text-center text-[14px] text-[#6B7280]">No employees yet. Add one under Employee → Team.</li>
            : list.map((e) => {
              const key = keyOf(e);
              const on = selected === key;
              const current = key && key === currentId;
              const can = e.eligible && key && !current;
              const time = e.status === 'INACTIVE' ? '' : e.status === 'CHECKED_OUT' ? `Out ${timeLabel(e.checkOutTime)}` : e.checkInTime ? `In ${timeLabel(e.checkInTime)}` : '';
              return (
                <li key={e.id}>
                  <button type="button" role="radio" aria-checked={on} disabled={!can} onClick={() => setSelected(key)}
                    className={cx('flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition', on ? 'border-[#035C6C] bg-[#E5F3F5]' : 'border-[#E5E7EB] hover:border-[#035C6C]', !can && 'cursor-not-allowed opacity-55 hover:border-[#E5E7EB]')}>
                    <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[15px] font-extrabold text-white', e.eligible ? 'bg-[#035C6C]' : 'bg-[#98A2B3]')}>{e.name.charAt(0).toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-bold text-[#111111]">{e.name}</span>
                      <span className="block truncate text-[12.5px] text-[#6B7280]">{current ? 'Currently assigned' : e.role}{e.phone ? ` · ${e.phone}` : ''}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-bold', TONE[e.status])}>{STATUS_LABEL[e.status]}</span>
                      {time ? <span className="text-[11px] text-[#6B7280]">{time}</span> : null}
                    </span>
                    {on ? <Check className="h-5 w-5 shrink-0 text-[#035C6C]" /> : null}
                  </button>
                </li>
              );
            })}
        </ul>

        <button type="button" disabled={!pick || saving} onClick={confirm} className="mt-4 w-full rounded-full bg-[#035C6C] py-3 text-[15px] font-extrabold text-white disabled:opacity-50">
          {saving ? 'Assigning…' : !pick ? 'Select a checked-in employee' : `Confirm Assignment · ${pick.name}`}
        </button>
      </div>
    </div>
  );
}
