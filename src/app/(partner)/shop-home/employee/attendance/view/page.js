'use client';

/**
 * /shop-home/employee/attendance/view/?id=<employeeId> — one employee's
 * Attendance, opened from Employee Details → Quick Access → Monthly Summary.
 * Laid out like the Partner app's Attendance screen:
 *
 *   - Attendance Overview: month switcher, five rings (Present, Late hrs,
 *     Permission, Leaves, Holidays) and a Sun–Sat calendar — Sundays red with
 *     a week-off dot, today circled, each day dotted by its record's status
 *     (leave / late / permission / holiday), plus the legend.
 *   - Attendance Monthly: the month's daily records (check-in, check-out,
 *     hours, status), newest first.
 *
 * Data: GET {TICKET_BASE}/technicians/{id}/attendance?month&year
 * (AttendanceSummaryResponse: presentDays, lateHours, permissionCount,
 * leaveDays, holidayCount, dailyRecords[]) via fetchTechnicianAttendance();
 * the name comes from GET /technicians/{id}.
 */

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from '@/lib/portalNavigation';
import { ArrowLeft, CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Hourglass, Plane, Star } from 'lucide-react';

import { cx } from '@/components/site/ui';
import { MONTHS, shiftMonth } from '@/components/shop-dashboard/MonthSwitcher';
import { fetchTechnician, fetchTechnicianAttendance } from '@/lib/shopDashboard';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#035C6C] focus-visible:ring-offset-2';
const DARK = '#035C6C';
const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

// Status -> calendar dot colour (legend order as in the app).
const LEGEND = [
  { key: 'present', label: 'Present', color: '#609138' },
  { key: 'leave', label: 'Leave', color: '#F5A400' },
  { key: 'late', label: 'Late', color: '#E5281F' },
  { key: 'permission', label: 'Permission', color: '#0788C9' },
  { key: 'weekoff', label: 'Week off', color: '#98A2B3' },
  { key: 'holiday', label: 'Holiday', color: '#1C3053' },
];
const DOT = Object.fromEntries(LEGEND.map((l) => [l.key, l.color]));

/** A daily record's status (any backend spelling) -> legend key, 'present', or null. */
function statusKey(record) {
  const s = String(record?.status || '').toUpperCase();
  if (s.includes('LEAVE')) return 'leave';
  if (s.includes('HOLIDAY')) return 'holiday';
  if (s.includes('WEEK')) return 'weekoff';
  if (s.includes('PERMISSION')) return 'permission';
  if (s.includes('LATE') || Number(record?.lateMinutes) > 0) return 'late';
  if (s.includes('PRESENT')) return 'present';
  return null;
}

const pad2 = (n) => String(Number(n) || 0).padStart(2, '0');
const isoDay = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
function hhmm(value) {
  if (!value) return '—';
  if (/T/.test(String(value))) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }
  const m = String(value).match(/(\d{1,2}):(\d{2})/);
  if (!m) return '—';
  const h = Number(m[1]);
  return `${pad2(h % 12 === 0 ? 12 : h % 12)}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}
const humanize = (v) =>
  String(v || '')
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');

export default function EmployeeAttendancePage() {
  const id = useSearchParams().get('id');
  const router = useRouter();
  const [name, setName] = useState('');
  const [viewDate, setViewDate] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return undefined;
    let alive = true;
    fetchTechnician(id)
      .then((t) => alive && setName(t?.name || ''))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    if (!id) return undefined;
    let alive = true;
    setLoading(true);
    setError('');
    setSummary(null);
    fetchTechnicianAttendance(id, viewDate.getMonth() + 1, viewDate.getFullYear())
      .then((s) => alive && setSummary(s || null))
      .catch((err) => alive && setError(err.message || 'Could not load attendance.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id, viewDate]);

  const records = useMemo(() => (Array.isArray(summary?.dailyRecords) ? summary.dailyRecords : []), [summary]);
  const byDay = useMemo(() => {
    const m = new Map();
    records.forEach((r) => {
      const key = String(r.date || '').slice(0, 10);
      if (key) m.set(key, r);
    });
    return m;
  }, [records]);

  // Calendar cells: leading blanks to the first weekday, then each day.
  const cells = useMemo(() => {
    const first = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1);
    const days = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 0).getDate();
    return [...Array(first.getDay()).fill(null), ...Array.from({ length: days }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i + 1))];
  }, [viewDate]);

  const today = isoDay(new Date());
  const v = (n) => (loading ? '…' : n);
  const late = summary?.lateHours ? String(summary.lateHours).replace(/\s*hrs?$/i, '') : '0';
  const monthLabel = `${MONTHS[viewDate.getMonth()]} ${viewDate.getFullYear()}`;
  const sortedRecords = useMemo(() => [...records].sort((a, b) => String(b.date).localeCompare(String(a.date))), [records]);

  const STATS = [
    { icon: Check, color: '#609138', bg: '#EEF6E8', value: Number(summary?.presentDays) || 0, unit: '', label: 'Present' },
    { icon: Clock3, color: '#E5281F', bg: '#FDECEC', value: late, unit: 'Hrs', label: 'Late' },
    { icon: Hourglass, color: '#0788C9', bg: '#E3F1FB', value: pad2(summary?.permissionCount), unit: '', label: 'Permission' },
    { icon: Plane, color: '#F5A400', bg: '#FFF4DC', value: pad2(summary?.leaveDays), unit: '', label: 'Leaves' },
    { icon: Star, color: '#1C3053', bg: '#E8ECF2', value: pad2(summary?.holidayCount), unit: '', label: 'Holidays' },
  ];
  const navBtn = cx('flex h-12 w-12 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-[#035C6C] hover:bg-[#E5F3F5]', FOCUS_RING);

  return (
    <div className="-mx-4 -my-5 min-h-[calc(100vh-4rem)] bg-[#F3F4F6] pb-10 sm:-mx-6 sm:-my-6">
      <div className="flex items-center gap-3 border-b border-[#E5E7EB] bg-white px-4 py-3">
        <button type="button" onClick={() => router.back()} aria-label="Back" className={cx('flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] bg-[#F3F4F6]', FOCUS_RING)}><ArrowLeft className="h-6 w-6" /></button>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="text-[24px] font-extrabold text-[#111111]">Monthly Summary</h1>
          <p className="truncate text-[15px] text-[#475467]">{name || ' '}</p>
        </div>
        <span className="w-12" />
      </div>

      <div className="mx-auto max-w-[1000px] space-y-4 px-4 pt-4">
        {error ? <p className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13.5px] font-semibold text-[#B42318]">{error}</p> : null}

        <div className="flex items-center gap-4 rounded-[22px] border border-[#E5E7EB] bg-white p-4 shadow-sm">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#035C6C] text-white"><CalendarDays className="h-7 w-7" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] text-[#475467]">Attendance Overview</p>
            <p className="text-[24px] font-extrabold text-[#1C3053]">{monthLabel}</p>
          </div>
          <button type="button" onClick={() => shiftMonth(setViewDate, -1)} aria-label="Previous month" className={navBtn}><ChevronLeft className="h-6 w-6" /></button>
          <button type="button" onClick={() => shiftMonth(setViewDate, 1)} aria-label="Next month" className={navBtn}><ChevronRight className="h-6 w-6" /></button>
        </div>

        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
          {STATS.map((s) => (
            <div key={s.label} className="rounded-2xl p-3.5" style={{ background: s.bg }}>
              <span className="flex h-10 w-10 items-center justify-center rounded-full text-white" style={{ background: s.color }}><s.icon className="h-5 w-5" /></span>
              <p className="mt-3 text-[26px] font-extrabold text-[#1C3053]">{v(s.value)}{s.unit && !loading ? <span className="ml-1 text-[16px]">{s.unit}</span> : null}</p>
              <p className="text-[15px] text-[#6B7280]">{s.label}</p>
            </div>
          ))}
        </div>

        <section className="rounded-[22px] border border-[#E5E7EB] bg-white p-5 shadow-sm">
          <div className="grid grid-cols-7 text-center">
            {WEEKDAYS.map((w, i) => <span key={w} className={cx('pb-3 text-[15px] font-bold', i === 0 ? 'text-[#DC2626]' : 'text-[#475467]')}>{w}</span>)}
            {cells.map((d, i) => {
              if (!d) return <span key={`b${i}`} />;
              const key = isoDay(d);
              const rec = byDay.get(key);
              const sunday = d.getDay() === 0;
              const st = statusKey(rec) || (sunday ? 'weekoff' : null);
              const isToday = key === today;
              return (
                <div key={key} className="flex h-16 flex-col items-center pt-1" title={rec?.status ? humanize(rec.status) : sunday ? 'Week off' : undefined}>
                  <span className={cx('flex h-11 w-11 items-center justify-center rounded-full text-[18px] font-bold', sunday ? 'text-[#DC2626]' : 'text-[#111111]', isToday && 'border-2 border-[#035C6C] text-[#035C6C]')}>{d.getDate()}</span>
                  {st ? <span className="mt-1 h-2 w-2 rounded-full" style={{ backgroundColor: DOT[st] }} aria-hidden="true" /> : null}
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 border-t border-[#EEF0F2] pt-4">
            {LEGEND.map((l) => <span key={l.key} className="inline-flex items-center gap-2 text-[15px] text-[#475467]"><span className="h-3 w-3 rounded-full" style={{ backgroundColor: l.color }} />{l.label}</span>)}
          </div>
        </section>

        <div className="flex items-center justify-between gap-3 pt-2">
          <h2 className="text-[22px] font-extrabold text-[#1C3053]">Attendance Monthly</h2>
          <span className="inline-flex items-center gap-2 rounded-full bg-[#E3F1FB] px-4 py-2 text-[16px] font-bold text-[#035C6C]"><CalendarDays className="h-5 w-5" />{monthLabel}</span>
        </div>

        {loading ? [0, 1].map((i) => <div key={i} className="h-36 animate-pulse rounded-[22px] bg-white" />)
          : sortedRecords.length === 0 ? <p className="rounded-[22px] bg-white py-10 text-center text-[15px] text-[#667085]">No attendance records for this month.</p>
          : sortedRecords.map((r) => {
            const d = r.date ? new Date(`${String(r.date).slice(0, 10)}T00:00:00`) : null;
            const st = statusKey(r) || 'present';
            const color = DOT[st] || '#609138';
            const shift = r.shiftName || r.shiftType || r.shift;
            return (
              <div key={r.date} className="rounded-[22px] border border-[#E5E7EB] bg-white p-4 shadow-sm">
                <div className="flex items-center gap-4">
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-white" style={{ background: color }}><Clock3 className="h-7 w-7" /></span>
                  <p className="min-w-0 flex-1 text-[21px] font-extrabold text-[#1C3053]">{d ? d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).replace(/^(\w+)/, '$1,').replace(',,', ',') : '—'}</p>
                  {shift ? <span className="shrink-0 rounded-full bg-[#EEF6E8] px-4 py-1.5 text-[16px] font-bold text-[#4D7A2A]">{humanize(shift)}</span> : null}
                </div>
                <div className="mt-3 grid grid-cols-3 divide-x divide-[#E5E7EB] rounded-2xl bg-[#F7F8FA] py-3">
                  <div className="px-5"><p className={cx('text-[20px] font-extrabold', st === 'late' ? 'text-[#C8211B]' : 'text-[#1C3053]')}>{hhmm(r.checkInTime)}</p><p className="text-[15px] text-[#6B7280]">Check In</p></div>
                  <div className="px-5"><p className="text-[20px] font-extrabold text-[#1C3053]">{hhmm(r.checkOutTime)}</p><p className="text-[15px] text-[#6B7280]">Check Out</p></div>
                  <div className="px-5"><p className={cx('text-[20px] font-extrabold', r.workingHours ? 'text-[#1C3053]' : 'text-[#C8211B]')}>{r.workingHours || '—'}</p><p className="text-[15px] text-[#6B7280]">Working Hrs</p></div>
                </div>
              </div>
            );
          })}
      </div>
    </div>
  );
}
