import { format } from 'date-fns';
import { getScopeDesc } from '@/lib/getScopeDesc';
import { formatQuoteAddress } from '@/lib/formatQuoteAddress';
import { buildPermitNoticeHtml, requiresPermit } from '@/lib/permitItems';

const TRADE_COLORS = {
  Labour:     '#1B2A4A',
  Plumbing:   '#1B6CA8',
  Electrical: '#D4AC0D',
  HVAC:       '#1B8A4A',
};

function getTradePrice(s, trade) {
  const scoped = s.scope_labour_prices?.[trade];
  // Respect an explicitly-set scope price — including 0 (consultants can zero
  // out a line). Only fall back to unit_price when no scope price was set for
  // this trade, matching the on-screen ScopePanel total so the printed
  // document never inflates a trade total with a quote-builder unit_price the
  // consultant intentionally cleared.
  if (scoped !== undefined && scoped !== null && scoped !== '') return Number(scoped);
  // AFS add-on lines credit the trade at the ORIGINAL job's trade price for the
  // same service, never at the AFS change-order line's own price.
  const afsOriginal = s._afs_original_trade_prices?.[trade];
  if (afsOriginal !== undefined) return Number(afsOriginal) || 0;
  // Custom line items must never reflect their quote-builder unit_price in the
  // scope document — only the trade scope price applies. Non-custom catalog
  // items still fall back to unit_price so un-split items show a line amount.
  if (s.is_custom) return 0;
  return Number(s.unit_price || 0);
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
    showMgmtFeeOnly = false,
    hideMgmtFeeFromItems = false,
    mgmtFeeEnabled = false,
    contractor = null,
    contractorAssignedAt = null,
    includeHidden = false,
    // Adds the General Labour scope to a trade document when the installer
    // pricing options include "General labour".
    includeGeneralLabour = false,
    generalLabourItems = [],
  } = opts;
  const showFinancials = showPrices && !showMgmtFeeOnly;
  const showLineAmountsEffective = showFinancials && showLineAmounts;
  const showTotalsEffective = showTotals; // totals can show independently of line prices

  const color = TRADE_COLORS[trade] || '#1B2A4A';
  const isAlberta = ['Alberta', 'Calgary', 'Edmonton'].includes(quote.region);
  const isBC = quote.region === 'British Columbia';
  const taxLabel = isAlberta ? 'GST' : isBC ? 'PST+GST' : 'HST';
  const hstRate = isAlberta ? 5 : isBC ? 12 : (quote.tax_rate || 13);
  // Scheduling can apply a condo surcharge to a trade scope independently of the
  // sales-side condo toggle (scope_condo_charge_enabled). The on-screen Scope
  // Panel honors scope_condo_charge_enabled and falls back to
  // condo_charge_enabled for backward compatibility — the generated scope PDF
  // must do the same, otherwise its total diverges from what scheduling sees.
  const condoEnabled = (quote.scope_condo_charge_enabled ?? quote.condo_charge_enabled) ?? false;

  // Accept items that have either a line_item_name OR a description so custom
  // scope-only line items (which the Scope Documents editor writes to
  // `description` while `line_item_name` stays blank until save) still render.
  const filteredItems = items.filter(s => (s.line_item_name || s.description) && (includeHidden || !s.is_hidden_from_subcontractor));

  const baseTotal = filteredItems.reduce((sum, s) => {
    return sum + getTradePrice(s, trade) * (s.quantity || 1);
  }, 0);

  const mgmtFeeTotal = (!mgmtFeeEnabled || hideMgmtFeeFromItems) ? 0 : filteredItems.reduce((sum, s) => {
    // Respect per-line toggle — items with include_management_fee=false are excluded from the 25% fee
    if (!s.include_management_fee) return sum;
    const base = getTradePrice(s, trade) * (s.quantity || 1);
    return sum + base * 0.25;
  }, 0);

  // The condo surcharge is 10% of the Labour scope subtotal and lives only on the
  // General Labour scope — never on the other trades' documents.
  const condoApplies = condoEnabled && trade === 'Labour';
  const condoCharge = condoApplies ? baseTotal * 0.10 : 0;
  const hstAmount = (baseTotal + mgmtFeeTotal + condoCharge) * (hstRate / 100);
  const grandTotal = baseTotal + mgmtFeeTotal + condoCharge + hstAmount;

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
  const generalLabourList = includeGeneralLabour && trade !== 'Labour'
    ? (generalLabourItems || []).filter(s => (s.line_item_name || s.description) && (includeHidden || !s.is_hidden_from_subcontractor))
    : [];
  const permitNoticeHtml = buildPermitNoticeHtml([...filteredItems, ...generalLabourList], trade);

  const generalLabourRows = generalLabourList.length > 0
    ? renderItemRows(generalLabourList, 'Labour')
    : '';

  const contractorHtml = contractor ? `
    <div class="contractor-box" style="border-left:4px solid ${color};">
      <div class="meta-label">Assigned Contractor</div>
      <div class="meta-value bold">${contractor.name}</div>
      ${contractor.email ? `<div class="meta-value">${contractor.email}</div>` : ''}
      ${contractor.phone ? `<div class="meta-value">${contractor.phone}</div>` : ''}
      ${assignedAt ? `<div class="meta-value assigned-at">Assigned: ${assignedAt}</div>` : ''}
    </div>` : '';

  // For "Totals Only" mode: show total + tax but NOT management fee
  const showMgmtFee = !showMgmtFeeOnly && !hideMgmtFeeFromItems && mgmtFeeTotal > 0;

  const condoLabel = 'Condo Surcharge (10% of subtotal)';

  const totalsHtml = showTotalsEffective && !showMgmtFeeOnly ? `
    <div class="totals-box">
      ${showPrices ? `<div class="totals-row"><span>Subtotal</span><span>${fmt(baseTotal)}</span></div>` : ''}
      ${showMgmtFee ? `<div class="totals-row"><span>Management Fee (25%)</span><span>${fmt(mgmtFeeTotal)}</span></div>` : ''}
      ${condoCharge > 0 ? `<div class="totals-row"><span>${condoLabel}</span><span>${fmt(condoCharge)}</span></div>` : ''}
      <div class="totals-row"><span>${taxLabel} (${hstRate}%)</span><span>${fmt(hstAmount)}</span></div>
      <div class="totals-row grand"><span>Total – ${trade}</span><span>${fmt(grandTotal)}</span></div>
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
    .item-price-credit { color:#B91C1C; }
    .item-price-sub { font-size:10px; color:#888; }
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
  <div class="items-wrapper">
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