'use client';

/**
 * Attendance — Partner App staff attendance list: left status rail (All · Present · Late ·
 * Leave · Permission), month switcher and one card per employee with today's check-in/out,
 * late minutes and the month's Present / Late / Perm / Leave totals.
 * Data: GET /technicians + GET /technicians/{id}/attendance?month&year (dailyRecords[]).
 */
import { useEffect, useState } from 'react';
import Link from '@/components/PortalLink';
import { CalendarCheck, CalendarDays, CalendarX, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock3, Hand, LogIn, LogOut, Search, UserX, Users } from 'lucide-react';

import { cx } from '@/components/site/ui';
import { MONTHS, shiftMonth } from '@/components/shop-dashboard/MonthSwitcher';
import { fetchTechnicianAttendance, fetchTechnicians } from '@/lib/shopDashboard';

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
  { key: 'all', label: 'All', icon: Users, color: '#035C6C', bg: '#E5F3F5' },
  { key: 'present', label: 'Present', icon: CalendarCheck, color: '#609138', bg: '#EEF6E8' },
  { key: 'late', label: 'Late', icon: Clock3, color: '#E5281F', bg: '#FDECEC' },
  { key: 'leave', label: 'Leave', icon: CalendarX, color: '#F5A400', bg: '#FFF4DC' },
  { key: 'permission', label: 'Permission', icon: Hand, color: '#0788C9', bg: '#E3F1FB' },
  { key: 'none', label: 'No Check-in', icon: UserX, color: '#4B5563', bg: '#F3F4F6' },
];
const KPI_ICON = { all: Users, present: CheckCircle2, late: Clock3, leave: CalendarX, permission: Hand, none: Users };
const TONES = ['#F5A400', '#609138', '#035C6C', '#0788C9', '#B45A00'];
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

export default function AttendancePage() {
  const [viewDate, setViewDate] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [staff, setStaff] = useState(null);
  const [stats, setStats] = useState({});
  const [error, setError] = useState('');
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [day, setDay] = useState(() => isoDay(new Date()));
  const [roleF, setRoleF] = useState('');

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
  const today = isoDay(now);
  const inMonth = day.slice(0, 7) === isoDay(viewDate).slice(0, 7);
  const rows = (staff || []).map((t, i) => {
    const s = stats[t.id];
    const recs = Array.isArray(s?.dailyRecords) ? s.dailyRecords : [];
    const rec = inMonth ? recs.find((r) => String(r.date || '').slice(0, 10) === day) : null;
    return { t, s, rec, st: inMonth ? dayStatus(rec) : 'none', tone: TONES[i % TONES.length] };
  });
  const isPresent = (r) => r.st === 'present' || r.st === 'late';
  const counts = {
    all: rows.length,
    present: rows.filter(isPresent).length,
    late: rows.filter((r) => r.st === 'late').length,
    leave: rows.filter((r) => r.st === 'leave').length,
    permission: rows.filter((r) => r.st === 'permission').length,
    none: rows.filter((r) => r.st === 'none').length,
  };
  const roles = [...new Set((staff || []).map((t) => t.roleLabel || 'Technician'))];
  const totalDays = rows.reduce((n, r) => n + (Number(r.s?.presentDays) || 0), 0);
  const shown = rows.filter((r) => (tab === 'all' || (tab === 'present' ? isPresent(r) : r.st === tab))
    && (!roleF || (r.t.roleLabel || 'Technician') === roleF)
    && (!q.trim() || `${r.t.name} ${r.t.phone || ''}`.toLowerCase().includes(q.trim().toLowerCase())));
  const monthLabel = `${MONTHS[viewDate.getMonth()]} ${viewDate.getFullYear()}`;
  const dayDate = new Date(`${day}T00:00:00`);
  const fmtDay = (o) => dayDate.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', ...o }).replace(/^(\w+)/, '$1,').replace(',,', ',');
  const dayLabel = `${day === today ? 'Today · ' : ''}${fmtDay()}`;
  const moveMonth = (n) => { shiftMonth(setViewDate, n); const d = new Date(viewDate.getFullYear(), viewDate.getMonth() + n, 1); setDay(isoDay(d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear() ? now : d)); };
  const pickDay = (iso) => { if (!iso) return; setDay(iso); const d = new Date(`${iso}T00:00:00`); setViewDate(new Date(d.getFullYear(), d.getMonth(), 1)); };
  const selectCls = 'h-12 appearance-none rounded-xl border border-[#E5E7EB] bg-white pl-4 pr-10 text-[15px] font-semibold text-[#111111] outline-none';

  return (
    <div className="flex gap-4">
      <nav aria-label="Attendance status" className="flex w-[150px] shrink-0 flex-col gap-2.5 self-start border-r border-[#E5E7EB] pr-3">
        {RAIL.map((r) => {
          const on = tab === r.key;
          return (
            <button key={r.key} type="button" onClick={() => setTab(r.key)} className={cx('flex flex-col items-center gap-1.5 rounded-2xl border py-3', on ? 'border-2' : 'border-[#E5E7EB]')} style={{ background: r.bg, borderColor: on ? r.color : undefined }}>
              <span className="relative flex h-14 w-14 items-center justify-center rounded-full text-white" style={{ background: r.color }}>
                <r.icon className="h-7 w-7" />
                <span className="absolute -right-2 -top-1 flex h-7 w-7 items-center justify-center rounded-full border-2 bg-white text-[13px] font-extrabold" style={{ borderColor: r.color, color: r.color }}>{staff ? counts[r.key] : '·'}</span>
              </span>
              <span className="text-[16px] font-extrabold" style={{ color: r.color }}>{r.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex items-center gap-3 rounded-[22px] border border-[#E5E7EB] bg-white px-4 py-3">
          <button type="button" onClick={() => moveMonth(-1)} aria-label="Previous month" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#E5F3F5] text-[#111111]"><ChevronLeft className="h-6 w-6" /></button>
          <div className="min-w-0 flex-1 text-center">
            <p className="text-[26px] font-extrabold text-[#111111]">{monthLabel}</p>
            <p className="text-[16px] text-[#475467]">{rows.length} staff · Total Attendance: {totalDays} days</p>
          </div>
          <button type="button" onClick={() => moveMonth(1)} aria-label="Next month" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#E5F3F5] text-[#111111]"><ChevronRight className="h-6 w-6" /></button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {RAIL.map((r) => {
            const Ic = KPI_ICON[r.key];
            return (
              <button key={r.key} type="button" onClick={() => setTab(r.key)} className="flex items-center gap-3 rounded-2xl border border-[#E5E7EB] px-3 py-3 text-left" style={{ background: `${r.color}0D` }}>
                <Ic className="h-9 w-9 shrink-0" style={{ color: r.color }} />
                <span><span className="block text-[14px] font-semibold text-[#111111]">{r.key === 'all' ? 'Total Staff' : r.label}</span><b className="text-[24px] text-[#111111]">{staff ? counts[r.key] : '—'}</b></span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="relative inline-flex h-12 items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 text-[15px] font-semibold text-[#111111]">
            <CalendarDays className="h-5 w-5 text-[#035C6C]" />{fmtDay({ year: 'numeric' })}<ChevronDown className="ml-6 h-4 w-4" />
            <input type="date" value={day} max={today} onChange={(e) => pickDay(e.target.value)} aria-label="Attendance date" className="absolute inset-0 cursor-pointer opacity-0" />
          </label>
          <span className="relative"><select value={roleF} onChange={(e) => setRoleF(e.target.value)} className={cx(selectCls, 'min-w-[220px]')}><option value="">All Roles</option>{roles.map((r) => <option key={r}>{r}</option>)}</select><ChevronDown className="pointer-events-none absolute right-3 top-4 h-4 w-4" /></span>
          <span className="relative"><select value={tab} onChange={(e) => setTab(e.target.value)} className={cx(selectCls, 'min-w-[180px]')}>{RAIL.map((r) => <option key={r.key} value={r.key}>{r.key === 'all' ? 'All Status' : r.label}</option>)}</select><ChevronDown className="pointer-events-none absolute right-3 top-4 h-4 w-4" /></span>
          <label className="ml-auto flex h-12 min-w-[260px] flex-1 items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 sm:max-w-[380px]">
            <Search className="h-5 w-5 text-[#6B7280]" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search employee..." className="min-w-0 flex-1 bg-transparent text-[15px] outline-none" />
          </label>
        </div>

        {error ? <p className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[14px] font-semibold text-[#B42318]">{error}</p> : null}

        {!staff ? <div className="grid gap-4 min-[1600px]:grid-cols-2">{[0, 1].map((i) => <div key={i} className="h-44 animate-pulse rounded-[22px] bg-[#F3F4F6]" />)}</div>
          : shown.length === 0 ? <p className="py-12 text-center text-[15px] text-[#6B7280]">No staff in this view.</p>
          : (
            <div className="grid gap-4 min-[1600px]:grid-cols-2">
              {shown.map(({ t, s, rec, st, tone }) => {
                const [tag, tagColor] = TAG[st];
                const late = String(s?.lateHours ?? 0).replace(/\s*hrs?$/i, '') || '0';
                const inT = hhmm(rec?.checkInTime);
                const outT = hhmm(rec?.checkOutTime);
                return (
                  <Link key={t.id} href={`/shop-home/employee/attendance/view/?id=${encodeURIComponent(t.id)}`} className="relative flex items-center gap-4 rounded-[22px] border border-[#E5E7EB] bg-white px-4 pb-5 pt-12 shadow-sm hover:border-[#035C6C]">
                    <span className="absolute left-1 top-1 rounded-lg px-3 py-1 text-[14px] font-bold text-white" style={{ background: tagColor }}>{tag}</span>
                    <span className="absolute right-4 top-4 inline-flex items-center gap-1.5 text-[15px] font-bold text-[#035C6C]"><CalendarDays className="h-4 w-4" />{dayLabel}</span>
                    <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full text-[28px] font-extrabold text-white" style={{ background: tone }}>{initials(t.name)}</span>
                    <span className="min-w-0 flex-1 border-l border-[#E5E7EB] pl-4">
                      <span className="block truncate text-[18px] font-extrabold text-[#111111]">{t.name}</span>
                      <span className="block text-[15px] text-[#6B7280]">{t.roleLabel || 'Technician'}</span>
                      <span className="mt-2 flex gap-2">
                        <span className={cx('inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[15px] font-bold', inT ? 'bg-[#EEF6E8] text-[#4D7A2A]' : 'bg-[#F3F4F6] text-[#6B7280]')}><LogIn className="h-4 w-4" />{inT || '—'}</span>
                        <span className={cx('inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[15px] font-bold', inT ? 'bg-[#FDECEC] text-[#E5281F]' : 'bg-[#F3F4F6] text-[#6B7280]')}><LogOut className="h-4 w-4" />{outT || '—'}</span>
                      </span>
                      {Number(rec?.lateMinutes) > 0 ? <span className="mt-2 flex items-center gap-1.5 text-[15px] text-[#E5281F]"><Clock3 className="h-4 w-4" />Late by {rec.lateMinutes} min</span> : null}
                    </span>
                    <span className="grid shrink-0 grid-cols-4 gap-3 border-l border-[#E5E7EB] pl-4 text-center">
                      {[[s ? Number(s.presentDays) || 0 : '·', 'Present', '#609138'], [s ? late : '·', 'Late'], [s ? Number(s.permissionCount) || 0 : '·', 'Perm'], [s ? Number(s.leaveDays) || 0 : '·', 'Leave']].map(([n, l, c]) => (
                        <span key={l}><b className="block text-[20px]" style={{ color: c || '#111111' }}>{n}</b><span className="text-[14px]" style={{ color: c || '#6B7280' }}>{l}</span></span>
                      ))}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
      </div>
    </div>
  );
}
