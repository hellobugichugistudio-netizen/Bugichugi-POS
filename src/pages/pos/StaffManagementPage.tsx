import React, { useMemo, useState } from 'react';
import { Check, Copy, Eye, EyeOff, Plus, Search, X } from 'lucide-react';
import { usePos } from '../../context/PosContext';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../services/api';
import type { UserRole } from '../../types/domain';

const SHIFT_PRESETS = [
  'Morning (09:00–17:00)',
  'Evening (16:00–00:00)',
  'Full Day (10:00–22:00)',
  'Split (11:00–15:00 / 18:00–23:00)',
];

export function StaffManagementPage() {
  const { user } = useAuth();
  const canAssignOwner = Boolean(user && user.role === 'OWNER');
  const canAssignAdmin = Boolean(user && user.role === 'OWNER');
  const canAssignManager = Boolean(user && (user.role === 'OWNER' || user.role === 'ADMIN'));
  const { staff, auditLogs, refreshData } = usePos();
  const [modalOpen, setModalOpen] = useState(false);
  const [roleFilter, setRoleFilter] = useState<'ALL' | Exclude<UserRole, 'SUPER_ADMIN'>>('ALL');
  const [attendanceFilter, setAttendanceFilter] = useState<'ALL' | 'PRESENT' | 'LATE' | 'OFF_DUTY'>('ALL');
  const [logSearch, setLogSearch] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdInvitation, setCreatedInvitation] = useState<{ email: string; role: string; inviteToken: string; expiresAt: string } | null>(null);
  const [showInviteToken, setShowInviteToken] = useState(false);
  const [copiedInvitationValue, setCopiedInvitationValue] = useState<'link' | 'token' | null>(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '+880 ',
    role: 'CASHIER',
    shift: 'Morning (09:00–17:00)',
  });

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      const invitation = await apiRequest<{ email: string; role: string; inviteToken: string; expiresAt: string }>('/pos/staff', { method: 'POST', body: JSON.stringify(form) });
      if (!invitation?.inviteToken || !invitation.email || !invitation.expiresAt) {
        throw new Error('Invitation was created, but the one-time sharing details were not returned. Do not retry immediately; refresh the staff list first.');
      }
      setCreatedInvitation(invitation);
      setShowInviteToken(false);
      setCopiedInvitationValue(null);
      setModalOpen(false);
      setForm({ name: '', email: '', phone: '+880 ', role: 'CASHIER', shift: 'Morning (09:00–17:00)' });
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add staff member.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyInvitationValue = async (value: string, kind: 'link' | 'token') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedInvitationValue(kind);
    } catch {
      setErrorMsg('Clipboard access was blocked. Select and copy the value manually.');
    }
  };

  const invitationSignInLink = createdInvitation ? `${window.location.origin}/auth/login` : '';

  const updateStaff = async (id: string, patch: Record<string, unknown>) => {
    setErrorMsg('');
    try {
      await apiRequest(`/pos/staff/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update staff record.');
    }
  };

  const activeCount = staff.filter((s) => s.isActive).length;
  const presentCount = staff.filter((s) => s.todayAttendance === 'PRESENT').length;
  const lateOffCount = staff.filter((s) => s.todayAttendance === 'LATE' || s.todayAttendance === 'OFF_DUTY').length;

  const filteredStaff = useMemo(
    () =>
      staff
        .filter((s) => (roleFilter === 'ALL' ? true : s.role === roleFilter))
        .filter((s) => (attendanceFilter === 'ALL' ? true : s.todayAttendance === attendanceFilter)),
    [staff, roleFilter, attendanceFilter]
  );

  const filteredLogs = useMemo(
    () =>
      auditLogs.filter((log) =>
        logSearch.trim()
          ? log.actorName.toLowerCase().includes(logSearch.toLowerCase()) ||
            log.action.toLowerCase().includes(logSearch.toLowerCase()) ||
            log.details.toLowerCase().includes(logSearch.toLowerCase())
          : true
      ),
    [auditLogs, logSearch]
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Staff &amp; Role Management</h1>
          <p className="text-xs text-neutral-500 mt-0.5">Invite managers, cashiers, and kitchen staff by individual Google email — access auto-links on first verified sign-in.</p>
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 self-start">
          <Plus className="w-3.5 h-3.5" /> Invite Staff Member
        </button>
      </div>

      {/* 4-Card Staff KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Staff', value: String(staff.length), sub: 'Assigned workspace members' },
          { label: 'Active Accounts', value: String(activeCount), sub: 'Enabled for POS access' },
          { label: 'Present Today', value: String(presentCount), sub: 'Marked on active duty' },
          { label: 'Late / Off Duty', value: String(lateOffCount), sub: 'Requires roster attention' },
        ].map((kpi) => (
          <div key={kpi.label} className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
            <div className="text-xs text-neutral-500">{kpi.label}</div>
            <div className="font-display text-2xl font-bold font-mono tabular-nums mt-1">{kpi.value}</div>
            <div className="text-[11px] text-neutral-500 mt-0.5">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {createdInvitation && (
        <section className="p-4 sm:p-5 rounded-xl border border-emerald-300 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/20 space-y-3" aria-live="polite">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">Invitation created — share it now</h2>
              <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-1">{createdInvitation.email} · {createdInvitation.role} · Expires {new Date(createdInvitation.expiresAt).toLocaleString()}</p>
            </div>
            <button type="button" onClick={() => { setCreatedInvitation(null); setShowInviteToken(false); setCopiedInvitationValue(null); }} aria-label="Dismiss invitation details" className="text-neutral-500 hover:text-neutral-900 dark:hover:text-white"><X className="w-4 h-4" /></button>
          </div>
          <p className="text-xs text-neutral-600 dark:text-neutral-300">The sign-in link contains no secret. The invited person must sign in with the exact verified Google email above; the pending invitation is then matched by the server.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void copyInvitationValue(invitationSignInLink, 'link')} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700"><Copy className="w-3.5 h-3.5" />{copiedInvitationValue === 'link' ? 'Link copied' : 'Copy Invitation Link'}</button>
            <button type="button" onClick={() => setShowInviteToken((value) => !value)} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-semibold">{showInviteToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}{showInviteToken ? 'Hide Token' : 'Show Token'}</button>
            <button type="button" onClick={() => void copyInvitationValue(createdInvitation.inviteToken, 'token')} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-semibold"><Copy className="w-3.5 h-3.5" />{copiedInvitationValue === 'token' ? 'Token copied' : 'Copy Token'}</button>
          </div>
          {showInviteToken && <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-900 bg-white dark:bg-neutral-950"><label className="block text-[11px] font-semibold text-amber-800 dark:text-amber-300 mb-1">One-time invitation token — keep private</label><code className="block break-all select-all text-xs text-neutral-800 dark:text-neutral-200">{createdInvitation.inviteToken}</code></div>}
          <p className="text-[11px] text-amber-800 dark:text-amber-300">This token is shown only in this page session and cannot be recovered after dismissing or reloading. Share it only through a trusted private channel.</p>
        </section>
      )}

      {/* Staff Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs">
          {(['ALL', 'OWNER', 'ADMIN', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter(r)}
              className={`px-2.5 py-1 rounded font-medium ${roleFilter === r ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm' : 'text-neutral-500'}`}
            >
              {r === 'ALL' ? 'All Roles' : r.replace('_', ' ')}
            </button>
          ))}
        </div>

        <div className="inline-flex p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs">
          {(['ALL', 'PRESENT', 'LATE', 'OFF_DUTY'] as const).map((att) => (
            <button
              key={att}
              type="button"
              onClick={() => setAttendanceFilter(att)}
              className={`px-2.5 py-1 rounded font-medium ${attendanceFilter === att ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm' : 'text-neutral-500'}`}
            >
              {att === 'ALL' ? 'All Attendance' : att.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500">
            <tr>
              <th className="py-3 px-4">Employee</th>
              <th className="py-3 px-4">Role</th>
              <th className="py-3 px-4">Assigned Shift</th>
              <th className="py-3 px-4">Attendance</th>
              <th className="py-3 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
            {filteredStaff.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 px-4 text-center text-neutral-500">
                  No staff members match the selected role or attendance filter.
                </td>
              </tr>
            ) : (
              filteredStaff.map((st) => {
                const shiftOptions = SHIFT_PRESETS.includes(st.shift) ? SHIFT_PRESETS : [st.shift, ...SHIFT_PRESETS];
                return (
                  <tr key={st.id}>
                    <td className="py-3 px-4">
                      <div className="font-semibold">{st.name}</div>
                      <div className="text-neutral-500">{st.email} · {st.phone}</div>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={st.role}
                        disabled={st.role === 'OWNER' && !canAssignOwner}
                        onChange={(e) => void updateStaff(st.id, { role: e.target.value })}
                        className="px-2 py-1 rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs disabled:opacity-50"
                      >
                        {(canAssignOwner || st.role === 'OWNER') && <option value="OWNER">Owner</option>}
                        {canAssignAdmin && <option value="ADMIN">Admin</option>}
                  {canAssignManager && <option value="MANAGER">Manager</option>}
                        <option value="CASHIER">Cashier</option>
                        <option value="KITCHEN_STAFF">Kitchen Staff</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={st.shift}
                        onChange={(e) => void updateStaff(st.id, { shift: e.target.value })}
                        className="px-2 py-1 rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs"
                      >
                        {shiftOptions.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={st.todayAttendance}
                        disabled={st.inviteStatus === 'PENDING_INVITE'}
                        onChange={(e) => void updateStaff(st.id, { todayAttendance: e.target.value })}
                        className="px-2 py-1 rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs disabled:opacity-50"
                      >
                        <option value="PRESENT">Present</option>
                        <option value="LATE">Late</option>
                        <option value="OFF_DUTY">Off Duty</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-col items-start gap-1">
                        <span
                          className={`text-[11px] font-medium ${
                            st.inviteStatus === 'PENDING_INVITE'
                              ? 'text-amber-700 dark:text-amber-300'
                              : !st.isActive || st.inviteStatus === 'REVOKED'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {st.inviteStatus === 'PENDING_INVITE'
                            ? 'Pending Google Sign-In'
                            : !st.isActive || st.inviteStatus === 'REVOKED'
                              ? 'Revoked'
                              : 'Linked Active'}
                        </span>
                        <button
                          type="button"
                          disabled={st.role === 'OWNER' && !canAssignOwner}
                          onClick={() => void updateStaff(st.id, { isActive: !st.isActive })}
                          className="text-[11px] underline text-neutral-600 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white disabled:opacity-40 disabled:no-underline"
                        >
                          {st.isActive ? (st.inviteStatus === 'PENDING_INVITE' ? 'Revoke Invite' : 'Deactivate') : 'Restore Access'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Role Permissions Matrix */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-3">
          <h2 className="font-display font-semibold text-base">Role Permission Matrix</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500">
                <tr>
                  <th className="py-2">Capability</th>
                  <th className="py-2">Owner</th>
                  <th className="py-2">Manager</th>
                  <th className="py-2">Cashier</th>
                  <th className="py-2">Kitchen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {[
                  ['POS Checkout & Receipts', 'Yes', 'Yes', 'Yes', '—'],
                  ['Kitchen Display Updates', 'Yes', 'Yes', 'Yes', 'Yes'],
                  ['Refunds / Voids / Menu Edit', 'Yes', 'Yes', '—', '—'],
                  ['Inventory & Purchasing', 'Yes', 'Yes', '—', 'View'],
                  ['Finance Reports & Staff', 'Yes', 'Yes', '—', '—'],
                ].map((row) => (
                  <tr key={row[0]}>
                    <td className="py-2 font-medium">{row[0]}</td>
                    <td className="py-2">{row[1]}</td>
                    <td className="py-2">{row[2]}</td>
                    <td className="py-2">{row[3]}</td>
                    <td className="py-2">{row[4]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-semibold text-base">Recent Staff Activity Logs</h2>
            <div className="relative w-44">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Filter logs..."
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                className="w-full pl-7 pr-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs"
              />
            </div>
          </div>
          <div className="space-y-2 max-h-[240px] overflow-y-auto text-xs">
            {filteredLogs.length === 0 ? (
              <p className="text-neutral-500">No activity logs match the filter.</p>
            ) : (
              filteredLogs.slice(0, 15).map((log) => (
                <div key={log.id} className="py-2 border-b border-neutral-100 dark:border-neutral-800 last:border-0">
                  <div className="flex justify-between font-medium">
                    <span>{log.actorName} ({log.actorRole})</span>
                    <span className="font-mono tabular-nums text-[11px] text-neutral-500">{new Date(log.createdAt).toLocaleTimeString()}</span>
                  </div>
                  <div className="text-neutral-500 mt-0.5">{log.action}: {log.details}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => void handleAddStaff(e)} className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Invite Staff Member</h3>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close invite staff dialog"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-[11px] text-neutral-500 leading-relaxed">
              Enter your employee&apos;s individual Google email address. When they sign in with Google, their account automatically links to this restaurant workspace with their assigned role.
            </p>
            <input type="text" required placeholder="Employee Name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <input type="email" required placeholder="Google Email Address" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <input type="tel" required placeholder="Phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm">
              {canAssignAdmin && <option value="ADMIN">Admin</option>}
            {canAssignManager && <option value="MANAGER">Manager</option>}
              <option value="CASHIER">Cashier</option>
              <option value="KITCHEN_STAFF">Kitchen Staff</option>
              {canAssignOwner && <option value="OWNER">Owner</option>}
            </select>
            <select value={form.shift} onChange={(e) => setForm((f) => ({ ...f, shift: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm">
              {SHIFT_PRESETS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">Cancel</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold disabled:opacity-60">
                {submitting ? 'Sending Invite...' : 'Send Invite'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
