/**
 * Shared net-material-cost calculation used by the High Material Cost alert
 * (notifyHighMaterialCost) and the Finance Hub "Material Cost Flags" list
 * (getHighMaterialCostQuotes) so both surface the same threshold and math.
 *
 * Net material cost = raw material cost (unit_price or material_allowance × qty,
 * credits counted negative) BEFORE the 55% retail markup baked into
 * Quote.material_total. Flagging on net cost catches jobs that look fine at
 * retail but are actually too material-heavy at true cost.
 */
export const MATERIAL_COST_THRESHOLD = 0.30; // 30%

export function computeNetMaterialCost(lineItems: Array<{
  quantity?: number;
  unit_price?: number;
  material_allowance?: number;
}>) {
  let rawMaterialTotal = 0;
  let creditMaterialTotal = 0;
  for (const m of lineItems || []) {
    const qty = m.quantity || 1;
    if ((m.unit_price || 0) < 0) {
      creditMaterialTotal += (m.unit_price || 0) * qty;
    } else {
      const unitVal = (m.unit_price || 0) > 0 ? (m.unit_price || 0) : (m.material_allowance || 0);
      rawMaterialTotal += unitVal * qty;
    }
  }
  const netMaterialCost = rawMaterialTotal + creditMaterialTotal;
  return { rawMaterialTotal, creditMaterialTotal, netMaterialCost };
}

/** Subtotal before the materials markup — the denominator the 30% is measured against. */
export function subtotalBeforeMarkup(quote: { subtotal?: number; materials_markup?: number }) {
  return (quote.subtotal || 0) - (quote.materials_markup || 0);
}