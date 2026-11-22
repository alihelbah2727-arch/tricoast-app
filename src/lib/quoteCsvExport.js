import { formatDateISO } from '@/lib/dateUtils';

/**
 * Builds the quote's financial CSV row and downloads it.
 * Extracted from the Quote Builder page's export action.
 */
export function exportQuoteCsv({ quote, report, totals, commission }) {
  const labourCost = report.labour_cost || 0;
  const plumbingCost = report.plumbing_cost || 0;
  const electricalCost = report.electrical_cost || 0;
  const hvacCost = report.hvac_cost || 0;
  const materialCost = totals.materialTotal || 0;
  const totalLabourMaterial = labourCost + plumbingCost + electricalCost + hvacCost + materialCost;
  const hdFeePct = 12.5;
  const hdFee = totals.subtotal * (hdFeePct / 100);
  const finalProfit = totals.subtotal - totalLabourMaterial - hdFee;
  const finalProfitPct = totals.subtotal > 0 ? ((finalProfit / totals.subtotal) * 100).toFixed(2) : '0.00';
  const commissionPct = totals.subtotal > 0 ? ((commission.amount / totals.subtotal) * 100).toFixed(2) : '0.00';
  const isAddOn = !!quote.parent_quote_id;

  const headers = [
    'Quote #', 'Customer', 'Sales Rep', 'Sold Date', 'Total Cost (Pre-Tax)',
    'Store Number', 'District', 'Add On-Contract', 'Credit', 'Total Project',
    'HD Fee', 'HD % 12.5', 'Sales Rep Commission %',
    'Labour Cost', 'Plumbing Cost', 'Electrical Cost', 'HVAC Cost',
    'Final Profit', 'Profit Percentage', 'Material Cost',
    '1st Payment', 'Date Paid', '2nd Payment', 'Date Paid', '3rd Payment', 'Date Paid'
  ];

  const row = [
    quote.quote_number,
    quote.customer_name,
    quote.sales_rep_name,
    quote.quote_date,
    totals.subtotal.toFixed(2),
    quote.store_number || '',
    quote.district || '',
    isAddOn ? 'Yes' : 'No',
    '', // Credit column — manual entry
    totals.total.toFixed(2),
    hdFee.toFixed(2),
    `${hdFeePct}%`,
    `${commissionPct}%`,
    labourCost.toFixed(2),
    plumbingCost.toFixed(2),
    electricalCost.toFixed(2),
    hvacCost.toFixed(2),
    finalProfit.toFixed(2),
    `${finalProfitPct}%`,
    materialCost.toFixed(2),
    (report.payment_1_amount || 0).toFixed(2),
    report.payment_1_date || '',
    (report.payment_2_amount || 0).toFixed(2),
    report.payment_2_date || '',
    (report.payment_3_amount || 0).toFixed(2),
    report.payment_3_date || '',
  ];

  const escape = v => `"${String(v).replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(','), row.map(escape).join(',')].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `quote-${quote.quote_number}-${formatDateISO(new Date())}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}