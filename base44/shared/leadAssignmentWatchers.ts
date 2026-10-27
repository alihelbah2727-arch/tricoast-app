/**
 * Returns extra CC recipients who should receive a copy of a lead-assignment
 * notification for the given assigned rep. Lets a second person stay informed
 * when a particular rep receives a lead, without changing the rep's own
 * notification.
 *
 * Keys are lowercased rep emails. Returns an array of lowercased email
 * addresses to add as CCs, always excluding the rep themselves.
 */
const LEAD_ASSIGNMENT_WATCHERS: Record<string, string[]> = {
  'rick.wilson@tricoastrenos.com': ['tamara@tricoastrenos.com'],
};

export function getLeadAssignmentWatchers(repEmail: string | undefined | null): string[] {
  if (!repEmail) return [];
  const key = repEmail.trim().toLowerCase();
  if (!key) return [];
  return (LEAD_ASSIGNMENT_WATCHERS[key] || []).filter((e) => e.toLowerCase() !== key);
}