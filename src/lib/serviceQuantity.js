// Service quantities on customer-facing contracts.
//
// A contract prints a service line's saved quantity ("2 ×") in front of its
// wording, so the customer sees how many of the item they are being charged for.
// Floor and Wall / Flooring and Wall services are measured by area rather than by
// count, so those lines keep printing their wording alone.
//
// Server twin: base44/shared/serviceQuantity.ts — keep the two in sync.

const FLOOR_AND_WALL = /floor(?:ing)?\s*(?:and|&|\/)\s*wall/i;

/** Whether this service line's quantity is shown on the contract. */
export function showsServiceQuantity(row) {
  if (!row) return false;
  return !FLOOR_AND_WALL.test(`${row.service_type || ''} ${row.category || ''}`);
}

/**
 * "2 × " for a service line, or "" when its quantity is not shown. A single unit
 * prints no prefix, so an ordinary one-off line reads exactly as before.
 */
export function serviceQtyPrefix(row) {
  const qty = Number(row?.quantity);
  if (!Number.isFinite(qty) || qty <= 1) return '';
  if (!showsServiceQuantity(row)) return '';
  return `${qty} × `;
}