/**
 * Which subcontractor company a signed-in account belongs to, and whether that
 * company may act on a job's trade.
 *
 * Subcontractor accounts sign in with any email on the company record (primary
 * contact, a contact, or one of the installers), so both the installer scope link
 * creation and the installer price override resolve the company the same way.
 */
export async function resolveSubcontractorForUser(svc, email) {
  const normalized = (email || '').toLowerCase();
  const subs = await svc.entities.Subcontractor.filter({ is_active: true }, null, 500).catch(() => []);
  return (subs || []).find((s) => {
    if ((s.email || '').toLowerCase() === normalized) return true;
    if ((s.installer_email || '').toLowerCase() === normalized) return true;
    if ((s.contacts || []).some((c) => (c.email || '').toLowerCase() === normalized)) return true;
    return (s.installers || []).some((i) => (i.email || '').toLowerCase() === normalized);
  }) || null;
}

/** Whether the job's trade is assigned to the given subcontractor company. */
export function isTradeAssignedTo(quote, trade, subcontractorName) {
  const assigned = ((quote?.trade_contractors || {})[trade] || '').trim().toLowerCase();
  return !!assigned && assigned === (subcontractorName || '').trim().toLowerCase();
}