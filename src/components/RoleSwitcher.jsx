import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check, UserCircle } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { toast } from 'sonner';

// Human-readable role labels (shared with the Users admin page).
const ROLE_LABELS = {
  admin: 'Admin',
  user: 'Consultant',
  sales_manager: 'Sales Manager',
  scheduling: 'Scheduling',
  po_orderer: 'PO Orderer',
  contractor: 'Contractor',
  subcontractor: 'Subcontractor',
  finance: 'Finance',
  data_admin: 'Data Admin',
  project_manager: 'Project Manager',
  senior_project_manager: 'Senior PM',
  operations_manager: 'Operations Manager',
  contract_admin: 'Contract Admin',
};

// Every role defined on the User entity — surfaced to admins who have no
// explicit available_roles so they can still drop into a role's RLS context.
const ALL_ROLES = Object.keys(ROLE_LABELS);

// Renders when the user has at least one *additional* role to switch to.
// Admins with no explicit available_roles get the full role list (they can
// access everything anyway). Clicking a target calls switchActiveRole then
// hard-reloads so every in-page query re-runs under the new role's RLS context.
export default function RoleSwitcher() {
  const { user, checkUserAuth } = useAuth();
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const ref = useRef(null);

  const assignedRoles = Array.isArray(user?.available_roles) && user.available_roles.length > 0
    ? user.available_roles
    : (user?.role === 'admin' ? ALL_ROLES : []);
  const extraRoles = assignedRoles.filter(r => r && r !== user.role);

  useEffect(() => {
    if (!open) return;
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, [open]);

  // Hide entirely when the user has no extra roles to switch to.
  if (extraRoles.length === 0) return null;

  const handleSwitch = async (role) => {
    if (role === user.role) { setOpen(false); return; }
    setSwitching(true);
    try {
      const res = await base44.functions.invoke('switchActiveRole', { role });
      const data = res?.data || res;
      if (data?.error) throw new Error(data.error);
      toast.success(`Switched to ${ROLE_LABELS[role] || role}`);
      // Refresh the AuthContext in-app user, then hard reload so every page-level
      // query (/dashboard, /purchasing, etc.) re-fetches under the new role.
      try { await checkUserAuth(); } catch { /* reload picks it up */ }
      window.location.reload();
    } catch (e) {
      toast.error('Failed to switch role: ' + (e?.message || e));
      setSwitching(false);
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={(e) => { e.stopPropagation(); setOpen(v => !v); }}
        disabled={switching}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-all whitespace-nowrap disabled:opacity-60"
        title={`Active role: ${ROLE_LABELS[user.role] || user.role} · click to switch`}
      >
        <UserCircle className="w-4 h-4" />
        <span className="hidden sm:inline">{ROLE_LABELS[user.role] || user.role}</span>
        <ChevronDown className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 w-48 bg-popover border border-border rounded-lg shadow-xl py-1 z-50">
          <p className="px-3 py-1 text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">Switch active role</p>
          {/* Active role (current) shown first with a check */}
          <button
            onClick={(e) => { e.stopPropagation(); setOpen(false); }}
            className="w-full flex items-center justify-between px-3 py-2 text-sm bg-primary/10 text-primary font-semibold"
          >
            {ROLE_LABELS[user.role] || user.role}
            <Check className="w-3.5 h-3.5" />
          </button>
          {extraRoles.map(r => (
            <button
              key={r}
              onClick={(e) => { e.stopPropagation(); handleSwitch(r); }}
              disabled={switching}
              className="w-full flex items-center justify-between px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 transition-colors disabled:opacity-60"
            >
              {ROLE_LABELS[r] || r}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}