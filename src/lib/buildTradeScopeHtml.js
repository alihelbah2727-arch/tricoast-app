import { format } from 'date-fns';
import { getScopeDesc } from '@/lib/getScopeDesc';

const TRADE_COLORS = {
  Labour:     '#1B2A4A',
  Plumbing:   '#1B6CA8',
  Electrical: '#D4AC0D',
  HVAC:       '#1B8A4A',
};

function getTradePrice(s, trade) {
  return Number(s.scope_labour_prices?.[trade] || 0);
}

/**
 * Builds the trade-specific scope of work HTML document.
 *
 * @param {object} quote
 * @param {array}  items - service/scope line items for this trade
 * @param {string} trade
 * @param {object} opts
 * @param {boolean} opts.showPrices
 * @param {boolean} opts.mgmtFeeEnabled - whether management fee is enabled on the quote
 * @param {object|null} opts.contractor
 * @param {string|null} opts.contractorAssignedAt
 */
export function buildTradeScopeHtml(quote, items, trade, opts = {}) {
  const {
    showPrices = true,
    showLineAmounts = true,
    showTotals = true,
    showMgmtFeeOnly = false, // hide line prices but show mgmt fee total only
    hideMgmtFeeFromItems = false, // hide per-item MGMT fee label/breakdown
    mgmtFeeEnabled = false,
    contractor = null,
    contractorAssignedAt = null,
  } = opts;
  const showFinancials = showPrices && !showMgmtFeeOnly;
  const showLineAmountsEffective = showFinancials && showLineAmounts;
  const showTotalsEffective = showPrices && showTotals;

  const color = TRADE_COLORS[trade] || '#1B2A4A';
  const hstRate = quote.tax_rate || 13;
  const condoEnabled = quote.condo_charge_enabled ?? false;

  const filteredItems = items.filter(s => s.line_item_name);

  const baseTotal = filteredItems.reduce((sum, s) => {
    return sum + getTradePrice(s, trade) * (s.quantity || 1);
  }, 0);

  const mgmtFeeTotal = mgmtFeeEnabled
    ? filteredItems.reduce((sum, s) => {
        const base = getTradePrice(s, trade) * (s.quantity || 1);
        return sum + base * 0.25;
      }, 0)
    : filteredItems.reduce((sum, s) => {
        const base = getTradePrice(s, trade) * (s.quantity || 1);
        return sum + (s.include_management_fee ? base * 0.25 : 0);
      }, 0);

  const condoCharge = condoEnabled ? (baseTotal + mgmtFeeTotal) * 0.10 : 0;
  const hstAmount = (baseTotal + mgmtFeeTotal + condoCharge) * (hstRate / 100);
  const grandTotal = baseTotal + mgmtFeeTotal + condoCharge + hstAmount;

  const fmt = (val) => '$' + Number(val || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const assignedAt = contractorAssignedAt
    ? format(new Date(contractorAssignedAt), 'MMMM d, yyyy h:mm a')
    : null;

  const formattedDate = quote.quote_date
    ? format(new Date(quote.quote_date), 'MMMM d, yyyy')
    : '';

  const itemRowsHtml = filteredItems.map(s => {
    const scopeDesc = getScopeDesc(s, trade);
    const qty = s.quantity || 1;
    const basePrice = getTradePrice(s, trade) * qty;
    const itemMgmt = s.include_management_fee && mgmtFeeEnabled ? basePrice * 0.25 : 0;
    const lineTotal = basePrice + itemMgmt;

    const displayTotal = hideMgmtFeeFromItems ? basePrice : lineTotal;
    const displayName = s.line_item_name || '';
    const displayDesc = scopeDesc && scopeDesc !== displayName ? scopeDesc : '';
    return `<div class="item">
      <div class="item-header">
        <div class="item-left">
          ${displayName ? `<div class="item-name">${displayName}</div>` : ''}
          ${displayDesc ? `<div class="item-desc">${displayDesc}</div>` : ''}
          ${qty > 1 ? `<div class="item-qty">Quantity: ${qty}</div>` : ''}
          ${!hideMgmtFeeFromItems && itemMgmt > 0 ? `<div class="item-mgmt">MGMT Fee (25%): ${fmt(itemMgmt)}</div>` : ''}
        </div>
        ${showLineAmountsEffective && displayTotal > 0 ? `<div class="item-price">
          <div class="item-price-main">${fmt(displayTotal)}</div>
          ${!hideMgmtFeeFromItems && itemMgmt > 0 ? `<div class="item-price-sub">Base: ${fmt(basePrice)}</div>` : ''}
        </div>` : ''}
      </div>
    </div>`;
  }).join('');

  const contractorHtml = contractor ? `
    <div class="contractor-box" style="border-left:4px solid ${color};">
      <div class="meta-label">Assigned Contractor</div>
      <div class="meta-value bold">${contractor.name}</div>
      ${contractor.email ? `<div class="meta-value">${contractor.email}</div>` : ''}
      ${contractor.phone ? `<div class="meta-value">${contractor.phone}</div>` : ''}
      ${assignedAt ? `<div class="meta-value assigned-at">Assigned: ${assignedAt}</div>` : ''}
    </div>` : '';

  const totalsHtml = showTotalsEffective ? `
    <div class="totals-box">
      ${!showMgmtFeeOnly ? `<div class="totals-row"><span>Subtotal</span><span>${fmt(baseTotal)}</span></div>` : ''}
      ${mgmtFeeTotal > 0 ? `<div class="totals-row"><span>Management Fee (25%)</span><span>${fmt(mgmtFeeTotal)}</span></div>` : ''}
      ${!showMgmtFeeOnly && condoCharge > 0 ? `<div class="totals-row"><span>Condo Surcharge (10%)</span><span>${fmt(condoCharge)}</span></div>` : ''}
      ${!showMgmtFeeOnly ? `<div class="totals-row"><span>HST (${hstRate}%)</span><span>${fmt(hstAmount)}</span></div>` : ''}
      ${!showMgmtFeeOnly ? `<div class="totals-row grand"><span>Total – ${trade}</span><span>${fmt(grandTotal)}</span></div>` : ''}
    </div>` : showMgmtFeeOnly && mgmtFeeTotal > 0 ? `
    <div class="totals-box">
      <div class="totals-row grand"><span>Management Fee (25%)</span><span>${fmt(mgmtFeeTotal)}</span></div>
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
    .item-price-sub { font-size:10px; color:#888; }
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
      ${quote.customer_address ? `<div class="meta-value">${quote.customer_address}</div>` : ''}
      ${quote.customer_phone ? `<div class="meta-value">${quote.customer_phone}</div>` : ''}
    </div>
    <div class="meta-box">
      <div class="meta-label">Quote Reference</div>
      <div class="meta-value bold">${quote.quote_number || ''}</div>
      <div class="meta-value">${quote.renovation_type || ''}</div>
      <div class="meta-value">Date: ${formattedDate}</div>
      <div class="meta-value">Sales Rep: ${quote.sales_rep_name || ''}</div>
    </div>
  </div>

  ${contractorHtml}

  <div class="scope-title">${trade} Scope of Work</div>

  <div class="items-wrapper">
    ${itemRowsHtml || '<div class="item"><div class="item-name" style="color:#999;">No items</div></div>'}
  </div>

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