/**
 * District-based recipient scoping for scheduling users.
 *
 * Scheduling coordinators (e.g. Olivia, Lori) own specific districts via
 * `assigned_districts` on their user profile. A job's district lives on the
 * Quote (`quote.district`). Scheduling users should only be notified about
 * jobs in their own districts. Other roles (admin, po_orderer, ...) are not
 * affected by this helper.
 */

const norm = (v: any) => String(v ?? "").trim().toLowerCase();

export function userDistricts(u: any): string[] {
  const list = u?.assigned_districts ?? u?.data?.assigned_districts;
  return Array.isArray(list) ? list.map(norm).filter(Boolean) : [];
}

/** True when `u` is a scheduling user responsible for `district`. */
export function schedulingUserCoversDistrict(u: any, district: any): boolean {
  const d = norm(district);
  if (!d) return false;
  return userDistricts(u).includes(d);
}

/**
 * Narrow a recipient list for a single quote: scheduling users are kept only
 * when the quote's district is one of their assigned districts; every other
 * role passes through unchanged.
 */
export function filterRecipientsByQuoteDistrict(users: any[], quote: any): any[] {
  return (users || []).filter((u) =>
    u?.role !== "scheduling" || schedulingUserCoversDistrict(u, quote?.district),
  );
}