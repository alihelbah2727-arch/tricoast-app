/**
 * Commission calculation — single source of truth for the backend.
 *
 * Tub to Shower is the one renovation type with a commission floor, but that
 * floor now applies ONLY to the eligible Tub-to-Shower service/material line
 * items on the quote. Unrelated line items (and everything else in the pre-tax
 * subtotal — condo charge, contingency, permit) stay on the ordinary
 * percentage. The two amounts are combined for the quote-level commission.
 *
 * Eligibility is item-driven, so it works for merged quotes (where every line
 * item carries the renovation type of the quote it came from via
 * `source_renovation_type`) AND for plain single-type quotes (where line items
 * have no source marker, so they are eligible when the quote itself is a
 * Tub to Shower Conversion):
 *   - item.source_renovation_type set → eligible when it equals T2S
 *   - item.source_renovation_type unset → eligible when quote.renovation_type is T2S
 *
 * Pure functions only (no SDK imports) so the same module is shared by every
 * backend function that writes commission, and by the unit tests.
 */

export const TUB_TO_SHOWER_RENO_TYPE = 'Tub to Shower Conversion';
export const TUB_TO_SHOWER_MIN_TOTAL = 9000;
export const TUB_TO_SHOWER_FLAT_AMOUNT = 250;

export function isTubToShowerEligible(item: any, quote: any): boolean {
  if (!item) return false;
  const src = item.source_renovation_type;
  if (src) return src === TUB_TO_SHOWER_RENO_TYPE;
  return (quote?.renovation_type || '') === TUB_TO_SHOWER_RENO_TYPE;
}

// Marked-up material contribution, mirroring calculateQuoteTotals so the
// eligible material values sum to the same figure the subtotal carries.
function materialContribution(m: any, renovationType: string): number {
  const qty = m.quantity || 1;
  const up = m.unit_price || 0;
  if (up < 0) return up * qty; // credit at raw cost, no markup
  const unitVal = up > 0 ? up : (m.material_allowance || 0);
  if (unitVal < 0) return unitVal * qty; // credit allowance at raw cost
  const markup = renovationType === 'Tile Install' ? 1 : 1.55;
  return unitVal * qty * markup;
}

// Sum of the pre-tax values of the Tub-to-Shower-eligible, non-optional service
// and material line items.
export function tubToShowerEligibleBase(
  quote: any,
  serviceItems: any[] = [],
  materialItems: any[] = [],
): number {
  const renoType = quote?.renovation_type;
  let t2s = 0;
  for (const s of serviceItems) {
    if (!s || s.is_optional) continue;
    if (!isTubToShowerEligible(s, quote)) continue;
    t2s += (s.total_price || 0);
  }
  for (const m of materialItems) {
    if (!m || m.is_optional) continue;
    if (!isTubToShowerEligible(m, quote)) continue;
    t2s += materialContribution(m, renoType);
  }
  return Math.max(0, t2s);
}

function slabLabel(base: number, slabs: any[], salesRepRate: number | null): string {
  if (salesRepRate != null && salesRepRate > 0) return `${salesRepRate}%`;
  if (slabs.length > 0) {
    const sorted = [...slabs].sort((a, b) => b.min_total - a.min_total);
    for (const s of sorted) {
      if (base >= s.min_total && base <= s.max_total) return `${s.rate}%`;
    }
  }
  if (base >= 2000001) return '11%';
  if (base >= 1500001) return '10.5%';
  if (base >= 1100001) return '10%';
  return '9%';
}

function percentageAmount(base: number, slabs: any[], salesRepRate: number | null): number {
  if (salesRepRate != null && salesRepRate > 0) return base * (salesRepRate / 100);
  if (slabs.length > 0) {
    const sorted = [...slabs].sort((a, b) => b.min_total - a.min_total);
    for (const s of sorted) {
      if (base >= s.min_total && base <= s.max_total) return base * (s.rate / 100);
    }
  }
  if (base >= 2000001) return base * 0.11;
  if (base >= 1500001) return base * 0.105;
  if (base >= 1100001) return base * 0.10;
  return base * 0.09;
}

export interface CommissionResult {
  slab: string;
  amount: number;
  percent: number | null;
}

/**
 * Compute the quote-level commission, splitting the Tub-to-Shower-eligible
 * base from the rest. The eligible base under $9,000 pays the flat $250; at or
 * above $9,000 it pays the usual percentage. The rest always pays the usual
 * percentage. Returns { slab, amount, percent } where percent is the effective
 * rate applied to the non-flat portion (null when the whole job is the flat
 * floor). commission_amount is rounded to the cent.
 */
export function computeQuoteCommission(
  quote: any,
  serviceItems: any[] = [],
  materialItems: any[] = [],
  slabs: any[] = [],
  salesRepRate: number | null = null,
): CommissionResult {
  const subtotal = quote?.subtotal != null ? quote.subtotal : (quote?.total || 0);
  const base = Math.max(0, subtotal);
  const t2sBase = tubToShowerEligibleBase(quote, serviceItems, materialItems);
  const otherBase = Math.max(0, base - t2sBase);

  let t2sAmount = 0;
  let t2sSlab = '';
  if (t2sBase > 0) {
    if (t2sBase < TUB_TO_SHOWER_MIN_TOTAL) {
      t2sAmount = TUB_TO_SHOWER_FLAT_AMOUNT;
      t2sSlab = `Flat $${TUB_TO_SHOWER_FLAT_AMOUNT}`;
    } else {
      t2sAmount = percentageAmount(t2sBase, slabs, salesRepRate);
      t2sSlab = slabLabel(t2sBase, slabs, salesRepRate);
    }
  }
  let otherAmount = 0;
  let otherSlab = '';
  if (otherBase > 0) {
    otherAmount = percentageAmount(otherBase, slabs, salesRepRate);
    otherSlab = slabLabel(otherBase, slabs, salesRepRate);
  }

  const amount = Math.round((t2sAmount + otherAmount) * 100) / 100;

  let slab: string;
  if (t2sBase === 0) slab = otherSlab;
  else if (otherBase === 0) slab = t2sSlab;
  else slab = `${t2sSlab} + ${otherSlab}`;

  // Effective percent on the non-flat portion. When the whole job is the flat
  // floor there is no meaningful percent. Otherwise it is the rate that produced
  // the non-flat amounts (the rep's custom rate, or the matched slab rate).
  let percent: number | null = null;
  if (t2sBase === 0 && otherBase > 0) {
    percent = salesRepRate != null && salesRepRate > 0 ? salesRepRate : matchedSlabRate(otherBase, slabs);
  } else if (otherBase > 0 && (t2sBase === 0 || t2sBase >= TUB_TO_SHOWER_MIN_TOTAL)) {
    percent = salesRepRate != null && salesRepRate > 0 ? salesRepRate : matchedSlabRate(base, slabs);
  }
  return { slab, amount, percent };
}

function matchedSlabRate(base: number, slabs: any[]): number | null {
  if (slabs.length === 0) {
    if (base >= 2000001) return 11;
    if (base >= 1500001) return 10.5;
    if (base >= 1100001) return 10;
    return 9;
  }
  const sorted = [...slabs].sort((a, b) => b.min_total - a.min_total);
  for (const s of sorted) {
    if (base >= s.min_total && base <= s.max_total) return s.rate;
  }
  return null;
}