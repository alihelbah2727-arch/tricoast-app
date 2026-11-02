import { differenceInDays } from 'date-fns';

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
  const totalInstallers =
    installers.length || subcontractors.reduce((sum, s) => sum + (s.installers?.length || 0), 0);

  const statuses = [];
  subcontractors.forEach((s) => {
    statuses.push(getComplianceStatus(s.liability_insurance_expiry));
    statuses.push(getComplianceStatus(s.wsib_expiry));
    (s.home_depot_badges || []).forEach((b) => statuses.push(getComplianceStatus(b.expiry_date)));
  });
  credentials.forEach((c) => statuses.push(getComplianceStatus(c.expiry_date)));
  installers.forEach((inst) => {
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