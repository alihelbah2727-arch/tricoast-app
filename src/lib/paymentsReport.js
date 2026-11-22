/**
 * Payments report (contract admin export).
 *
 * Turns the payment rows currently visible under the active filters on the
 * Payments view into a flat, Excel-ready report so the downloaded file always
 * matches what is on screen — never the whole payment book.
 */

const MONEY_HEADERS = [
  'Contract Total',
  'Subtotal',
  'Payment 1',
  'Payment 2',
  'Payment 3',
  'Add-on Total',
  'Credits Applied',
  'Payments Defined',
  'Collected',
  'Pending',
  'Outstanding',
  'Commission',
  'Commission Paid',
];

export const PAYMENT_REPORT_HEADERS = [
  'Quote #',
  'Customer',
  'Customer Email',
  'Sales Rep',
  'Renovation Type',
  'Quote Status',
  'Sold Date',
  'Job Start Date',
  'Start Confirmed',
  'Contract Total',
  'Subtotal',
  'Payment 1',
  'Payment 1 Date',
  'Payment 1 Verified',
  'Payment 1 Status',
  'Payment 2',
  'Payment 2 Date',
  'Payment 2 Verified',
  'Payment 2 Status',
  'Payment 3',
  'Payment 3 Date',
  'Payment 3 Verified',
  'Payment 3 Status',
  'Add-on Total',
  'Credits Applied',
  'Payments Defined',
  'Collected',
  'Pending',
  'Outstanding',
  'Payment Status',
  'Aging',
  'Consultant Paid',
  'Consultant Paid Date',
  'Commission',
  'Commission Paid',
];

const PAYMENT_STATUS_LABELS = {
  paid: 'Paid in Full',
  partial: 'Partial',
  unpaid: 'Unpaid',
};

const AGING_LABELS = {
  current: 'Current (0-30 days)',
  '1-30': '31-60 days',
  '31-60': '61-90 days',
  '60+': '90+ days',
};

const STATUS_FILTER_LABELS = {
  all: 'All statuses',
  paid: 'Paid in Full',
  partial: 'Partial',
  unpaid: 'Unpaid',
  p1_verified: 'P1 Verified',
  p2_verified: 'P2 Verified',
  p2_unverified: 'Not P2 Verified',
  p3_verified: 'P3 Verified',
  declined: 'Declined',
  processed: 'Processed',
};

const round = (value) => Math.round((Number(value) || 0) * 100) / 100;
const yesNo = (value) => (value ? 'Yes' : 'No');
const dateOnly = (value) => (value ? String(value).slice(0, 10) : '');

function toReportRow(row) {
  const commissionPaid =
    round(row.commissionPaid1) + round(row.commissionPaid2) + round(row.commissionPaid3);

  return {
    'Quote #': row.quoteNumber || '',
    Customer: row.customerName || '',
    'Customer Email': row.customerEmail || '',
    'Sales Rep': row.salesRepName === '—' ? '' : row.salesRepName || '',
    'Renovation Type': row.renovationType === '—' ? '' : row.renovationType || '',
    'Quote Status': row.status || '',
    'Sold Date': dateOnly(row.quoteDateSold),
    'Job Start Date': dateOnly(row.jobStartDate),
    'Start Confirmed': yesNo(row.confirmedStartBooked),
    'Contract Total': round(row.total),
    Subtotal: round(row.subtotal),
    'Payment 1': round(row.p1),
    'Payment 1 Date': dateOnly(row.p1Date),
    'Payment 1 Verified': yesNo(row.p1Verified),
    'Payment 1 Status': row.p1Status || '',
    'Payment 2': round(row.p2),
    'Payment 2 Date': dateOnly(row.p2Date),
    'Payment 2 Verified': yesNo(row.p2Verified),
    'Payment 2 Status': row.p2Status || '',
    'Payment 3': round(row.p3),
    'Payment 3 Date': dateOnly(row.p3Date),
    'Payment 3 Verified': yesNo(row.p3Verified),
    'Payment 3 Status': row.p3Status || '',
    'Add-on Total': round(row.addonTotal),
    'Credits Applied': round(row.creditTotal),
    'Payments Defined': round(row.totalDefined),
    Collected: round(row.collected),
    Pending: round(row.pending),
    Outstanding: round(row.outstanding),
    'Payment Status': PAYMENT_STATUS_LABELS[row.paymentStatus] || row.paymentStatus || '',
    Aging: AGING_LABELS[row.agingBucket] || row.agingBucket || '',
    'Consultant Paid': yesNo(row.consultantPaid),
    'Consultant Paid Date': dateOnly(row.consultantPaidDate),
    Commission: round(row.commissionAmount),
    'Commission Paid': round(commissionPaid),
  };
}

/**
 * Build the payments sheet: one line per payment row plus a totals line.
 * `rows` must be the already-filtered rows from the Payments view.
 */
export function buildPaymentsReport(rows = []) {
  const reportRows = rows.map(toReportRow);

  if (reportRows.length > 0) {
    const totals = { 'Quote #': 'TOTAL' };
    MONEY_HEADERS.forEach((header) => {
      totals[header] = round(reportRows.reduce((sum, r) => sum + (Number(r[header]) || 0), 0));
    });
    reportRows.push(totals);
  }

  return { headers: PAYMENT_REPORT_HEADERS, rows: reportRows };
}

/**
 * A plain-language record of the filters the report was generated with, so the
 * exported file is self-describing once it leaves the app.
 */
export function buildPaymentFilterSummary(filters = {}) {
  const {
    status = 'all',
    rep = 'all',
    renovationType = 'all',
    aging = null,
    consultantPaid = 'all',
    confirmedStart = 'all',
    dateFrom = '',
    dateTo = '',
    search = '',
    rowCount = 0,
  } = filters;

  return [
    ['Report', 'Payments report'],
    ['Generated', new Date().toLocaleString()],
    ['Payments in report', String(rowCount)],
    ['Search', search || 'None'],
    ['Payment status', STATUS_FILTER_LABELS[status] || status],
    ['Sales rep', rep === 'all' ? 'All reps' : rep],
    ['Renovation type', renovationType === 'all' ? 'All renovation types' : renovationType],
    ['Aging', aging ? AGING_LABELS[aging] || aging : 'All aging buckets'],
    ['Consultant payout', consultantPaid === 'all' ? 'All consultant payouts' : consultantPaid === 'paid' ? 'Consultant paid' : 'Consultant unpaid'],
    ['Start status', confirmedStart === 'all' ? 'All start statuses' : confirmedStart === 'confirmed' ? 'Confirmed start' : 'Not confirmed'],
    ['Sold from', dateFrom || 'Not set'],
    ['Sold to', dateTo || 'Not set'],
    ['Scope', 'Active payments (Paid in Full jobs are excluded)'],
  ];
}