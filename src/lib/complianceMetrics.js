import { differenceInDays } from 'date-fns';
import { inactiveOwnerKeys, isCredentialOwnedByInactive } from '@/lib/inactiveOwners';

// Single source of truth for the contractor-compliance percentage, so the
// Dashboard KPI and the Subcontractors page can never disagree.
//
// Rate = share of dated compliance documents (across subcontractor built-in
// fields, VendorCredentials and Installer records) that are valid or expiring
// soon. Documents with no expiry date carry no date to judge and are excluded.
export function getComplianceStatus(expiryStr) {
  if (!expiryStr) return 'none';
  const d = new Date(expiryStr);
  if (isNaN(d.getTime())) return 'none';
  const days = differenceInDays(d, new Date());
  if (days < 0) return 'expired';
  if (days <= 30) return 'expiring';
  return 'valid';
}

export function computeComplianceMetrics({ subcontractors = [], credentials = [], installers = [] } = {}) {
  // Deactivated companies and installers keep their documents on their own record
  // as history, but no longer count toward active compliance.
  const activeSubcontractors = subcontractors.filter((s) => s && s.is_active !== false && !s.archived);
  const activeInstallers = installers.filter((i) => i && i.is_active !== false);
  const inactiveOwners = inactiveOwnerKeys({ subcontractors, installers });
  const activeCredentials = credentials.filter((c) => !isCredentialOwnedByInactive(c, inactiveOwners));

  const totalInstallers =
    activeInstallers.length || activeSubcontractors.reduce((sum, s) => sum + (s.installers?.length || 0), 0);

  const statuses = [];
  activeSubcontractors.forEach((s) => {
    statuses.push(getComplianceStatus(s.liability_insurance_expiry));
    statuses.push(getComplianceStatus(s.wsib_expiry));
    (s.home_depot_badges || []).forEach((b) => statuses.push(getComplianceStatus(b.expiry_date)));
  });
  activeCredentials.forEach((c) => statuses.push(getComplianceStatus(c.expiry_date)));
  activeInstallers.forEach((inst) => {
    statuses.push(getComplianceStatus(inst.liability_insurance_expiry));
    statuses.push(getComplianceStatus(inst.wsib_expiry));
    statuses.push(getComplianceStatus(inst.license_expiry));
    statuses.push(getComplianceStatus(inst.home_depot_badge_expiry));
    (inst.home_depot_badges || []).forEach((b) => statuses.push(getComplianceStatus(b.expiry_date)));
  });

  const expired = statuses.filter((s) => s === 'expired').length;
  const expiring = statuses.filter((s) => s === 'expiring').length;
  const valid = statuses.filter((s) => s === 'valid').length;
  const withExpiry = expired + expiring + valid;
  const complianceRate = withExpiry > 0 ? Math.round(((valid + expiring) / withExpiry) * 100) : 0;

  return { expired, expiring, valid, withExpiry, complianceRate, totalInstallers };
}