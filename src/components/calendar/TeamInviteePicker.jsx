import React from 'react';
import { Check, UserPlus, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ROLE_LABELS } from '@/lib/roleLabels';
import { formatPersonName } from '@/lib/displayName';

// Every role a user holds — their primary role plus any extra roles assigned.
const userRoles = (u) => {
  const set = new Set();
  if (u?.role) set.add(u.role);
  (u?.available_roles || []).forEach(r => { if (r) set.add(r); });
  return set;
};

// Emails of every user who holds at least one of the given roles.
export function emailsForRoles(users, roles) {
  if (!roles?.length) return [];
  const found = new Set();
  (users || []).forEach(u => {
    if (!u?.email) return;
    const held = userRoles(u);
    if (roles.some(r => held.has(r))) found.add(u.email.toLowerCase());
  });
  return [...found];
}

/**
 * Team invitee picker for the meeting form: pick individual app users, or
 * pull in everyone holding a role. Role selections are shown as distinct
 * chips with the members they bring in listed underneath.
 */
export default function TeamInviteePicker({
  users = [],
  members = [],
  roles = [],
  onMembersChange,
  onRolesChange,
}) {
  const roleEmails = emailsForRoles(users, roles);
  const included = new Set([...members, ...roleEmails].map(e => String(e).toLowerCase()));
  const memberOptions = (users || []).filter(u => u?.email && !included.has(u.email.toLowerCase()));

  const roleCounts = {};
  (users || []).forEach(u => userRoles(u).forEach(r => { roleCounts[r] = (roleCounts[r] || 0) + 1; }));
  const roleOptions = Object.keys(ROLE_LABELS)
    .filter(r => roleCounts[r])
    .map(r => ({ value: r, label: ROLE_LABELS[r], count: roleCounts[r] }));

  const roleMemberNames = [...new Set(
    (users || [])
      .filter(u => u?.email && roles.some(r => userRoles(u).has(r)))
      .map(u => u.full_name || u.email)
  )];

  const addMember = (email) => {
    if (!email || members.includes(email)) return;
    onMembersChange([...members, email]);
  };
  const removeMember = (email) => onMembersChange(members.filter(e => e !== email));
  const toggleRole = (role) => onRolesChange(roles.includes(role) ? roles.filter(r => r !== role) : [...roles, role]);

  return (
    <div>
      <div className="flex items-center justify-between">
        <label className="text-xs font-medium flex items-center gap-1.5">
          <UserPlus className="w-3.5 h-3.5" /> Team members
        </label>
        {(members.length > 0 || roles.length > 0) && (
          <span className="text-[11px] text-muted-foreground">{included.size} invited</span>
        )}
      </div>

      <div className="mt-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Select value="" onValueChange={addMember}>
          <SelectTrigger><SelectValue placeholder="Add a person…" /></SelectTrigger>
          <SelectContent>
            {memberOptions.length === 0 ? (
              <SelectItem value="_none" disabled>No more people</SelectItem>
            ) : memberOptions.map(u => (
              <SelectItem key={u.id || u.email} value={u.email}>{formatPersonName(u.full_name) || u.email}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" className="justify-start gap-2 font-normal text-sm">
              <Users className="w-3.5 h-3.5 text-muted-foreground" />
              {roles.length === 0 ? 'Add by role…' : `${roles.length} ${roles.length === 1 ? 'role' : 'roles'} selected`}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 p-1">
            {roleOptions.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">No roles to choose from yet.</p>
            ) : roleOptions.map(r => {
              const active = roles.includes(r.value);
              return (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => toggleRole(r.value)}
                  className={`flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-left hover:bg-accent ${active ? 'font-medium' : ''}`}
                >
                  <span className={`flex h-4 w-4 items-center justify-center rounded border ${active ? 'bg-primary border-primary text-primary-foreground' : 'border-input'}`}>
                    {active && <Check className="h-3 w-3" />}
                  </span>
                  <span className="flex-1 truncate">{r.label}</span>
                  <span className="text-[11px] text-muted-foreground">{r.count}</span>
                </button>
              );
            })}
          </PopoverContent>
        </Popover>
      </div>

      {(roles.length > 0 || members.length > 0) && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {roles.map(role => (
            <span key={role} className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/30">
              <Users className="w-3 h-3" />
              {ROLE_LABELS[role] || role}
              <span className="text-primary/70">· {roleCounts[role] || 0}</span>
              <button type="button" onClick={() => toggleRole(role)} className="hover:text-destructive"><X className="w-3 h-3" /></button>
            </span>
          ))}
          {members.map(email => (
            <span key={email} className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border">
              {email}
              <button type="button" onClick={() => removeMember(email)} className="hover:text-destructive"><X className="w-3 h-3" /></button>
            </span>
          ))}
        </div>
      )}

      {roleMemberNames.length > 0 && (
        <p className="mt-1 text-[11px] text-muted-foreground truncate" title={roleMemberNames.join(', ')}>
          Via role: {roleMemberNames.slice(0, 4).join(', ')}
          {roleMemberNames.length > 4 ? ` +${roleMemberNames.length - 4} more` : ''}
        </p>
      )}
    </div>
  );
}