export const STATUS_CONFIG = {
  'Draft': { bg: 'bg-slate-100', text: 'text-slate-700', dot: 'bg-slate-400' },
  'Pending': { bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-400' },
  'Sent': { bg: 'bg-blue-50', text: 'text-blue-700', dot: 'bg-blue-400' },
  'Sold': { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-400' },
  'Sold Paid in Full': { bg: 'bg-purple-50', text: 'text-purple-700', dot: 'bg-purple-400' },
  'Merged': { bg: 'bg-slate-100', text: 'text-slate-600', dot: 'bg-slate-400' },
};

export const APPROVAL_CONFIG = {
  'N/A': { bg: 'bg-slate-100', text: 'text-slate-600' },
  'Pending': { bg: 'bg-amber-50', text: 'text-amber-700' },
  'Approved': { bg: 'bg-emerald-50', text: 'text-emerald-700' },
  'Rejected': { bg: 'bg-red-50', text: 'text-red-700' },
};

export const CATEGORY_ORDER = { 'Plumbing': 1, 'Electrical': 2, 'HVAC': 3, 'Custom': 4 };

// "Home Renos" is a general renovation type that ties to the Full Kitchen Renovation
// line items & pricing — it resolves to kitchen for every renovation-type-specific
// calculation (scheduling template matching, material markup rules, rough materials).
export const KITCHEN_RENO_ALIASES = ['Home Renos'];
export function effectiveRenoType(renovationType) {
  if (!renovationType) return renovationType;
  if (KITCHEN_RENO_ALIASES.includes(renovationType)) return 'Full Kitchen Renovation';
  return renovationType;
}

export const REGION_TAX_RATES = {
  'Calgary': 5,
  'Edmonton': 5,
  'Alberta': 5,
  'British Columbia': 5,
  'Manitoba': 12,
  'New Brunswick': 15,
  'Newfoundland and Labrador': 15,
  'Northwest Territories': 5,
  'Nova Scotia': 15,
  'Nunavut': 5,
  'Ontario': 13,
  'Prince Edward Island': 15,
  'Quebec': 14.975,
  'Saskatchewan': 11,
  'Yukon': 5,
};

export const CONSTRUCTION_ORDER = [
  // Demolition
  'Demolition (3PC)',
  'Demolition',
  // Framing/Structural
  'Framing / drywall',
  'Structural / Door Install',
  // Tub/Shower
  'Tub / Shower Area',
  // Flooring & Walls
  'Flooring and Wall Install',
  'Floor and Wall Install',
  // Plumbing
  'Plumbing',
  'Plummbing - Existing',
  // Electrical
  'Electrical',
  // HVAC
  'HVAC',
  // Drywall
  'Drywall / Tape',
  // Painting
  'Painting',
  // Kitchen specific
  'Disposal ',
  'Powder Room',
  'Flooring / Trim / Doors',
  'Kitchen Installation ',
  'Backsplash',
  'Stairs',
  'Appliances',
  'Laundry room',
  'Flooring',
  // Add-ons
  'Add ons / custom finishes',
  'Add ons / Custom Finishes',
  'Shower Glass Options',
  // Custom / Tub-to-shower
  'Custom',
  'Tub-To-Shower',
];

export function calculateQuoteTotals(serviceItems, materialItems, managementFeeEnabled, markupPct, taxRate, condoChargeEnabled, scopeLineItems = [], contingencyEnabled = false, contingencyAmount = 0, permitEnabled = false, permitAmount = 0, renovationType = '') {
  try {
    // Exclude optional items from all financial calculations
    const billableServices = serviceItems.filter(s => !s.is_optional);

    // 1. Service Total
    const serviceTotal = billableServices.reduce((sum, s) => sum + (s.total_price || 0), 0);

    // 2. Material Total: use unit_price if > 0, otherwise use material_allowance, then multiply by 1.55 (55% markup).
    //    Tile Install renovation type excludes the 55% markup — materials are billed at raw cost.
    //    Credited-back materials (negative unit_price) are excluded from the
    //    55% markup and applied at their raw cost, so the client's refund
    //    reflects the actual material cost (not the marked-up price) and can
    //    drive the balance negative when credits exceed new charges.
    // Exclude optional materials from all financial calculations (mirrors billableServices).
    // An AFS add-on quote carries a working copy of the parent job's whole
    // material package (the rep edits those rows to build the change), and every
    // material change on it is already priced as an "AFS Adjustment" service
    // line. Summing the copies here would re-charge the original package on a
    // change order, which is exactly how an AFS contract's amount gets inflated
    // after an approval recalculates the quote — so they contribute nothing.
    const isAfsAddonQuote = renovationType === 'AFS Add-on';
    const billableMaterials = isAfsAddonQuote ? [] : materialItems.filter(m => !m.is_optional);

    const markupMultiplier = renovationType === 'Tile Install' ? 1 : 1.55;
    let rawMaterialTotal = 0;
    let creditMaterialTotal = 0;
    for (const m of billableMaterials) {
      const qty = m.quantity || 1;
      const up = m.unit_price || 0;
      if (up < 0) {
        // Credit expressed as a negative unit_price — refund at raw cost, no markup.
        creditMaterialTotal += up * qty;
      } else {
        const unitVal = up > 0 ? up : (m.material_allowance || 0);
        if (unitVal < 0) {
          // Credit expressed as a negative material_allowance/retail (unit_price 0)
          // — also refund at raw cost, no 55% retail markup.
          creditMaterialTotal += unitVal * qty;
        } else {
          rawMaterialTotal += unitVal * qty;
        }
      }
    }
    const materialTotal = rawMaterialTotal * markupMultiplier + creditMaterialTotal;

    // 3. AFS Difference (Price After Signing = price_per_unit_sold)
    const afsDifference = billableMaterials.reduce((sum, m) => {
      const pas = m.price_per_unit_sold || 0;
      if (pas > 0) {
        const pasTotal = pas * (m.quantity || 1);
        const originalVal = (m.retail || 0) > 0 ? m.retail : (m.total_allowance || 0);
        return sum + Math.abs(pasTotal - originalVal);
      }
      return sum;
    }, 0);

    // 4. Management Fee (25% per line item where include_management_fee is true)
    // Uses scope_labour_prices from ScopeLineItems only
    const TRADE_SCOPES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
    const managementFee = scopeLineItems.reduce((sum, s) => {
      if (!s.include_management_fee) return sum;
      const scopePrices = s.scope_labour_prices || {};
      const tradeSum = TRADE_SCOPES.reduce((t, scope) => t + (scopePrices[scope] || 0), 0);
      return sum + tradeSum * 0.25;
    }, 0);

    // 5. Base subtotal — AFS add-on contracts are tracked separately, so they never inflate the parent quote's total
    const base = serviceTotal + materialTotal;

    // 6. Condo charge (10% on scope labour costs + service total, excluding item 10.10.1001)
    const condoLabourBase = scopeLineItems.reduce((sum, s) => {
      const scopePrices = s.scope_labour_prices || {};
      const tradeSum = TRADE_SCOPES.reduce((t, scope) => t + (scopePrices[scope] || 0), 0);
      return sum + tradeSum;
    }, 0);
    const condoServiceTotal = serviceItems
      .filter(s => !['10.10.1001', '10.10.1002'].includes(String(s.service_number)))
      .reduce((sum, s) => sum + (s.total_price || 0), 0);
    const condoCharge = condoChargeEnabled ? (condoLabourBase + condoServiceTotal) * 0.10 : 0;

    const contingency = contingencyEnabled ? (contingencyAmount || 0) : 0;
    const permit = permitEnabled ? (permitAmount || 0) : 0;
    const preTax = base + condoCharge + contingency + permit;

    // 7. Tax based on region
    const rate = (taxRate || 0) / 100;
    const taxAmount = preTax * rate;
    const total = preTax + taxAmount;

    const monthlyLoan = total > 0 ? total * 0.00899 : 0;

    return {
      serviceTotal,
      materialTotal,
      rawMaterialTotal,
      afsDifference,
      managementFee,
      condoCharge,
      contingency,
      permit,
      materialsMarkup: 0,
      rawMaterialTotal: rawMaterialTotal + creditMaterialTotal,
      netCostVariance: materialTotal - (rawMaterialTotal + creditMaterialTotal),
      subtotal: preTax,
      taxAmount,
      total,
      monthlyLoan,
    };
  } catch {
    return {
      serviceTotal: 0, materialTotal: 0, rawMaterialTotal: 0, afsDifference: 0,
      managementFee: 0, condoCharge: 0, materialsMarkup: 0, netCostVariance: 0, subtotal: 0, taxAmount: 0, total: 0, monthlyLoan: 0,
    };
  }
}

// Admin manual total override: when `quote.manual_total_override` is set (a
// finite number >= 0), the resolved total is that value and the implied tax is
// override - subtotal so the contract's subtotal + tax = total line stays
// consistent. Subtotal and all line-item pricing stay calculated. Returns the
// override applied to a totals object; pass-through when no override is set.
export function applyManualTotalOverride(quote, calcTotals) {
  if (!quote || !calcTotals) return calcTotals;
  if (!hasManualTotalOverride(quote)) return calcTotals;
  const total = Number(quote.manual_total_override);
  const subtotal = calcTotals.subtotal || 0;
  const taxAmount = Math.max(0, total - subtotal);
  const monthlyLoan = total > 0 ? total * 0.00899 : 0;
  return { ...calcTotals, total, taxAmount, monthlyLoan };
}

// True when a manual total override is active on the quote.
export function hasManualTotalOverride(quote) {
  if (!quote) return false;
  const ov = quote.manual_total_override;
  return ov != null && ov !== '' && !isNaN(Number(ov)) && Number(ov) >= 0;
}

// Resolves a single total value: override if set, else the provided calculated total.
export function resolveQuoteTotal(quote, calculatedTotal) {
  if (!hasManualTotalOverride(quote)) return calculatedTotal || 0;
  return Number(quote.manual_total_override);
}

// Resolves a single tax value: implied (override - subtotal) if override set, else calculated tax.
export function resolveQuoteTax(quote, calculatedTax, subtotal) {
  if (!hasManualTotalOverride(quote)) return calculatedTax || 0;
  return Math.max(0, Number(quote.manual_total_override) - (subtotal || 0));
}

/**
 * Subtotal of the Labour scope — the exact figure the General Labour scope card
 * shows as its "Subtotal" line, so the condo surcharge computed from it matches
 * on screen, in the cost breakdown and on the printed/sent scope documents.
 *
 * @param {Array} services       ServiceLineItem records for the quote
 * @param {Array} scopeLineItems ScopeLineItem records for the quote
 * @returns {number}
 */
export function computeLabourScopeSubtotal(services = [], scopeLineItems = []) {
  const TRADE_SCOPES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
  const normalizedScope = (scopeLineItems || []).map(s => ({
    ...s,
    assigned_scopes: s.assigned_scopes?.length > 0 ? s.assigned_scopes : [s.trade],
    service_type: s.service_type || s.trade,
    category: s.category || s.trade,
  }));
  return [...(services || []), ...normalizedScope]
    .filter(s => {
      if (s.is_hidden_from_subcontractor) return false;
      if (s.is_optional) return false;
      const name = s.line_item_name || s.description;
      if (!name || !String(name).trim()) return false;
      if (s.assigned_scopes?.length > 0) return s.assigned_scopes.includes('Labour');
      if ((s.scope_labour_prices?.Labour || 0) > 0) return true;
      const cat = s.service_type || s.category || '';
      if (cat === 'Labour') return true;
      const hasAnyPrice = TRADE_SCOPES.some(t => (s.scope_labour_prices?.[t] || 0) > 0);
      const isOtherTrade = ['Plumbing', 'Electrical', 'HVAC'].includes(cat);
      return !hasAnyPrice && !isOtherTrade;
    })
    .reduce((sum, s) => {
      const scoped = s.scope_labour_prices?.Labour;
      const price = (scoped !== undefined && scoped !== null && scoped !== '')
        ? Number(scoped)
        : (s.is_custom ? 0 : Number(s.unit_price || 0));
      return sum + price * (s.quantity || 1);
    }, 0);
}

/**
 * The condo surcharge: always 10% of the Labour scope subtotal (the "Subtotal"
 * line of the General Labour scope card). It is derived, never read from the
 * stored quote.condo_charge, so a legacy amount can't override it.
 */
export function computeCondoCharge(services = [], scopeLineItems = [], condoEnabled = false) {
  if (!condoEnabled) return 0;
  return computeLabourScopeSubtotal(services, scopeLineItems) * 0.10;
}

/**
 * Compute trade cost breakdown for a quote, combining ServiceLineItem and
 * ScopeLineItem records. Scope-only line items added in the by-trade scope
 * documents are folded into the trade cost so they reflect in the cost
 * breakdown just like regular service line items.
 *
 * @param {Array} services       ServiceLineItem records for the quote
 * @param {Array} scopeLineItems ScopeLineItem records for the quote
 * @param {boolean} condoChargeEnabled
 * @returns {{ totalScopeCosts: number, breakdown: Object<string, number>, condoCharge: number }}
 */
export function computeTradeCosts(services = [], scopeLineItems = [], condoChargeEnabled = false) {
  const TRADE_SCOPES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
  const TRADE_MINIMUM = 750;

  // ScopeLineItems carry an explicit `trade` field. Normalize them so the
  // existing matching rules (which key off assigned_scopes / category) pick
  // them up for the trade they were added under.
  const normalizedScope = (scopeLineItems || []).map(s => ({
    ...s,
    assigned_scopes: s.assigned_scopes?.length > 0 ? s.assigned_scopes : [s.trade],
    service_type: s.service_type || s.trade,
    category: s.category || s.trade,
  }));
  const combined = [...(services || []), ...normalizedScope];

  const breakdown = {};
  let totalScopeCosts = 0;

  TRADE_SCOPES.forEach(trade => {
    const tradeItems = combined.filter(s => {
      // Exclude items hidden from the subcontractor so the trade cost matches
      // the printed/sent scope document (buildTradeScopeHtml) and the on-screen
      // ScopePanel card total (getTradeTotal), which both apply the same filter.
      if (s.is_hidden_from_subcontractor) return false;
      if (s.assigned_scopes?.length > 0) return s.assigned_scopes.includes(trade);
      if ((s.scope_labour_prices?.[trade] || 0) > 0) return true;
      const cat = s.service_type || s.category || '';
      if (cat === trade) return true;
      if (trade === 'Labour') {
        const hasAnyPrice = TRADE_SCOPES.some(t => (s.scope_labour_prices?.[t] || 0) > 0);
        const isOtherTrade = ['Plumbing', 'Electrical', 'HVAC'].includes(cat);
        return !hasAnyPrice && !isOtherTrade;
      }
      return false;
    });
    if (tradeItems.length === 0) return;
    let subtotal = tradeItems.reduce((sum, s) => {
      const base = (s.scope_labour_prices?.[trade] || 0) * (s.quantity || 1);
      return sum + base + (s.include_management_fee ? base * 0.25 : 0);
    }, 0);
    if (['Plumbing', 'Electrical', 'HVAC'].includes(trade) && subtotal > 0 && subtotal < TRADE_MINIMUM) {
      subtotal = TRADE_MINIMUM;
    }
    breakdown[trade] = subtotal;
    totalScopeCosts += subtotal;
  });

  // The condo surcharge is 10% of the Labour scope subtotal and applies to the
  // Labour scope only — never to the Plumbing/Electrical/HVAC trade costs.
  const condoCharge = condoChargeEnabled ? computeLabourScopeSubtotal(services, scopeLineItems) * 0.10 : 0;
  if (condoCharge > 0) {
    breakdown.Labour = (breakdown.Labour || 0) + condoCharge;
    totalScopeCosts += condoCharge;
  }

  return { totalScopeCosts, breakdown, condoCharge };
}

// Tub to Shower is the one renovation type with a commission floor: below
// $9,000 of pre-tax project value the consultant is paid a flat $250 instead of
// a percentage. At or above $9,000 the usual percentage applies to that same
// pre-tax value. Every commission figure goes through getCommission or
// tubToShowerFlatAmount so the floor can never be missed.
export const TUB_TO_SHOWER_RENO_TYPE = 'Tub to Shower Conversion';
export const TUB_TO_SHOWER_MIN_TOTAL = 9000;
export const TUB_TO_SHOWER_FLAT_AMOUNT = 250;

/**
 * Applies the rep's user-specific price adjustment % to a catalog line item's
 * base price, EXCEPT for Tub to Shower line items, which keep their base price
 * unchanged. renovationType is the catalog item's (or template's) renovation_type.
 */
export function adjustedUnitPrice(basePrice, adjustmentPct, renovationType) {
  if (!adjustmentPct) return basePrice;
  if ((renovationType || '') === TUB_TO_SHOWER_RENO_TYPE) return basePrice;
  return basePrice * (1 + adjustmentPct / 100);
}

/**
 * The flat Tub to Shower entitlement when the pre-tax project value is under
 * the $9,000 threshold, or null when the floor does not apply (any other
 * renovation type, or a Tub to Shower job at/above the threshold).
 */
export function tubToShowerFlatAmount(total, subtotal, renovationType) {
  if (renovationType !== TUB_TO_SHOWER_RENO_TYPE) return null;
  const base = Math.max(0, subtotal !== null && subtotal !== undefined ? subtotal : (total || 0));
  return base < TUB_TO_SHOWER_MIN_TOTAL ? TUB_TO_SHOWER_FLAT_AMOUNT : null;
}

// Tub-to-Shower commission is scoped to the eligible line items. A line item is
// eligible when its source_renovation_type (set on merged quotes) is T2S, or —
// for plain single-type quotes where line items carry no source marker — when
// the quote's own renovation_type is T2S.
export function isTubToShowerEligible(item, quote) {
  if (!item) return false;
  const src = item.source_renovation_type;
  if (src) return src === TUB_TO_SHOWER_RENO_TYPE;
  return (quote?.renovation_type || '') === TUB_TO_SHOWER_RENO_TYPE;
}

// Marked-up material contribution mirroring calculateQuoteTotals, so the
// eligible material values sum to the same figure the subtotal carries.
function materialContribution(m, renovationType) {
  const qty = m.quantity || 1;
  const up = m.unit_price || 0;
  if (up < 0) return up * qty;
  const unitVal = up > 0 ? up : (m.material_allowance || 0);
  if (unitVal < 0) return unitVal * qty;
  const markup = renovationType === 'Tile Install' ? 1 : 1.55;
  return unitVal * qty * markup;
}

// Sum of the pre-tax values of the Tub-to-Shower-eligible, non-optional service
// and material line items.
export function tubToShowerEligibleBase(quote, serviceItems = [], materialItems = []) {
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

/**
 * Quote-level commission split by Tub-to-Shower eligibility. The eligible base
 * under $9,000 pays the flat $250; at/above $9,000 it pays the usual
 * percentage. The rest always pays the usual percentage. The two amounts are
 * combined. Reuses getCommission for the percentage portions so slab/custom-rate
 * resolution stays identical to the whole-quote path.
 *
 * Pass the quote plus its ServiceLineItem and MaterialLineItem arrays. Returns
 * { slab, amount } shaped like getCommission.
 */
export function getCommissionForQuote(quote, serviceItems = [], materialItems = [], slabs = [], salesRepRate = null) {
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
      const r = getCommission(t2sBase, slabs, salesRepRate, t2sBase, 0, null);
      t2sAmount = r.amount;
      t2sSlab = r.slab;
    }
  }
  let otherAmount = 0;
  let otherSlab = '';
  if (otherBase > 0) {
    const r = getCommission(otherBase, slabs, salesRepRate, otherBase, 0, null);
    otherAmount = r.amount;
    otherSlab = r.slab;
  }
  const amount = Math.round((t2sAmount + otherAmount) * 100) / 100;
  let slab;
  if (t2sBase === 0) slab = otherSlab;
  else if (otherBase === 0) slab = t2sSlab;
  else slab = `${t2sSlab} + ${otherSlab}`;
  return { slab, amount };
}

export function getCommission(total, slabs = [], salesRepRate = null, subtotal = null, afsDifference = 0, renovationType = null) {
  // Commission is calculated on subtotal (pre-tax) — AFS add-on contracts are tracked separately. Fallback to total if not provided.
  const rawBase = subtotal !== null ? subtotal : total;
  const base = Math.max(0, rawBase);

  // Tub to Shower below the threshold pays the flat amount, whatever rate is configured.
  const flat = tubToShowerFlatAmount(total, subtotal, renovationType);
  if (flat !== null) {
    return { slab: `Flat $${flat}`, amount: flat };
  }

  // If sales rep has a custom rate, use it
  if (salesRepRate !== null && salesRepRate > 0) {
    return { slab: `${salesRepRate}%`, amount: base * (salesRepRate / 100) };
  }
  // Use dynamic slabs if provided (sorted descending by min_total)
  if (slabs.length > 0) {
    const sorted = [...slabs].sort((a, b) => b.min_total - a.min_total);
    for (const slab of sorted) {
      if (base >= slab.min_total && base <= slab.max_total) {
        return { slab: `${slab.rate}%`, amount: base * (slab.rate / 100) };
      }
    }
  }
  // Fallback hardcoded slabs
  if (base >= 2000001) return { slab: '11%', amount: base * 0.11 };
  if (base >= 1500001) return { slab: '10.5%', amount: base * 0.105 };
  if (base >= 1100001) return { slab: '10%', amount: base * 0.10 };
  return { slab: '9%', amount: base * 0.09 };
}

export function generateQuoteNumber(leadNumber) {
  const d = new Date();
  const prefix = 'TC';
  if (leadNumber) {
    return `${prefix}-${leadNumber}`;
  }
  const datePart = `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
  const rand = String(Math.floor(Math.random() * 9999)).padStart(4, '0');
  return `${prefix}-${datePart}-${rand}`;
}

export function formatCurrency(val) {
  return new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(val || 0).replace(/^\$/, '');
}

/**
 * Classify an add-on quote into one of: 'afs', 'credit', 'addon', or null (regular quote).
 * - AFS Add-on: auto-generated, renovation_type === 'AFS Add-on'
 * - Credit-back add-on: parent_quote_id set with a negative service_total (only CREDIT line items)
 * - Regular add-on: parent_quote_id set, non-negative service_total
 */
export function getAddOnType(q) {
  if (!q) return null;
  if (q.renovation_type === 'AFS Add-on') return 'afs';
  if (!q.parent_quote_id) return null;
  if ((q.service_total || 0) < 0) return 'credit';
  return 'addon';
}

export const ADD_ON_TYPE_BADGES = {
  afs:    { label: 'AFS', title: 'AFS Add-on — price after signing', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  credit: { label: 'CR',  title: 'Credit-back add-on — negative line items', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  addon:  { label: 'A+',  title: 'Add-on contract', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
};

export function generateQuoteHTML(quote, serviceItems, materialItems) {
  const getDesc = (s) => s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name || '';
  const validServices = serviceItems.filter(s => s.line_item_name && !s.is_optional);
  const validMaterials = materialItems.filter(m => m.material && !m.is_optional);
  
  // Group services by category
  const grouped = {};
  validServices.forEach(s => {
    const key = s.service_type || s.category;
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(s);
  });

  const quoteDate = quote.quote_date ? new Date(quote.quote_date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '';
  const subtotal = quote.subtotal || 0;
  const total = quote.total || 0;

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    body { font-family: Arial, sans-serif; padding: 24px; color: #333; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #F26522; padding-bottom: 16px; margin-bottom: 24px; }
    .logo { height: 50px; }
    .tagline { font-size: 11px; color: #F26522; font-weight: 700; margin-top: 4px; }
    .contact { font-size: 11px; color: #555; }
    .quote-title { font-size: 18px; font-weight: 800; color: #1B2A4A; }
    .quote-number { font-size: 13px; color: #555; }
    .quote-date { font-size: 12px; color: #888; }
    .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
    .info-box { background: #f8f9fa; border-radius: 8px; padding: 14px; }
    .info-label { font-size: 10px; text-transform: uppercase; color: #999; font-weight: 700; margin-bottom: 6px; }
    .info-value { font-weight: 700; font-size: 13px; }
    .info-detail { font-size: 12px; color: #555; margin-top: 2px; }
    .scope-title { text-align: center; font-weight: 700; font-size: 13px; margin: 16px 0; padding: 8px 0; border-top: 1px solid #d9d9d9; border-bottom: 1px solid #d9d9d9; color: #1B2A4A; }
    .scope-section { margin-bottom: 16px; }
    .scope-header { background: #1B2A4A; color: white; padding: 6px 12px; border-radius: 4px 4px 0 0; font-size: 12px; font-weight: 700; text-transform: uppercase; }
    .scope-content { border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 4px 4px; overflow: hidden; }
    .scope-item { padding: 8px 12px; border-bottom: 1px solid #f0f0f0; font-size: 12px; color: #555; line-height: 1.5; }
    .scope-item:last-child { border-bottom: none; }
    .scope-item:nth-child(even) { background: #f8f9fa; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 24px; }
    th { background: #1B2A4A; color: white; padding: 7px 10px; text-align: left; }
    td { padding: 7px 10px; border-bottom: 1px solid #eee; }
    tr:nth-child(even) { background: #f8f9fa; }
    .totals { max-width: 300px; margin-left: auto; margin-top: 16px; }
    .total-row { display: flex; justify-content: space-between; padding: 5px 0; font-size: 13px; border-bottom: 1px solid #f0f0f0; }
    .total-final { background: #F26522; color: white; padding: 12px 16px; border-radius: 8px; margin-top: 8px; display: flex; justify-content: space-between; font-size: 16px; font-weight: 700; }
    .notes { background: #fffbf0; border: 1px solid #ffd89b; border-radius: 8px; padding: 14px; margin-top: 20px; }
    .notes-label { font-size: 12px; font-weight: 600; margin-bottom: 6px; color: #1B2A4A; }
    .notes-content { font-size: 12px; color: #555; white-space: pre-wrap; }
    .footer { margin-top: 32px; padding-top: 16px; border-top: 2px solid #eee; text-align: center; font-size: 11px; color: #999; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div style="display: flex; align-items: center; gap: 12px;">
        <div style="background: #F26522; color: white; padding: 8px 16px; border-radius: 6px; font-weight: 800; font-size: 18px;">TCR</div>
        <div>
          <div style="font-weight: 800; font-size: 20px; color: #1B2A4A;">Tri Coast Renovations</div>
          <div class="tagline">The Home Depot's Trusted National Renovator</div>
          <div class="contact">1-888-510-RENO (7366)</div>
        </div>
      </div>
    </div>
    <div style="text-align: right;">
      <div class="quote-title">QUOTATION</div>
      <div class="quote-number">${quote.quote_number || ''}</div>
      <div class="quote-date">${quoteDate}</div>
    </div>
  </div>

  <div class="info-grid">
    <div class="info-box">
      <div class="info-label">Customer</div>
      <div class="info-value">${quote.customer_name || ''}</div>
      ${quote.customer_address ? `<div class="info-detail">${quote.customer_address}</div>` : ''}
      ${quote.customer_email ? `<div class="info-detail">${quote.customer_email}</div>` : ''}
      ${quote.customer_phone ? `<div class="info-detail">${quote.customer_phone}</div>` : ''}
    </div>
    <div class="info-box">
      <div class="info-label">Consultant</div>
      <div class="info-value">${quote.sales_rep_name || ''}</div>
      ${quote.sales_rep_email ? `<div class="info-detail">${quote.sales_rep_email}</div>` : ''}
      ${quote.sales_rep_phone ? `<div class="info-detail">${quote.sales_rep_phone}</div>` : ''}
      ${quote.store_name ? `<div class="info-detail">Store: ${quote.store_name}</div>` : ''}
    </div>
  </div>

  <div class="scope-title">SCOPE OF WORK – ${quote.renovation_type || ''} – ${quoteDate}</div>

  ${validServices.length > 0 ? Object.keys(grouped).map(scope => `
    <div class="scope-section">
      <div class="scope-header">${scope}</div>
      <div class="scope-content">
        ${grouped[scope].map(s => `<div class="scope-item">${getDesc(s)}</div>`).join('')}
      </div>
    </div>
  `).join('') : ''}

  ${validMaterials.length > 0 ? `
  <div style="font-weight: 700; font-size: 13px; color: #1B2A4A; margin-bottom: 8px;">Material Allowances</div>
  <table>
    <thead>
      <tr>
        <th>Material</th>
        <th>Description</th>
        <th style="text-align: right;">Price / Allowance</th>
        <th style="text-align: right;">Total</th>
      </tr>
    </thead>
    <tbody>
      ${validMaterials.map(m => {
        const unitPrice = (m.unit_price || 0) > 0 ? m.unit_price : (m.material_allowance || 0);
        const total = unitPrice * (m.quantity || 1);
        return `
        <tr>
          <td>${m.material || ''}</td>
          <td>${m.description || ''}</td>
          <td style="text-align: right;">${unitPrice > 0 ? '$' + unitPrice.toFixed(2) : '—'}</td>
          <td style="text-align: right; font-weight: 600;">$${total.toFixed(2)}</td>
        </tr>
        `;
      }).join('')}
    </tbody>
  </table>
  ` : ''}

  <div class="totals">
    <div class="total-row">
      <span>Subtotal</span>
      <span style="font-weight: 600;">$${subtotal.toFixed(2)} <span style="font-weight: 400; color: #888;">(+${ ['Alberta','Calgary','Edmonton'].includes(quote.region) ? 'GST' : quote.region === 'British Columbia' ? 'PST+GST' : 'HST'})</span></span>
    </div>
    <div class="total-final">
      <span>TOTAL</span>
      <span>$${total.toFixed(2)}</span>
    </div>
  </div>

  ${quote.notes ? `
  <div class="notes">
    <div class="notes-label">Notes</div>
    <div class="notes-content">${quote.notes}</div>
  </div>
  ` : ''}

  <div class="footer">
    Prices valid for 30 days from the quote date · Tri Coast Renovations · Home Depot Authorized Contractor
  </div>
</body>
</html>
  `.trim();
}