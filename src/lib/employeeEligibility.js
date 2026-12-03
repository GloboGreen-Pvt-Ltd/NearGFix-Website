/**
 * Assignment eligibility for the shop's employees, from real backend data:
 *   GET {TICKET}/technicians           — employees with isAvailable and the server's own checkedIn flag
 *   GET {TICKET}/tickets/owner-technician — Owner as Technician (enabled + the owner's technician id)
 *   GET {TICKET}/technicians/presence  — today's checkedIn / checkInTime / checkOutTime (owner only)
 * Mirrors the server rule (EmployeeAttendance.isAssignable): active AND (owner-with-Owner-as-Technician OR checked in, not out).
 * The server re-checks on every assign call; this only drives the UI.
 */
import { TICKET_BASE } from '@/lib/api';
import { shopRequest } from '@/lib/shopApi';
import { fetchTechnicians } from '@/lib/shopDashboard';
import { readShopOwner } from '@/lib/shopAuth';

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
  const [techs, presence, ownerTech] = await Promise.all([
    fetchTechnicians(),
    shopRequest(TICKET_BASE(), '/technicians/presence').catch(() => null),
    shopRequest(TICKET_BASE(), '/tickets/owner-technician').catch(() => null),
  ]);
  const byId = new Map((presence?.employees || []).map((p) => [String(p.employeeId), p]));
  const rows = (Array.isArray(techs) ? techs : []).map((t) => {
    const p = byId.get(String(t.id));
    const active = t.isAvailable !== false && t.isActive !== false;
    let status;
    if (!active) status = 'INACTIVE';
    else if (t.checkedIn === true || p?.checkedIn) status = 'ELIGIBLE';
    else if (t.checkedIn == null && !presence) status = 'UNKNOWN';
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
  });
  // Owner as Technician: assignable without attendance, only while the owner has it switched on.
  if (ownerTech?.enabled && ownerTech.technicianId) {
    const me = readShopOwner() || {};
    rows.push({ id: String(ownerTech.technicianId), userId: me.userId ? String(me.userId) : null, name: me.name || me.ownerName || 'Me (Owner)', phone: me.mobile || '', role: 'Shop Owner', status: 'OWNER', eligible: true, checkInTime: null, checkOutTime: null });
  }
  return rows.sort((a, b) => Number(b.eligible) - Number(a.eligible)
    || (STATUS_ORDER[a.status] ?? 0) - (STATUS_ORDER[b.status] ?? 0)
    || a.name.localeCompare(b.name));
}

export const isAttendanceError = (e) => /check(ed)?[ -]?in|checked out|attendance|not available/i.test(String(e?.message || e || ''));
