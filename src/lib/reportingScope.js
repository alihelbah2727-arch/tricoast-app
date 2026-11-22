/**
 * Who may open Reporting, and which regions they may see.
 *
 * Admins and finance users see every region. A sales manager is limited to the
 * regions saved on their user record (`managed_regions`) — the app's existing
 * managed-region setting. A sales manager with no managed regions assigned sees
 * no reporting data rather than the whole company.
 */

export const REPORTING_REGION_OPTIONS = ['Ontario', 'British Columbia', 'Calgary', 'Edmonton'];

export function resolveReportingAccess(user) {
  const role = user?.role;
  const isAdmin = role === 'admin';
  const isFinance = role === 'finance';
  const isSalesManager = role === 'sales_manager';
  const managedRegions = Array.isArray(user?.managed_regions)
    ? user.managed_regions.filter(Boolean)
    : [];
  const restricted = isSalesManager;

  return {
    isAdmin,
    isFinance,
    isSalesManager,
    restricted,
    managedRegions,
    noManagedRegions: isSalesManager && managedRegions.length === 0,
    hasAccess: isAdmin || isFinance || (isSalesManager && managedRegions.length > 0),
    regionOptions: restricted ? managedRegions : REPORTING_REGION_OPTIONS,
  };
}

/** Region clause for entity queries. null means no region restriction. */
export function regionQuery(access, selectedRegion) {
  if (access?.restricted) {
    const regions = access.managedRegions || [];
    if (selectedRegion && selectedRegion !== 'all' && regions.includes(selectedRegion)) return selectedRegion;
    return { $in: regions.length > 0 ? regions : [''] };
  }
  return selectedRegion && selectedRegion !== 'all' ? selectedRegion : null;
}

/** Region list for the shared sold-job scope filter. [] means all regions. */
export function regionScopeList(access, selectedRegion) {
  if (access?.restricted) {
    const regions = access.managedRegions || [];
    if (selectedRegion && selectedRegion !== 'all' && regions.includes(selectedRegion)) return [selectedRegion];
    return regions;
  }
  return selectedRegion && selectedRegion !== 'all' ? [selectedRegion] : [];
}