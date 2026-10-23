import { base44 } from '@/api/base44Client';
import { SOLD_STATUSES } from '@/lib/kpiDefinitions';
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
export async function countNonCompliant() {
  const [restricted, expired] = await Promise.all([
    base44.entities.Installer.count({ is_restricted: true }),
    base44.entities.VendorCredential.count({ status: 'Expired' }),
  ]);
  return restricted + expired;
}
export function overdueSoldQuery(now = new Date()) {
  return { ...ACTIVE_SOLD_QUERY, quote_date: { $lte: new Date(now.getTime() - 31 * 86400000).toISOString() } };
}
