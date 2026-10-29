// Who may decide which rep owns a lead.
//
// Sales consultants work leads but never reassign them: assignment belongs to a
// manager, admin or data admin. The Lead entity carries a field-level write lock
// on `assigned_to_email` / `assigned_to_name` for exactly those roles, so this
// helper mirrors that rule in the UI — the controls stay read-only for
// consultants instead of letting a save fail at the database.

export function isSalesConsultant(user) {
  const role = String(user?.role || '').trim().toLowerCase();
  return role === 'user' || role === 'consultant';
}

export function canAssignLeads(user) {
  return !isSalesConsultant(user);
}

/** A lead payload with the assignment fields removed, for consultant saves. */
export function withoutLeadAssignment(payload) {
  if (!payload) return payload;
  const { assigned_to_email, assigned_to_name, ...rest } = payload;
  return rest;
}