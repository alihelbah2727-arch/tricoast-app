import { format } from 'date-fns';
import { getScopeDesc } from '@/lib/getScopeDesc';
import { formatQuoteAddress } from '@/lib/formatQuoteAddress';
import { buildPermitNoticeHtml, requiresPermit } from '@/lib/permitItems';
import { approvedInstallerPrice } from '@/lib/installerScopePricing';
import { CONSTRUCTION_ORDER } from '@/lib/quoteUtils';

const TRADE_COLORS = {
  Labour:     '#1B2A4A',
  Plumbing:   '#1B6CA8',
  Electrical: '#D4AC0D',
  HVAC:       '#1B8A4A',
};

/**
 * A scope document is the subcontractor's document: every dollar it carries is
 * the installer price scheduling approved for that trade (the line's scope
 * labour price). The customer's quote price, the management fee and customer
 * taxes are never shown — see approvedInstallerPrice.
 */
function getTradePrice(s, trade) {
  return approvedInstallerPrice(s, trade);
}

/** The management fee rate the quote applies to flagged scope lines. */
const MGMT_FEE_RATE = 0.25;

/**
 * Builds the trade-specific scope of work HTML document.
 *
 * @param {object} quote
 * @param {array}  items - service/scope line items for this trade
 * @param {string} trade
 * @param {object} opts
 * @param {boolean} opts.showPrices
 * @param {object|null} opts.contractor
 * @param {string|null} opts.contractorAssignedAt
 */
export function buildTradeScopeHtml(quote, items, trade, opts = {}) {
  const {
    showPrices = true,
    showLineAmounts = true,
    showTotals = true,
    // Management fee treatment: showMgmtFeeOnly hides the trade prices and shows
    // just the fee; hideMgmtFeeFromItems hides the fee entirely.
    showMgmtFeeOnly = false,
    hideMgmtFeeFromItems = true,
    contractor = null,
    contractorAssignedAt = null,
    includeHidden = false,
    // Adds the General Labour scope to a trade document when the installer
    // pricing options include "General labour".
    includeGeneralLabour = false,
    generalLabourItems = [],
    // A trade total the subcontractor set for their installer, replacing the
    // sum of the approved line prices on this document only.
    totalOverride = null,
  } = opts;
  const showLineAmountsEffective = showPrices && showLineAmounts;
  const showTotalsEffective = showPrices && showTotals; // totals can show independently of line prices

  const color = TRADE_COLORS[trade] || '#1B2A4A';

  // Accept items that have either a line_item_name OR a description so custom
  // scope-only line items (which the Scope Documents editor writes to
  // `description` while `line_item_name` stays blank until save) still render.
  const filteredItems = items.filter(s => (s.line_item_name || s.description) && (includeHidden || !s.is_hidden_from_subcontractor));

  const lineTotal = filteredItems.reduce((sum, s) => {
    return sum + getTradePrice(s, trade) * (s.quantity || 1);
  }, 0);
  const baseTotal = totalOverride !== null && totalOverride !== undefined && totalOverride !== ''
    ? Number(totalOverride) || 0
    : lineTotal;

  // The management fee this trade's document carries: 25% of the approved
  // installer price on every line flagged for it, and only when the chosen
  // scope version shows the fee.
  const mgmtFeeTotal = filteredItems.reduce((sum, s) => {
    if (!s.include_management_fee) return sum;
    return sum + getTradePrice(s, trade) * (s.quantity || 1) * MGMT_FEE_RATE;
  }, 0);
  const showMgmtFee = mgmtFeeTotal !== 0
    && (showMgmtFeeOnly || (showTotalsEffective && !hideMgmtFeeFromItems));

  // Money format with the sign in front of the dollar sign, so an AFS credit
  // reads as -$125.00 rather than $-125.00.
  const fmt = (val) => {
    const n = Number(val || 0);
    const body = Math.abs(n).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (n < 0 ? '-$' : '$') + body;
  };

  const assignedAt = contractorAssignedAt
    ? format(new Date(contractorAssignedAt), 'MMMM d, yyyy h:mm a')
    : null;

  const formattedDate = quote.quote_date
    ? format(new Date(quote.quote_date), 'MMMM d, yyyy')
    : '';

  const renderItemRows = (list, priceTrade) => list.map(s => {
    const scopeDesc = getScopeDesc(s, priceTrade);
    const qty = s.quantity || 1;
    const basePrice = getTradePrice(s, priceTrade) * qty;
    return `<div class="item">
      <div class="item-header">
        <div class="item-left">
          ${scopeDesc ? `<div class="item-desc">${scopeDesc}</div>` : ''}
          ${qty > 1 ? `<div class="item-qty">Quantity: ${qty}</div>` : ''}
          ${requiresPermit(s) ? '<div class="item-permit">&#9888; Permit required</div>' : ''}
        </div>
        ${showLineAmountsEffective && basePrice !== 0 ? `<div class="item-price">
          <div class="item-price-main${basePrice < 0 ? ' item-price-credit' : ''}">${fmt(basePrice)}</div>
        </div>` : ''}
      </div>
    </div>`;
  }).join('');

  const itemRowsHtml = renderItemRows(filteredItems, trade);

  // A permit item anywhere in this trade's scope raises the alert Scheduling must
  // see before booking the work.
  // The General Labour scope added to a trade document is the job's own scope of
  // work, grouped by service type and shown without prices — the same list the
  // General Labour preview shows.
  const generalLabourGroups = (() => {
    if (!includeGeneralLabour) return [];
    // On the Labour document the trade's own lines are already listed above, so
    // the General Labour section carries only the work they do not cover.
    const shownIds = new Set(filteredItems.map(s => s.id).filter(Boolean));
    const list = (generalLabourItems || [])
      .filter(s => (s.line_item_name || s.description) && (includeHidden || !s.is_hidden_from_subcontractor))
      .filter(s => !(trade === 'Labour' && s.id && shownIds.has(s.id)));
    const groups = {};
    list.forEach(s => {
      const key = s.service_type || s.category || 'Custom';
      if (!groups[key]) groups[key] = [];
      groups[key].push(s);
    });
    return [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(groups)])]
      .filter(k => groups[k])
      .map(k => [k, groups[k]]);
  })();
  const generalLabourList = generalLabourGroups.flatMap(([, list]) => list);
  const permitNoticeHtml = buildPermitNoticeHtml([...filteredItems, ...generalLabourList], trade);

  const glDesc = (s) => s.description || s.labour_description || s.plumbing_description
    || s.electrical_description || s.hvac_description || s.line_item_name || '';

  const generalLabourRows = generalLabourGroups.length > 0
    ? generalLabourGroups.map(([type, list]) => `
      <div class="gl-group">
        <div class="gl-group-title">${type}</div>
        <ul class="gl-list">${list.map(s => `<li>${glDesc(s)}</li>`).join('')}</ul>
      </div>`).join('')
    : '';

  const contractorHtml = contractor ? `
    <div class="contractor-box" style="border-left:4px solid ${color};">
      <div class="meta-label">Assigned Contractor</div>
      <div class="meta-value bold">${contractor.name}</div>
      ${contractor.email ? `<div class="meta-value">${contractor.email}</div>` : ''}
      ${contractor.phone ? `<div class="meta-value">${contractor.phone}</div>` : ''}
      ${assignedAt ? `<div class="meta-value assigned-at">Assigned: ${assignedAt}</div>` : ''}
    </div>` : '';

  // The document carries the installer price scheduling approved for this trade
  // and, when the chosen version includes it, the management fee built on it.
  // Tax the customer's contract rate, applied to what this document totals.
  const taxRate = Number(quote?.tax_rate);
  const hasTax = Number.isFinite(taxRate) && taxRate > 0;
  const taxableTotal = baseTotal + (showMgmtFee ? mgmtFeeTotal : 0);
  const taxTotal = hasTax ? taxableTotal * (taxRate / 100) : 0;

  const totalsHtml = showMgmtFeeOnly && showMgmtFee ? `
    <div class="totals-box">
      <div class="totals-row grand"><span>Management Fee – ${trade}</span><span>${fmt(mgmtFeeTotal)}</span></div>
    </div>` : showTotalsEffective ? `
    <div class="totals-box">
      ${showMgmtFee ? `
      <div class="totals-row"><span>Subtotal</span><span>${fmt(baseTotal)}</span></div>
      <div class="totals-row"><span>Management Fee (${Math.round(MGMT_FEE_RATE * 100)}%)</span><span>${fmt(mgmtFeeTotal)}</span></div>` : `
      <div class="totals-row"><span>Subtotal</span><span>${fmt(baseTotal)}</span></div>`}
      ${hasTax ? `<div class="totals-row"><span>Tax (${+taxRate.toFixed(2)}%)</span><span>${fmt(taxTotal)}</span></div>` : ''}
      <div class="totals-row grand"><span>Total – ${trade}</span><span>${fmt(taxableTotal + taxTotal)}</span></div>
    </div>` : '';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8"/>
  <title>Scope of Work – ${trade} – ${quote.quote_number || ''}</title>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    body { font-family:-apple-system,Arial,sans-serif; color:#1a1a2e; padding:40px; font-size:12px; }
    .header { display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:30px; border-bottom:4px solid ${color}; padding-bottom:20px; }
    .brand h1 { font-size:20px; font-weight:800; color:#1B2A4A; }
    .brand h1 span { color:#F26522; }
    .brand p { font-size:10px; color:#888; margin-top:4px; }
    .trade-badge { background:${color}; color:white; padding:8px 16px; border-radius:8px; font-size:14px; font-weight:700; text-transform:uppercase; letter-spacing:1px; }
    .meta-grid { display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-bottom:24px; }
    .meta-box { background:#f8f9fa; border-radius:8px; padding:14px; }
    .meta-label { font-size:10px; text-transform:uppercase; color:#888; margin-bottom:6px; font-weight:600; }
    .meta-value { font-size:12px; margin-bottom:2px; }
    .bold { font-weight:600; }
    .contractor-box { background:#f8f9fa; border-radius:8px; padding:14px; margin-bottom:24px; }
    .assigned-at { margin-top:6px; font-size:10px; color:#999; }
    .scope-title { font-size:15px; font-weight:700; color:${color}; margin-bottom:12px; border-left:4px solid ${color}; padding-left:10px; }
    .items-wrapper { border:1px solid #e5e7eb; border-radius:8px; overflow:hidden; margin-bottom:16px; }
    .item { padding:10px 14px; border-bottom:1px solid #f0f0f0; }
    .item:last-child { border-bottom:none; }
    .item:nth-child(even) { background:#fafafa; }
    .item-header { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; }
    .item-left { flex:1; }
    .item-name { font-size:12px; font-weight:600; color:#1B2A4A; }
    .item-desc { font-size:11px; color:#555; line-height:1.5; margin-top:3px; }
    .item-qty { font-size:11px; color:#888; margin-top:2px; }
    .item-mgmt { font-size:10px; color:#888; margin-top:2px; }
    .item-price { text-align:right; min-width:100px; }
    .item-price-main { font-weight:600; color:#1B2A4A; font-size:12px; }
    .item-price-credit { color:#B91C1C; }
    .item-price-sub { font-size:10px; color:#888; }
    .gl-wrapper { border:1px solid #e5e7eb; border-radius:8px; padding:14px 16px; margin-bottom:16px; }
    .gl-group { margin-bottom:12px; }
    .gl-group:last-child { margin-bottom:0; }
    .gl-group-title { font-size:12px; font-weight:700; color:#1B2A4A; margin-bottom:4px; }
    .gl-list { margin:0 0 0 18px; }
    .gl-list li { font-size:11px; color:#333; line-height:1.55; margin-bottom:2px; }
    .item-permit { display:inline-block; margin-top:5px; font-size:9px; font-weight:700; text-transform:uppercase; letter-spacing:0.5px; color:#B91C1C; background:#FEF2F2; border:1px solid #FCA5A5; border-radius:4px; padding:1px 6px; }
    .permit-alert { border:2px solid #B91C1C; background:#FEF2F2; border-radius:8px; padding:14px 16px; margin-bottom:22px; page-break-inside:avoid; }
    .permit-alert-head { font-size:12px; font-weight:800; color:#B91C1C; text-transform:uppercase; letter-spacing:0.5px; margin-bottom:6px; }
    .permit-alert-body { font-size:11px; color:#450A0A; line-height:1.5; }
    .permit-alert-body ul { margin:6px 0 0 16px; }
    .permit-alert-body li { font-weight:600; }
    .permit-alert-note { margin-top:8px; font-weight:600; }
    .totals-box { border:1px solid #e5e7eb; border-radius:8px; padding:14px; margin-bottom:24px; background:#f8f9fa; }
    .totals-row { display:flex; justify-content:space-between; font-size:12px; padding:3px 0; color:#555; }
    .totals-row.grand { font-weight:700; font-size:13px; color:${color}; border-top:1px solid #ddd; margin-top:6px; padding-top:6px; }
    .sig-box { margin-top:40px; display:grid; grid-template-columns:1fr 1fr; gap:40px; }
    .sig-line { border-bottom:1px solid #ccc; margin-bottom:6px; height:40px; }
    .sig-label { font-size:10px; color:#888; }
    .footer { margin-top:40px; padding-top:16px; border-top:2px solid #eee; display:flex; justify-content:space-between; font-size:10px; color:#999; }
    @media print { body { padding:20px; } @page { margin:0.5in; } }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <h1><span>Tri Coast</span> Renovations</h1>
      <p>Scope of Work Document</p>
    </div>
    <div class="trade-badge">${trade}</div>
  </div>

  <div class="meta-grid">
    <div class="meta-box">
      <div class="meta-label">Customer</div>
      <div class="meta-value bold">${quote.customer_name || ''}</div>
      ${formatQuoteAddress(quote) ? `<div class="meta-value">${formatQuoteAddress(quote)}</div>` : ''}
      ${quote.customer_phone ? `<div class="meta-value">${quote.customer_phone}</div>` : ''}
    </div>
    <div class="meta-box">
      <div class="meta-label">Quote Reference</div>
      <div class="meta-value bold">${quote.quote_number || ''}</div>
      <div class="meta-value">${quote.renovation_type || ''}</div>
      <div class="meta-value">Quote Date: ${formattedDate}</div>
      <div class="meta-value">Issued: ${format(new Date(), 'dd-MMM-yyyy').toUpperCase()}</div>
      <div class="meta-value">Sales Rep: ${quote.sales_rep_name || ''}</div>
    </div>
  </div>

  ${contractorHtml}

  ${permitNoticeHtml}

  <div class="scope-title">${trade} Scope of Work</div>

  <div class="items-wrapper">
    ${itemRowsHtml || '<div class="item"><div class="item-name" style="color:#999;">No items</div></div>'}
  </div>

  ${generalLabourRows ? `
  <div class="scope-title" style="margin-top:22px;">General Labour Scope</div>
  <div class="gl-wrapper">
    ${generalLabourRows}
  </div>` : ''}

  ${totalsHtml}

  <div class="sig-box">
    <div><div class="sig-line"></div><div class="sig-label">Contractor Signature</div></div>
    <div><div class="sig-line"></div><div class="sig-label">Date</div></div>
  </div>

  ${quote.after_sold_notes ? `<div style="margin-top:24px;padding:12px 14px;border:1px solid #f59e0b;background:#fffbeb;border-radius:8px;font-size:11px;color:#444;">
    <strong style="display:block;margin-bottom:4px;">After Sold Notes:</strong>
    <span style="white-space:pre-wrap;line-height:1.5;">${quote.after_sold_notes.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</span>
  </div>` : ''}

  <div class="footer">
    <span>Tri Coast Renovations • Home Depot Authorized Contractor</span>
    <span>Quote ${quote.quote_number || ''} • ${trade} Scope</span>
  </div>
</body>
</html>`;
}