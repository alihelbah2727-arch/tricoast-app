/**
 * Canadian province normalisation shared by lead intake and quote creation.
 *
 * Every screen that shows a lead or quote region picks from the app's fixed
 * region list ("Ontario", "British Columbia", …), so a raw province code such as
 * "ON" — or "ON " with a trailing space, or an empty string — does not match any
 * option and the region picker renders blank even though the lead has a region.
 * Meta lead forms send exactly that kind of value, so intake and quote creation
 * normalise here before anything is stored.
 */

const PROVINCE_MAP: Record<string, string> = {
  ON: 'Ontario',
  ONT: 'Ontario',
  ONTARIO: 'Ontario',
  BC: 'British Columbia',
  'BRITISH COLUMBIA': 'British Columbia',
  AB: 'Alberta',
  ALBERTA: 'Alberta',
  MB: 'Manitoba',
  MANITOBA: 'Manitoba',
  SK: 'Saskatchewan',
  SASKATCHEWAN: 'Saskatchewan',
  NS: 'Nova Scotia',
  'NOVA SCOTIA': 'Nova Scotia',
  NB: 'New Brunswick',
  'NEW BRUNSWICK': 'New Brunswick',
  NL: 'Newfoundland and Labrador',
  NEWFOUNDLAND: 'Newfoundland and Labrador',
  'NEWFOUNDLAND AND LABRADOR': 'Newfoundland and Labrador',
  PE: 'Prince Edward Island',
  PEI: 'Prince Edward Island',
  'PRINCE EDWARD ISLAND': 'Prince Edward Island',
  QC: 'Quebec',
  QUEBEC: 'Quebec',
  QUÉBEC: 'Quebec',
  YT: 'Yukon',
  YUKON: 'Yukon',
  NT: 'Northwest Territories',
  'NORTHWEST TERRITORIES': 'Northwest Territories',
  NU: 'Nunavut',
  NUNAVUT: 'Nunavut',
};

/** The Canadian province a postal code's first letter belongs to, or "". */
const POSTAL_PROVINCE: Record<string, string> = {
  A: 'Newfoundland and Labrador',
  B: 'Nova Scotia',
  C: 'Prince Edward Island',
  E: 'New Brunswick',
  G: 'Quebec',
  H: 'Quebec',
  J: 'Quebec',
  K: 'Ontario',
  L: 'Ontario',
  M: 'Ontario',
  N: 'Ontario',
  P: 'Ontario',
  R: 'Manitoba',
  S: 'Saskatchewan',
  T: 'Alberta',
  V: 'British Columbia',
  X: 'Northwest Territories',
  Y: 'Yukon',
};

/** Full province name for a code or name ("ON", "on ", "Ontario"), else the trimmed input. */
export function normalizeProvince(raw?: string | null): string {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  return PROVINCE_MAP[value.toUpperCase()] || value;
}

/** Province derived from a Canadian postal code (M5H → Ontario), or "". */
export function regionFromPostalCode(postal?: string | null): string {
  const m = String(postal ?? '').toUpperCase().replace(/\s+/g, '').match(/^([A-Z])\d[A-Z]/);
  return m ? (POSTAL_PROVINCE[m[1]] || '') : '';
}

/**
 * The region to store for a lead or quote: the province normalised when the
 * form sent one, otherwise derived from the postal code (Meta forms usually
 * send a postal code even when they send no province at all).
 */
export function resolveLeadRegion(region?: string | null, postalCode?: string | null): string {
  return normalizeProvince(region) || regionFromPostalCode(postalCode);
}