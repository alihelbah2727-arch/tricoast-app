import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Check, UserCircle } from 'lucide-react';
import { isLocalCopy } from '@/lib/localOnly';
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

// Local copy only: the local server can list the staff of the data in use and sign
// in as any of them, so a role can be tried as a real person with their own work.
// On the real app these addresses do not exist and the switcher behaves as before.
async function localAsk(path, method = 'GET', body) {
  if (!isLocalCopy()) throw new Error('local copy only');
  const r = await fetch(`/api/apps/${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`Answer ${r.status}`);
  return r.json();
}

// Renders when the user has at least one *additional* role to switch to.
// Admins with no explicit available_roles get the full role list (they can
// access everything anyway). Clicking a target calls switchActiveRole then
// hard-reloads so every in-page query re-runs under the new role's RLS context.
export default function RoleSwitcher() {
  const { user, checkUserAuth } = useAuth();
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const ref = useRef(null);
  const [people, setPeople] = useState(null); // local copy: staff list, else null
  const [pickRole, setPickRole] = useState(null); // role whose people are listed
  const [find, setFind] = useState('');

  useEffect(() => { localAsk('local-users').then((u) => setPeople(Array.isArray(u) ? u : null)).catch(() => setPeople(null)); }, []);
  useEffect(() => { if (!open) { setPickRole(null); setFind(''); } }, [open]);

  const assignedRoles = Array.isArray(user?.available_roles) && user.available_roles.length > 0
    ? user.available_roles
    : (user?.role === 'admin' ? ALL_ROLES : []);
  const me = people?.find((p) => p.id === user?.id) || null;
  const viewingOther = Boolean(me && !me.mine);
  const mine = people?.find((p) => p.mine && p.role === 'admin') || people?.find((p) => p.mine) || null;
  const peopleByRole = (role) => (people || []).filter((p) => p.role === role && !p.mine);
  // Locally every role that has staff is offered, also while viewing as someone else.
  const localRoles = people ? ALL_ROLES.filter((r) => peopleByRole(r).length > 0) : [];
  const extraRoles = people
    ? [...new Set([...assignedRoles, ...localRoles])].filter(r => r && (r !== user.role || peopleByRole(r).length > 0))
    : assignedRoles.filter(r => r && r !== user.role);

  const signInAs = async (id) => {
    setSwitching(true);
    try { const { access_token } = await localAsk('local-sign-in-as', 'POST', { id }); window.location.href = `/?access_token=${encodeURIComponent(access_token)}`; }
    catch (e) { toast.error('Could not sign in as that person: ' + (e?.message || e)); setSwitching(false); }
  };

  useEffect(() => {
    if (!open) return;
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, [open]);

  // Hide entirely when the user has no extra roles to switch to.
  if (extraRoles.length === 0 && !viewingOther) return null;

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
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all whitespace-nowrap disabled:opacity-60 ${viewingOther ? 'bg-amber-500 text-white' : 'text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent'}`}
        data-testid="role-switcher"
        title={`Active role: ${ROLE_LABELS[user.role] || user.role} · click to switch`}
      >
        <UserCircle className="w-4 h-4" />
        <span className="hidden sm:inline max-w-[13rem] truncate">{viewingOther ? `${me.name} · ` : ''}{ROLE_LABELS[user.role] || user.role}</span>
        <ChevronDown className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className={`absolute right-0 top-full mt-1 ${people ? 'w-96' : 'w-48'} bg-popover border border-border rounded-lg shadow-xl py-1 z-50`}>
          {pickRole ? (
            <>
              <button
                onClick={(e) => { e.stopPropagation(); setPickRole(null); setFind(''); }}
                className="w-full flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> {ROLE_LABELS[pickRole] || pickRole}: choose who to view as
              </button>
              {peopleByRole(pickRole).length > 8 && (
                <div className="px-2 pb-1">
                  <input
                    autoFocus
                    value={find}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setFind(e.target.value)}
                    placeholder="Find a person or region"
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground"
                  />
                </div>
              )}
              <div className="max-h-[55vh] overflow-y-auto">
                {peopleByRole(pickRole)
                  .filter((p) => !find.trim() || `${p.name} ${p.region}`.toLowerCase().includes(find.trim().toLowerCase()))
                  .sort((a, b) => ((b.leads || 0) + (b.quotes || 0)) - ((a.leads || 0) + (a.quotes || 0)) || a.name.localeCompare(b.name))
                  .map((p) => (
                    <button
                      key={p.id}
                      onClick={(e) => { e.stopPropagation(); signInAs(p.id); }}
                      disabled={switching}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-sm hover:bg-muted text-foreground disabled:opacity-60 ${p.id === user.id ? 'font-semibold' : ''}`}
                    >
                      <span className="truncate">{p.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{p.id === user.id ? 'viewing now' : [p.region, (p.leads || p.quotes) ? `${p.leads || 0} leads · ${p.quotes || 0} quotes` : 'no leads or quotes'].filter(Boolean).join(' · ')}</span>
                    </button>
                  ))}
              </div>
              {!viewingOther && assignedRoles.includes(pickRole) && pickRole !== user.role && (
                <button
                  onClick={(e) => { e.stopPropagation(); handleSwitch(pickRole); }}
                  disabled={switching}
                  className="w-full border-t border-border mt-1 px-3 py-2 text-left text-xs text-muted-foreground hover:bg-muted disabled:opacity-60"
                >
                  Or switch my own account to this role (it has none of their work)
                </button>
              )}
            </>
          ) : (
            <>
              {viewingOther && mine && (
                <button
                  onClick={(e) => { e.stopPropagation(); signInAs(mine.id); }}
                  disabled={switching}
                  className="w-full flex items-center gap-1 px-3 py-2 text-sm font-semibold text-amber-700 dark:text-amber-400 hover:bg-muted border-b border-border disabled:opacity-60"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Back to my own sign-in
                </button>
              )}
              <p className="px-3 py-1 text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">{people ? 'View the app as' : 'Switch active role'}</p>
              {/* Active role (current) shown first with a check */}
              <button
                onClick={(e) => { e.stopPropagation(); setOpen(false); }}
                className="w-full flex items-center justify-between px-3 py-2 text-sm bg-primary/10 text-primary font-semibold"
              >
                <span className="truncate">{viewingOther ? `${me.name} · ` : ''}{ROLE_LABELS[user.role] || user.role}</span>
                <Check className="w-3.5 h-3.5 shrink-0" />
              </button>
              {extraRoles.map(r => {
                const n = people ? peopleByRole(r).length : 0;
                return (
                  <button
                    key={r}
                    onClick={(e) => { e.stopPropagation(); if (n > 0) setPickRole(r); else handleSwitch(r); }}
                    disabled={switching || (viewingOther && n === 0)}
                    className="w-full flex items-center justify-between px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors disabled:opacity-60"
                  >
                    {ROLE_LABELS[r] || r}
                    {people && (n > 0
                      ? <span className="flex items-center gap-1 text-xs text-muted-foreground">{n} {n === 1 ? 'person' : 'people'} <ChevronRight className="w-3.5 h-3.5" /></span>
                      : <span className="text-xs text-muted-foreground">nobody in this data</span>)}
                  </button>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );
}