import { base44 } from '@/api/base44Client';
import { SOLD_STATUSES } from '@/lib/kpiDefinitions';
import { inactiveOwnerKeys, isCredentialOwnedByInactive } from '@/lib/inactiveOwners';
export const ACTIVE_SOLD_QUERY = {
  status: { $in: SOLD_STATUSES }, is_active: { $ne: false }, is_deleted: { $ne: true },
};
export function emptyFieldQuery(field) {
  return { $or: [{ [field]: { $in: [null, '', false] } }, { [field]: { $exists: false } }] };
}
export const UNSIGNED_SOLD_QUERY = {
  ...ACTIVE_SOLD_QUERY,
  $and: ['customer_signature', 'rep_signature', 'signed_contract_url'].map(emptyFieldQuery),
};
export const countUnsignedSold = () => base44.entities.Quote.count(UNSIGNED_SOLD_QUERY);
// Compliance issues only count while the company behind them is active: an expired
// licence on a subcontractor that has been deactivated is not an active hold.
export async function countNonCompliant() {
  const [credentials, subcontractors, vendors, installers] = await Promise.all([
    base44.entities.VendorCredential.list(null, 2000).catch(() => []),
    base44.entities.Subcontractor.list(null, 500).catch(() => []),
    base44.entities.Vendor.list(null, 500).catch(() => []),
    base44.entities.Installer.list(null, 2000).catch(() => []),
  ]);
  const inactiveOwners = inactiveOwnerKeys({ subcontractors, vendors, installers });
  const expired = credentials.filter(
    (c) => c.status === 'Expired' && !isCredentialOwnedByInactive(c, inactiveOwners),
  ).length;
  const restricted = installers.filter((i) => i.is_restricted === true && i.is_active !== false).length;
  return restricted + expired;
}
export function overdueSoldQuery(now = new Date()) {
  return { ...ACTIVE_SOLD_QUERY, quote_date: { $lte: new Date(now.getTime() - 31 * 86400000).toISOString() } };
}