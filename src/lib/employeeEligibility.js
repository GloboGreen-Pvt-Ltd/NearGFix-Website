/**
 * Assignment eligibility for the shop's employees, from real backend data:
 *   GET {TICKET}/technicians           — active flag (isAvailable), userId, role, owner flags when the server sends them
 *   GET {TICKET}/technicians/presence  — today's checkedIn / checkInTime / checkOutTime (owner only)
 * Mirrors the server rule (EmployeeAttendance.isAssignable): active AND (owner-with-Owner-as-Technician OR checked in, not out).
 * The server re-checks on every assign call; this only drives the UI.
 */
import { TICKET_BASE } from '@/lib/api';
import { shopRequest } from '@/lib/shopApi';
import { fetchTechnicians } from '@/lib/shopDashboard';

const STATUS_ORDER = { ELIGIBLE: 0, CHECKED_OUT: 1, NOT_CHECKED_IN: 2, INACTIVE: 3, UNKNOWN: 4 };
export const STATUS_LABEL = {
  ELIGIBLE: 'Checked in',
  OWNER: 'Owner · Technician',
  CHECKED_OUT: 'Checked out',
  NOT_CHECKED_IN: 'Not checked in',
  INACTIVE: 'Inactive',
  UNKNOWN: 'Attendance unavailable',
};

export function timeLabel(v) {
  if (!v) return '';
  const s = String(v);
  const d = /T/.test(s) ? new Date(s) : null;
  if (d && !Number.isNaN(d.getTime())) return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  const m = s.match(/(\d{1,2}):(\d{2})/);
  if (!m) return '';
  const h = Number(m[1]);
  return `${String(h % 12 || 12).padStart(2, '0')}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}

export async function fetchAssignableEmployees() {
  const [techs, presence] = await Promise.all([
    fetchTechnicians(),
    shopRequest(TICKET_BASE(), '/technicians/presence').catch(() => null),
  ]);
  const byId = new Map((presence?.employees || []).map((p) => [String(p.employeeId), p]));
  return (Array.isArray(techs) ? techs : []).map((t) => {
    const p = byId.get(String(t.id));
    const active = t.isAvailable !== false && t.isActive !== false;
    const ownerTech = t.isOwner === true && t.ownerTechEnabled === true;
    let status;
    if (!active) status = 'INACTIVE';
    else if (ownerTech) status = 'OWNER';
    else if (!presence) status = 'UNKNOWN';
    else if (p?.checkedIn) status = 'ELIGIBLE';
    else if (p?.checkOutTime) status = 'CHECKED_OUT';
    else status = 'NOT_CHECKED_IN';
    return {
      id: String(t.id),
      userId: t.userId ? String(t.userId) : null,
      name: t.name || 'Employee',
      phone: t.phone || t.mobile || '',
      role: t.roleLabel || 'Employee',
      status,
      // Unknown (no presence access) stays selectable: the server decides.
      eligible: status === 'ELIGIBLE' || status === 'OWNER' || status === 'UNKNOWN',
      checkInTime: p?.checkInTime || null,
      checkOutTime: p?.checkOutTime || null,
    };
  }).sort((a, b) => Number(b.eligible) - Number(a.eligible)
    || (STATUS_ORDER[a.status] ?? 0) - (STATUS_ORDER[b.status] ?? 0)
    || a.name.localeCompare(b.name));
}

export const isAttendanceError = (e) => /check(ed)?[ -]?in|checked out|attendance|not available/i.test(String(e?.message || e || ''));
