export const STATUS_CONFIG = {
  'Draft': { bg: 'bg-slate-100', text: 'text-slate-700', dot: 'bg-slate-400' },
  'In-progress': { bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-400' },
  'Sent': { bg: 'bg-blue-50', text: 'text-blue-700', dot: 'bg-blue-400' },
  'Sold': { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-400' },
  'Sold Paid in Full': { bg: 'bg-purple-50', text: 'text-purple-700', dot: 'bg-purple-400' },
};

export const APPROVAL_CONFIG = {
  'N/A': { bg: 'bg-slate-100', text: 'text-slate-600' },
  'Pending': { bg: 'bg-amber-50', text: 'text-amber-700' },
  'Approved': { bg: 'bg-emerald-50', text: 'text-emerald-700' },
  'Rejected': { bg: 'bg-red-50', text: 'text-red-700' },
};

export const CATEGORY_ORDER = { 'Plumbing': 1, 'Electrical': 2, 'HVAC': 3, 'Custom': 4 };

export const CONSTRUCTION_ORDER = [
  'Demolition (3PC)',
  'Tub / Shower Area',
  'Flooring and Wall Install',
  'Plumbing',
  'Electrical',
  'Painting',
  'Add ons / custom finishes',
  'Shower Glass Options',
  'Custom',
  'Tub-To-Shower',
];

export function calculateQuoteTotals(serviceItems, materialItems, managementFeeEnabled, markupPct, taxRate) {
  const serviceTotal = serviceItems.reduce((sum, s) => sum + (s.total_price || 0), 0);
  const materialTotal = materialItems.reduce((sum, m) => sum + (m.total_allowance || 0), 0);
  const managementFee = managementFeeEnabled ? (serviceTotal + materialTotal) * 0.10 : 0;
  const materialsMarkup = markupPct > 0 ? materialTotal * (markupPct / 100) : 0;
  const subtotal = serviceTotal + materialTotal + managementFee + materialsMarkup;
  const taxAmount = subtotal * ((taxRate || 13) / 100);
  const total = subtotal + taxAmount;
  const monthlyLoan = total > 0 ? (total * 0.0233) : 0;

  return { serviceTotal, materialTotal, managementFee, materialsMarkup, subtotal, taxAmount, total, monthlyLoan };
}

export function getCommission(total) {
  if (total >= 100000) return { slab: '8%', amount: total * 0.08 };
  if (total >= 50000) return { slab: '6%', amount: total * 0.06 };
  if (total >= 25000) return { slab: '5%', amount: total * 0.05 };
  if (total >= 10000) return { slab: '4%', amount: total * 0.04 };
  return { slab: '3%', amount: total * 0.03 };
}

export function generateQuoteNumber() {
  const d = new Date();
  const prefix = 'TC';
  const datePart = `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
  const rand = String(Math.floor(Math.random() * 9999)).padStart(4, '0');
  return `${prefix}-${datePart}-${rand}`;
}

export function formatCurrency(val) {
  return new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(val || 0);
}