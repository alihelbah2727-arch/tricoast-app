// Broad lead-origin groups for the Sales page's source filter.
// Leads store their origin as free text (Meta, FB, Home Depot, Manual Entry,
// Private Lead, Online, blank, ...), so each group is matched by pattern
// against that value plus the Meta booking id — never by exact equality.

export const LEAD_SOURCE_GROUPS = [
  { key: 'meta', label: 'Meta' },
  { key: 'home_depot', label: 'Home Depot' },
  { key: 'online', label: 'Online / Web' },
  { key: 'walkin_phone', label: 'Walk-in / Phone' },
  { key: 'referral', label: 'Referral / Repeat' },
  { key: 'manual', label: 'Manual / Imported' },
];

/** Group key a lead belongs to; anything unrecognized (or blank) is manual/imported. */
export function leadSourceGroupKey(lead) {
  if (!lead) return 'manual';
  const source = String(lead.source || '').trim();
  const booking = String(lead.booking_id || '');

  if (/^META:/i.test(booking) || /meta|facebook|instagram|^fb$/i.test(source)) return 'meta';
  if (/home\s*depot|homedepot|^hd\b/i.test(source)) return 'home_depot';
  if (/online|web|website|internet|form|quote request/i.test(source)) return 'online';
  if (/walk|showroom|phone|call|store visit/i.test(source)) return 'walkin_phone';
  if (/referr|repeat|word of mouth/i.test(source)) return 'referral';
  return 'manual';
}

/** True when the lead falls in the selected group ('all' or empty matches every lead). */
export function matchesLeadSourceGroup(lead, groupKey) {
  if (!groupKey || groupKey === 'all') return true;
  return leadSourceGroupKey(lead) === groupKey;
}