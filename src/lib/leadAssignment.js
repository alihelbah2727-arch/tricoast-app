import { base44 } from '@/api/base44Client';
import { queryClientInstance } from '@/lib/query-client';

// Who may decide which rep owns a lead.
//
// Sales consultants work leads but never reassign them: assignment belongs to a
// manager, admin or data admin. The Lead entity carries a field-level write lock
// on `assigned_to_email` / `assigned_to_name` for exactly those roles, so this
// helper mirrors that rule in the UI — the controls stay read-only for
// consultants instead of letting a save fail at the database.

// The roles the Lead entity itself allows to write the assignment fields.
const LEAD_ASSIGNMENT_WRITE_ROLES = ['admin', 'sales_manager', 'data_admin'];

/**
 * True when this user may actually write `assigned_to_email` / `assigned_to_name`.
 * Mirrors the Lead entity's field-level rule, so a save never sends fields the
 * database will reject (the "not allowed to set the following fields" error).
 */
export function canWriteLeadAssignment(user) {
  return LEAD_ASSIGNMENT_WRITE_ROLES.includes(String(user?.role || '').trim().toLowerCase());
}

export function isSalesConsultant(user) {
  const role = String(user?.role || '').trim().toLowerCase();
  return role === 'user' || role === 'consultant';
}

export function canAssignLeads(user) {
  return !isSalesConsultant(user);
}

/**
 * Claims a just-created lead for the signed-in consultant.
 *
 * Creation and assignment are two requests because the Lead entity's field lock
 * keeps consultants from writing the assignment fields themselves, so a single
 * dropped call used to leave their new lead unassigned — and therefore missing
 * from their dashboard. Retry once before giving up, and refresh the reads the
 * consultant's dashboard is built from so the lead shows up at once.
 */
const DASHBOARD_LEAD_KEYS = [
  ['leads'], ['kpi-rep-leads'], ['kpi-active-leads'],
  ['kpi-lead-status-counts'], ['kpi-all-lead-status-counts'],
  ['briefing-totals'], ['briefing-lists'],
];

export async function claimLeadForSelf(leadId) {
  if (!leadId) return false;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await base44.functions.invoke('claimLeadAssignment', { lead_id: leadId });
      DASHBOARD_LEAD_KEYS.forEach((queryKey) => queryClientInstance.invalidateQueries({ queryKey }));
      return true;
    } catch (err) {
      if (attempt === 1) {
        console.warn('claimLeadAssignment failed:', err?.message || err);
        return false;
      }
    }
  }
  return false;
}

/** A lead payload with the assignment fields removed, for consultant saves. */
export function withoutLeadAssignment(payload) {
  if (!payload) return payload;
  const { assigned_to_email, assigned_to_name, ...rest } = payload;
  return rest;
}