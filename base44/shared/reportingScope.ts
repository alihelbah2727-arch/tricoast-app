/**
 * Server-side reporting scope.
 *
 * Reporting is open to admins and finance users unrestricted. A sales manager is
 * limited to the regions saved on their user record (`managed_regions`), and a
 * sales manager with no managed regions is given no reporting data at all.
 *
 * Callers must apply this in the data query itself (never only in the UI), so
 * every KPI, drill-down and export built from the payload is scoped alike.
 */
export function resolveReportingScope(user: any) {
  const role = user?.role;
  const managed = Array.isArray(user?.managed_regions) ? user.managed_regions.filter(Boolean) : [];
  if (role === 'sales_manager') {
    return { restricted: true, blocked: managed.length === 0, regions: managed as string[] };
  }
  return { restricted: false, blocked: false, regions: [] as string[] };
}

/** Region filter for a query, narrowed to the regions the viewer may see. */
export function scopedRegionFilter(scope: { restricted: boolean; regions: string[] }, requested: string | null) {
  if (scope.restricted) {
    if (requested && scope.regions.includes(requested)) return requested;
    return { $in: scope.regions };
  }
  return requested;
}