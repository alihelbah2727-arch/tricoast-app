// Service quantities on customer-facing contracts — server twin of
// src/lib/serviceQuantity.js, so the contract attached to the "sold" and
// "signed" emails prints the same quantities as the in-app Contract PDF.
//
// Floor and Wall / Flooring and Wall services are measured by area rather than by
// count, so those lines keep printing their wording alone.

const FLOOR_AND_WALL = /floor(?:ing)?\s*(?:and|&|\/)\s*wall/i;

/** Whether this service line's quantity is shown on the contract. */
export function showsServiceQuantity(row: any): boolean {
  if (!row) return false;
  return !FLOOR_AND_WALL.test(`${row.service_type || ''} ${row.category || ''}`);
}

/**
 * "2 × " for a service line, or "" when its quantity is not shown. A single unit
 * prints no prefix, so an ordinary one-off line reads exactly as before.
 */
export function serviceQtyPrefix(row: any): string {
  const qty = Number(row?.quantity);
  if (!Number.isFinite(qty) || qty <= 1) return '';
  if (!showsServiceQuantity(row)) return '';
  return `${qty} × `;
}