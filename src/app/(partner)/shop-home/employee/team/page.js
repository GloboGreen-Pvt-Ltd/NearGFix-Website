'use client';

/**
 * /shop-home/employee/team — "Employees" list screen (Employee Management
 * module). 2026-09: rebuilt to match a compact mobile-style reference —
 * back/title/Add Employee header, one "All Employees" summary card with a
 * real active/total circular indicator, a flat list of tappable employee
 * cards, and a bottom info card. Per that reference, this screen contains
 * ONLY: the summary, the list, Add Employee, and the (honestly disabled)
 * active/inactive toggle — it deliberately does NOT also show Employee
 * Details content (profile/check-in-out/quick access/this month/salary
 * advance/leave request/employee info): that's `/team/[id]`'s job alone,
 * reached by tapping a card. This also means the previous hero banner,
 * 4-KPI-card row, role/status filter chips, search field, and per-row
 * expand-to-inline-details panel are gone — this list is intentionally
 * simpler than what this page had before, to match the reference exactly.
 *
 * Real data: GET {TICKET_BASE}/technicians via fetchTechnicians()
 * (src/lib/shopDashboard.js) for the roster, plus fetchSubscriptionMe()
 * (src/lib/shopSubscription.js, per-shop entitlements.employeeLimit) for the seat limit used by the summary
 * card's ring. No new API client, no mock data.
 *
 * "+ Add Employee" now navigates to the real Add Staff flow
 * (/team/new -> /team/new/create, matching the real NearGFix Staff mobile
 * app screens) — a live probe confirmed `TECHNICIAN_BASE`
 * (src/lib/api.js, https://api.neargfix.com/technician) is a real,
 * auth-protected service never called anywhere in this web app, so a real
 * create-employee endpoint almost certainly exists there; it just isn't
 * confirmed/wired for this web app yet, so that flow's own Create action
 * stays honestly disabled until it is. The per-card Active/Inactive toggle
 * is a plain, non-interactive visual indicator, not a fake control — there
 * is no confirmed activate/deactivate-technician endpoint either.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from '@/components/PortalLink';
import { ChevronLeft, Info, Phone, Search, Truck, UserCog, UserPlus, Users, Wrench } from 'lucide-react';
import { useRouter } from '@/lib/portalNavigation';

import { cx } from '@/components/site/ui';
import EmptyState from '@/components/shop-dashboard/EmptyState';
import { fetchTechnicians } from '@/lib/shopDashboard';
import { readShopOwner } from '@/lib/shopAuth';
import { isOwnerSession } from '@/lib/shopAccess';
import { fetchSubscriptionMe } from '@/lib/shopSubscription';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#024A57] focus-visible:ring-offset-2';

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
}

// Real profile photo when the technician record has one (same field-name
// priority and onError-falls-back-to-initials pattern as the Employee
// Details page's own Avatar component) — falls back to the plain initials
// circle when there's no photo or the URL fails to load.
function Avatar({ name, url, active, tone = '#035C6C' }) {
  const [broken, setBroken] = useState(false);
  if (url && !broken) {
    return (
      <span className="relative flex h-[76px] w-[76px] shrink-0 items-center justify-center overflow-hidden rounded-full ring-1 ring-[#ECECEC]">
        {/* eslint-disable-next-line @next/next/no-img-element -- employee profile photos are arbitrary shop-catalog URLs, not app assets Next can optimize. */}
        <img src={url} alt="" onError={() => setBroken(true)} className="h-full w-full object-cover" />
        <span className={cx('absolute bottom-0.5 right-0.5 h-4 w-4 rounded-full border-2 border-white', active ? 'bg-[#609138]' : 'bg-[#98A2B3]')} aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="relative flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-full text-[24px] font-extrabold text-white" style={{ background: tone }}>
      {initials(name)}
      <span className={cx('absolute bottom-0.5 right-0.5 h-4 w-4 rounded-full border-2 border-white', active ? 'bg-[#609138]' : 'bg-[#98A2B3]')} aria-hidden="true" />
    </span>
  );
}

function normalize(tech) {
  return {
    id: tech.id,
    name: tech.name || 'Unnamed',
    roleLabel: tech.roleLabel || 'Technician',
    phone: tech.phone || tech.mobile || '',
    email: tech.email || '',
    active: tech.isAvailable !== false,
    avatarUrl: tech.avatarUrl || tech.photoUrl || tech.profileImageUrl || tech.imageUrl || '',
  };
}

export default function EmployeeManagementPage() {
  const router = useRouter();
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [seats, setSeats] = useState(null); // { used, limit } | null while unknown

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    fetchTechnicians()
      .then((rows) => {
        if (alive) setList(rows.map(normalize));
      })
      .catch((err) => {
        if (alive) setError(err.message || 'Could not load your team.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    // The seat limit lives on the OWNER's subscription (owner profile + plan) —
    // a shop login never fetches either; its ring just counts its own team.
    if (!isOwnerSession(readShopOwner())) return undefined;
    let alive = true;
    // Subscription v2: employeeLimit is per shop and lives in /subscriptions/me entitlements.
    fetchSubscriptionMe()
      .then((me) => {
        if (alive && me?.entitlements) setSeats({ used: list.length, limit: me.entitlements.employeeLimit ?? null });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [list.length]);

  const counts = useMemo(() => {
    const c = { total: list.length, active: 0, inactive: 0 };
    list.forEach((e) => {
      if (e.active) c.active += 1;
      else c.inactive += 1;
    });
    return c;
  }, [list]);

  // Ring denominator prefers the real seat limit (the same real seat-usage
  // signal this page already tracked) and falls back to total employees
  // when no seat limit is known yet.
  const [q, setQ] = useState('');
  const [role, setRole] = useState('all');
  const roleKey = (e) => { const r = String(e.roleLabel || '').toLowerCase(); return r.includes('pickup') ? 'pickup' : r.includes('tech') ? 'technician' : 'staff'; };
  const ROLES = [['all', 'All'], ['technician', 'Technician'], ['staff', 'Staff'], ['pickup', 'Pickup']];
  const roleCount = (k) => (k === 'all' ? list.length : list.filter((e) => roleKey(e) === k).length);
  const shown = list.filter((e) => (role === 'all' || roleKey(e) === role) && (!q.trim() || `${e.name} ${e.phone}`.toLowerCase().includes(q.trim().toLowerCase())));
  const limit = seats?.limit;

  return (
    <div className="-mx-4 -my-5 min-h-[calc(100vh-4rem)] bg-[#F3F4F6] pb-10 sm:-mx-6 sm:-my-6">
      <div className="flex items-center gap-3 border-b border-[#E5E7EB] bg-white px-4 py-3">
        <button type="button" onClick={() => router.back()} aria-label="Back" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] bg-[#F3F4F6]"><ChevronLeft className="h-6 w-6" /></button>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="text-[24px] font-extrabold text-[#111111]">Employees</h1>
          <p className="text-[15px] text-[#475467]">{loading ? 'Loading…' : `${counts.active} active · ${counts.total} total`}</p>
        </div>
        <Link href="/shop-home/employee/team/new" className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#035C6C] px-5 py-3 text-[16px] font-extrabold text-white hover:bg-[#024A57]"><UserPlus className="h-5 w-5" />Add</Link>
      </div>

      <div className="mx-auto max-w-[900px] space-y-4 px-4 pt-4">
        {error ? <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><Info className="mt-0.5 h-4 w-4 shrink-0" />{error}</div> : null}

        <div className="flex items-center gap-4 rounded-[22px] border border-[#E5E7EB] bg-white p-4 shadow-sm">
          <span className="flex h-[88px] w-[88px] shrink-0 items-center justify-center rounded-full border-[6px] border-[#035C6C] text-[20px] font-extrabold text-[#111111]">{loading ? '—' : counts.active}</span>
          <div className="min-w-0 flex-1">
            <p className="text-[20px] font-extrabold text-[#111111]">Your Team</p>
            <p className="text-[15px] text-[#475467]">{counts.active} active · {limit == null || limit < 0 ? 'unlimited seats' : `${Math.max(0, limit - counts.total)} seats left`}</p>
          </div>
          <span className="flex w-[84px] shrink-0 flex-col items-center rounded-2xl bg-[#EEF6E8] py-3"><b className="text-[22px] text-[#609138]">{counts.active}</b><span className="text-[14px] text-[#609138]">Active</span></span>
          <span className="flex w-[84px] shrink-0 flex-col items-center rounded-2xl bg-[#F3F4F6] py-3"><b className="text-[22px] text-[#6B7280]">{counts.inactive}</b><span className="text-[14px] text-[#6B7280]">Inactive</span></span>
        </div>

        <label className="flex h-14 items-center gap-3 rounded-2xl border border-[#E5E7EB] bg-white px-4">
          <Search className="h-5 w-5 text-[#98A2B3]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or mobile" className="min-w-0 flex-1 bg-transparent text-[16px] outline-none" />
        </label>

        <div className="-mx-1 flex gap-2 overflow-x-auto px-1">
          {ROLES.map(([k, l]) => (
            <button key={k} type="button" onClick={() => setRole(k)} className={cx('shrink-0 rounded-full border px-5 py-2.5 text-[16px] font-bold', role === k ? 'border-[#035C6C] bg-[#035C6C] text-white' : 'border-[#E5E7EB] bg-white text-[#111111]')}>
              {l} <span className={role === k ? 'text-white/80' : 'text-[#98A2B3]'}>{roleCount(k)}</span>
            </button>
          ))}
        </div>

        {loading ? [0, 1, 2].map((i) => <div key={i} className="h-[100px] animate-pulse rounded-[22px] bg-white" />)
          : shown.length === 0 ? <div className="rounded-[22px] bg-white py-6"><EmptyState icon={Users} title={list.length ? 'No employees match' : 'No employees yet'} description={list.length ? 'Try another name, number or role.' : 'Tap Add to create your first employee.'} /></div>
          : shown.map((e, i) => <EmployeeCard key={e.id} employee={e} tone={TONES[i % TONES.length]} kind={roleKey(e)} />)}

        <p className="flex items-start gap-2 px-1 text-[15px] text-[#6B7280]"><Info className="mt-0.5 h-5 w-5 shrink-0" />Tap an employee to edit. Only active employees can access the shop.</p>
      </div>
    </div>
  );
}

const TONES = ['#035C6C', '#0788C9', '#609138', '#B45A00'];
const ROLE_STYLE = {
  technician: { icon: Wrench, cls: 'bg-[#E5F3F5] text-[#035C6C]' },
  staff: { icon: UserCog, cls: 'bg-[#E3F1FB] text-[#0B5A8A]' },
  pickup: { icon: Truck, cls: 'bg-[#FFF1E0] text-[#B45A00]' },
};

// Card opens Employee Details. The Active switch is display-only: there is no
// activate/deactivate-employee endpoint to call.
function EmployeeCard({ employee, tone, kind }) {
  const rs = ROLE_STYLE[kind];
  const RoleIcon = rs.icon;
  return (
    <div className="flex items-center gap-4 rounded-[22px] border border-[#E5E7EB] bg-white p-4 shadow-sm">
      <Link href={`/shop-home/employee/team/view/?id=${encodeURIComponent(employee.id)}`} className={cx('flex min-w-0 flex-1 items-center gap-4', FOCUS_RING)}>
        <Avatar name={employee.name} url={employee.avatarUrl} active={employee.active} tone={tone} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[19px] font-extrabold text-[#111111]">{employee.name}</span>
          <span className="mt-1 flex min-w-0 items-center gap-2.5">
            <span className={cx('inline-flex min-w-0 max-w-[60%] items-center gap-1.5 truncate rounded-full px-3 py-1 text-[15px] font-bold', rs.cls)}><RoleIcon className="h-4 w-4 shrink-0" /><span className="truncate">{employee.roleLabel}</span></span>
            <span className="truncate text-[15px] text-[#6B7280]">{employee.phone}</span>
          </span>
        </span>
      </Link>
      {employee.phone ? <a href={`tel:${employee.phone}`} aria-label={`Call ${employee.name}`} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#E5F3F5] text-[#035C6C]"><Phone className="h-6 w-6" /></a> : null}
      <span className="flex w-[72px] shrink-0 flex-col items-center gap-1.5" title="Status changes are made in the Partner App.">
        <span aria-hidden="true" className={cx('flex h-6 w-12 items-center rounded-full p-0.5', employee.active ? 'justify-end bg-[#9FD3DB]' : 'justify-start bg-[#D0D5DD]')}><span className={cx('h-7 w-7 rounded-full shadow', employee.active ? 'bg-[#035C6C]' : 'bg-white')} /></span>
        <span className={cx('text-[15px] font-bold', employee.active ? 'text-[#609138]' : 'text-[#98A2B3]')}>{employee.active ? 'Active' : 'Inactive'}</span>
      </span>
    </div>
  );
}
