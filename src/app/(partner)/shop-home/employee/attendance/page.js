'use client';

/**
 * Attendance — Partner App staff attendance list: left status rail (All · Present · Late ·
 * Leave · Permission), month switcher and one card per employee with today's check-in/out,
 * late minutes and the month's Present / Late / Perm / Leave totals.
 * Data: GET /technicians + GET /technicians/{id}/attendance?month&year (dailyRecords[]).
 */
import { useEffect, useState } from 'react';
import Link from '@/components/PortalLink';
import { ArrowLeft, CalendarCheck, CalendarX, ChevronLeft, ChevronRight, Clock3, Hand, LogIn, LogOut, Search, Users, X } from 'lucide-react';

import { cx } from '@/components/site/ui';
import { MONTHS, shiftMonth } from '@/components/shop-dashboard/MonthSwitcher';
import { fetchTechnicianAttendance, fetchTechnicians } from '@/lib/shopDashboard';
import { useRouter } from '@/lib/portalNavigation';

const pad2 = (n) => String(Number(n) || 0).padStart(2, '0');
const isoDay = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
function hhmm(value) {
  if (!value) return '';
  if (/T/.test(String(value))) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }
  const m = String(value).match(/(\d{1,2}):(\d{2})/);
  if (!m) return '';
  const h = Number(m[1]);
  return `${pad2(h % 12 === 0 ? 12 : h % 12)}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}
function dayStatus(rec) {
  if (!rec) return 'none';
  const s = String(rec.status || '').toUpperCase();
  if (s.includes('LEAVE')) return 'leave';
  if (s.includes('PERMISSION')) return 'permission';
  if (s.includes('LATE') || Number(rec.lateMinutes) > 0) return 'late';
  if (rec.checkInTime || s.includes('PRESENT')) return 'present';
  return 'none';
}
const TAG = {
  late: ['Late', '#E5281F'], present: ['Present', '#609138'], leave: ['Leave', '#F5A400'],
  permission: ['Permission', '#0788C9'], none: ['No check-in', '#6B7280'],
};
const RAIL = [
  { key: 'all', label: 'All', icon: Users, color: '#035C6C' },
  { key: 'present', label: 'Present', icon: CalendarCheck, color: '#609138' },
  { key: 'late', label: 'Late', icon: Clock3, color: '#E5281F' },
  { key: 'leave', label: 'Leave', icon: CalendarX, color: '#F5A400' },
  { key: 'permission', label: 'Permission', icon: Hand, color: '#0788C9' },
];
const TONES = ['#F5A400', '#609138', '#035C6C', '#0788C9', '#B45A00'];
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

export default function AttendancePage() {
  const router = useRouter();
  const [viewDate, setViewDate] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [staff, setStaff] = useState(null);
  const [stats, setStats] = useState({});
  const [error, setError] = useState('');
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    fetchTechnicians().then((r) => setStaff(Array.isArray(r) ? r : [])).catch((e) => { setError(e?.message || 'Could not load staff.'); setStaff([]); });
  }, []);

  useEffect(() => {
    if (!staff) return undefined;
    let alive = true;
    setStats({});
    staff.forEach((t) => {
      fetchTechnicianAttendance(t.id, viewDate.getMonth() + 1, viewDate.getFullYear())
        .then((s) => alive && setStats((m) => ({ ...m, [t.id]: s || {} })))
        .catch(() => alive && setStats((m) => ({ ...m, [t.id]: {} })));
    });
    return () => { alive = false; };
  }, [staff, viewDate]);

  const now = new Date();
  const thisMonth = viewDate.getFullYear() === now.getFullYear() && viewDate.getMonth() === now.getMonth();
  const today = isoDay(now);
  const rows = (staff || []).map((t, i) => {
    const s = stats[t.id];
    const recs = Array.isArray(s?.dailyRecords) ? s.dailyRecords : [];
    const rec = thisMonth ? recs.find((r) => String(r.date || '').slice(0, 10) === today) : null;
    return { t, s, rec, st: thisMonth ? dayStatus(rec) : null, tone: TONES[i % TONES.length] };
  });
  const counts = {
    all: rows.length,
    present: rows.filter((r) => r.st === 'present' || r.st === 'late').length,
    late: rows.filter((r) => r.st === 'late').length,
    leave: rows.filter((r) => r.st === 'leave').length,
    permission: rows.filter((r) => r.st === 'permission').length,
  };
  const totalDays = rows.reduce((n, r) => n + (Number(r.s?.presentDays) || 0), 0);
  const shown = rows.filter((r) => (tab === 'all' || (tab === 'present' ? r.st === 'present' || r.st === 'late' : r.st === tab))
    && (!q.trim() || `${r.t.name} ${r.t.phone || ''}`.toLowerCase().includes(q.trim().toLowerCase())));
  const monthLabel = `${MONTHS[viewDate.getMonth()]} ${viewDate.getFullYear()}`;
  const dayLabel = thisMonth ? `Today · ${now.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' }).replace(' ', ', ')}` : monthLabel;

  return (
    <div className="-mx-4 -my-5 min-h-[calc(100vh-4rem)] bg-white sm:-mx-6 sm:-my-6">
      <div className="flex items-center gap-3 border-b border-[#E5E7EB] px-4 py-3">
        <button type="button" onClick={() => router.back()} aria-label="Back" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#F3F4F6]"><ArrowLeft className="h-6 w-6" /></button>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="text-[24px] font-extrabold text-[#111111]">Attendance</h1>
          <p className="text-[15px] text-[#475467]">All staff · {MONTHS[viewDate.getMonth()].slice(0, 3)} {viewDate.getFullYear()}</p>
        </div>
        <button type="button" onClick={() => setSearchOpen((x) => !x)} aria-label="Search" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#E5F3F5] text-[#035C6C]"><Search className="h-6 w-6" /></button>
      </div>

      <div className="mx-auto flex max-w-[1000px]">
        <nav aria-label="Attendance status" className="sticky top-16 flex w-[96px] shrink-0 flex-col items-center gap-5 self-start border-r border-[#E5E7EB] py-5 sm:w-[120px]">
          {RAIL.map((r) => {
            const on = tab === r.key;
            return (
              <button key={r.key} type="button" onClick={() => setTab(r.key)} className="flex flex-col items-center gap-2">
                <span className={cx('relative flex h-[72px] w-[72px] items-center justify-center rounded-full bg-white shadow-[0_4px_14px_rgba(16,24,40,0.08)]', on && 'border-2 border-[#035C6C]')}>
                  <r.icon className="h-8 w-8 text-[#111111]" />
                  <span className="absolute -right-1 -top-1 flex h-7 w-7 items-center justify-center rounded-full border-2 bg-white text-[13px] font-extrabold" style={{ borderColor: r.color, color: r.color }}>{staff ? counts[r.key] : '·'}</span>
                </span>
                <span className="text-[16px] font-bold" style={{ color: r.color }}>{r.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="min-w-0 flex-1 space-y-4 p-4">
          {searchOpen ? (
            <label className="flex h-12 items-center gap-2 rounded-full border border-[#E5E7EB] px-4">
              <Search className="h-4 w-4 text-[#98A2B3]" /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search staff" className="min-w-0 flex-1 bg-transparent text-[15px] outline-none" />
              {q ? <button type="button" onClick={() => setQ('')} aria-label="Clear"><X className="h-4 w-4" /></button> : null}
            </label>
          ) : null}

          <div className="flex items-center gap-3 rounded-[22px] border border-[#E5E7EB] bg-white px-4 py-3">
            <button type="button" onClick={() => shiftMonth(setViewDate, -1)} aria-label="Previous month" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#035C6C] text-white"><ChevronLeft className="h-6 w-6" /></button>
            <div className="min-w-0 flex-1 text-center">
              <p className="text-[22px] font-extrabold text-[#1C3053]">{monthLabel}</p>
              <p className="text-[15px] text-[#6B7280]">{rows.length} staff · Total Attendance: {totalDays} days</p>
            </div>
            <button type="button" onClick={() => shiftMonth(setViewDate, 1)} aria-label="Next month" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#035C6C] text-white"><ChevronRight className="h-6 w-6" /></button>
          </div>

          {error ? <p className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[14px] font-semibold text-[#B42318]">{error}</p> : null}

          {!staff ? [0, 1, 2].map((i) => <div key={i} className="h-48 animate-pulse rounded-[22px] bg-[#F3F4F6]" />)
            : shown.length === 0 ? <p className="py-12 text-center text-[15px] text-[#6B7280]">No staff in this view.</p>
            : (
              <div className="grid gap-4 lg:grid-cols-2">
                {shown.map(({ t, s, rec, st, tone }) => {
                  const [tag, tagColor] = TAG[st || 'none'];
                  const late = String(s?.lateHours ?? 0).replace(/\s*hrs?$/i, '') || '0';
                  return (
                    <Link key={t.id} href={`/shop-home/employee/attendance/view/?id=${encodeURIComponent(t.id)}`} className="flex overflow-hidden rounded-[22px] border border-[#E5E7EB] bg-white hover:border-[#035C6C]">
                      <div className="relative flex w-[38%] shrink-0 items-center justify-center border-r border-[#E5E7EB] py-10">
                        {st ? <span className="absolute left-0 top-0 rounded-br-2xl px-4 py-1.5 text-[15px] font-bold text-white" style={{ background: tagColor }}>{tag}</span> : null}
                        <span className="flex h-24 w-24 items-center justify-center rounded-full text-[30px] font-extrabold text-white" style={{ background: tone }}>{initials(t.name)}</span>
                      </div>
                      <div className="min-w-0 flex-1 p-4">
                        <p className="text-[16px] font-bold text-[#035C6C]">{dayLabel}</p>
                        <p className="truncate text-[19px] font-extrabold text-[#111111]">{t.name}</p>
                        <p className="text-[16px] text-[#6B7280]">{t.roleLabel || 'Technician'}</p>
                        {rec?.checkInTime ? (
                          <p className="mt-2 flex flex-wrap gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#EEF6E8] px-3 py-1.5 text-[16px] font-bold text-[#4D7A2A]"><LogIn className="h-4 w-4" />{hhmm(rec.checkInTime)}</span>
                            <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#FDECEC] px-3 py-1.5 text-[16px] font-bold text-[#E5281F]"><LogOut className="h-4 w-4" />{hhmm(rec.checkOutTime) || '—'}</span>
                          </p>
                        ) : null}
                        {Number(rec?.lateMinutes) > 0 ? <p className="mt-2 flex items-center gap-1.5 text-[16px] text-[#E5281F]"><Clock3 className="h-4 w-4" />Late by {rec.lateMinutes} min</p> : null}
                        <div className="mt-3 grid grid-cols-4 border-t border-[#E5E7EB] pt-3 text-center">
                          {[[s ? Number(s.presentDays) || 0 : '·', 'Present', '#609138'], [s ? late : '·', 'Late'], [s ? Number(s.permissionCount) || 0 : '·', 'Perm'], [s ? Number(s.leaveDays) || 0 : '·', 'Leave']].map(([n, l, c]) => (
                            <span key={l}><b className="block text-[20px]" style={{ color: c || '#111111' }}>{n}</b><span className="text-[14px]" style={{ color: c || '#98A2B3' }}>{l}</span></span>
                          ))}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
        </div>
      </div>
    </div>
  );
}
