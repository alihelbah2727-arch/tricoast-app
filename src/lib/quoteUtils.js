export const STATUS_CONFIG = {
  'Draft': { bg: 'bg-slate-100', text: 'text-slate-700', dot: 'bg-slate-400' },
  'In-progress': { bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-400' },
  'Sent': { bg: 'bg-blue-50', text: 'text-blue-700', dot: 'bg-blue-400' },
  'Sold': { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-400' },
  'Sold Paid in Full': { bg: 'bg-purple-50', text: 'text-purple-700', dot: 'bg-purple-400' },
  'Ready for Scheduling': { bg: 'bg-teal-50', text: 'text-teal-700', dot: 'bg-teal-500' },
  'Merged': { bg: 'bg-slate-100', text: 'text-slate-600', dot: 'bg-slate-400' },
};

export const APPROVAL_CONFIG = {
  'N/A': { bg: 'bg-slate-100', text: 'text-slate-600' },
  'Pending': { bg: 'bg-amber-50', text: 'text-amber-700' },
  'Approved': { bg: 'bg-emerald-50', text: 'text-emerald-700' },
  'Rejected': { bg: 'bg-red-50', text: 'text-red-700' },
};

export const CATEGORY_ORDER = { 'Plumbing': 1, 'Electrical': 2, 'HVAC': 3, 'Custom': 4 };

export const REGION_TAX_RATES = {
  'Alberta': 5,
  'British Columbia': 12,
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

export function calculateQuoteTotals(serviceItems, materialItems, managementFeeEnabled, markupPct, taxRate, condoChargeEnabled) {
  try {
    // Exclude optional items from all financial calculations
    const billableServices = serviceItems.filter(s => !s.is_optional);

    // 1. Service Total
    const serviceTotal = billableServices.reduce((sum, s) => sum + (s.total_price || 0), 0);

    // 2. Material Total: use unit_price if > 0, otherwise use material_allowance, then multiply by 1.55 (55% markup)
    const rawMaterialTotal = materialItems.reduce((sum, m) => {
      const unitVal = (m.unit_price || 0) > 0 ? (m.unit_price || 0) : (m.material_allowance || 0);
      return sum + unitVal * (m.quantity || 1);
    }, 0);
    const materialTotal = rawMaterialTotal * 1.55;

    // 3. AFS Difference (Price After Signing = price_per_unit_sold)
    const afsDifference = materialItems.reduce((sum, m) => {
      const pas = m.price_per_unit_sold || 0;
      if (pas > 0) {
        const pasTotal = pas * (m.quantity || 1);
        const originalVal = (m.retail || 0) > 0 ? m.retail : (m.total_allowance || 0);
        return sum + Math.abs(pasTotal - originalVal);
      }
      return sum;
    }, 0);

    // 4. Management Fee (25% of sum of Labour, Plumbing, Electrical, HVAC scope prices)
    const TRADE_SCOPES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
    const totalTradeCosts = billableServices.reduce((sum, s) => {
      const scopePrices = s.scope_labour_prices || {};
      const tradeSum = TRADE_SCOPES.reduce((t, scope) => t + (scopePrices[scope] || 0), 0);
      // Fall back to total_price if no scope prices are set
      return sum + (tradeSum > 0 ? tradeSum : (s.total_price || 0));
    }, 0);
    const managementFee = managementFeeEnabled ? totalTradeCosts * 0.25 : 0;

    // 5. Base subtotal
    const base = serviceTotal + materialTotal + afsDifference;

    // 6. Condo charge (10% surcharge on service + material total)
    const condoCharge = condoChargeEnabled ? (serviceTotal + materialTotal) * 0.10 : 0;

    const preTax = base + condoCharge;

    // 7. Tax based on region
    const rate = (taxRate || 0) / 100;
    const taxAmount = preTax * rate;
    const total = preTax + taxAmount;

    const monthlyLoan = total > 0 ? total * 0.0233 : 0;

    return {
      serviceTotal,
      materialTotal,
      rawMaterialTotal,
      afsDifference,
      managementFee,
      condoCharge,
      materialsMarkup: 0,
      subtotal: preTax,
      taxAmount,
      total,
      monthlyLoan,
    };
  } catch {
    return {
      serviceTotal: 0, materialTotal: 0, rawMaterialTotal: 0, afsDifference: 0,
      managementFee: 0, condoCharge: 0, materialsMarkup: 0, subtotal: 0, taxAmount: 0, total: 0, monthlyLoan: 0,
    };
  }
}

export function getCommission(total, slabs = [], salesRepRate = null, subtotal = null, afsDifference = 0) {
  // Commission is calculated on subtotal (pre-tax) minus AFS difference, fallback to total if not provided
  const rawBase = subtotal !== null ? subtotal : total;
  const base = Math.max(0, rawBase - afsDifference);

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

export function generateQuoteNumber() {
  const d = new Date();
  const prefix = 'TC';
  const datePart = `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
  const rand = String(Math.floor(Math.random() * 9999)).padStart(4, '0');
  return `${prefix}-${datePart}-${rand}`;
}

export function formatCurrency(val) {
  return new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(val || 0).replace(/^\$/, '');
}