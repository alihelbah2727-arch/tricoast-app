import { formatCurrency, CONSTRUCTION_ORDER } from '@/lib/quoteUtils';
import { buildMergedGroups } from '@/lib/mergedQuoteGroups';
import { afsSortChangeRows, afsRowColor, isAfsRemovalRow, stripAfterSigning, afsServiceRowTitle } from '@/lib/afsChangeRows';
import { sectionGroups, sectionBandHtml, sectionRowHtml, sectionedRows } from '@/lib/quoteSectionsDisplay';
import { renovationTotalsHtml } from '@/lib/quoteSectionTotals';
import { bobMoultonContractDate, bobMoultonCommencementDate } from '@/lib/bobMoultonContractDates';
import { serviceQtyPrefix } from '@/lib/serviceQuantity';

const getTaxLabel = (region) => isBC(region) ? 'GST' : (isAlberta(region) ? 'GST' : 'HST');
const isAlberta = (region) => region === 'Calgary' || region === 'Edmonton';

// British Columbia pricing region — covers Vancouver Mainland, Victoria, Kelowna sub-regions
export const isBC = (region) => {
  if (!region) return false;
  const r = region.trim().toLowerCase();
  return r === 'british columbia' || r === 'bc' ||
    r === 'vancouver - mainland' || r === 'vancouver mainland' ||
    r === 'victoria' || r === 'kelowna';
};

// Customer-facing contract wording should not include the phrase "after signing"
// (stripAfterSigning, shared with the customer quote link) — applied at render
// time so both legacy stored line items and new ones display cleanly.

export const buildAddOnContractHTML = (quote, services, materials, signatureData = null) => {
  const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/1ee799ab9_image.png';
  const hdLogoUrl = 'https://media.base44.com/files/public/69ebcaa8425be0da00726f40/107600b0c_ADD-ONSignedContract-Haraldson.pdf';
  const validServices = services.filter(s => s.line_item_name && !s.is_optional);
  const taxLabel = getTaxLabel(quote.region);

  const subtotal = quote.subtotal || 0;
  const taxAmount = quote.tax_amount || 0;
  const total = quote.total || 0;

  const today = new Date();
  const dateStr = today.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });

  // Build service rows: first row shows description + amount, scope of work rows below
  const getDesc = (s) => s.scope_description || s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || '';

  // Group service items for display
  const mainItems = validServices.filter(s => !s.is_custom || s.unit_price > 0);
  const scopeLines = validServices.flatMap(s => {
    const desc = getDesc(s);
    if (!desc) return [];
    return desc.split('\n').map(l => l.replace(/^[-•]\s*/, '').trim()).filter(Boolean);
  });

  // AFS add-on adjustments: split Material Changes / Add-ons from Service Line
  // Changes / Add-ons so the contract differentiates the two. Each line shows
  // its own figure at the end of the row with negatives in brackets (accounting
  // notation). Non-AFS add-ons keep the original single-table layout.
  const isAfs = quote.renovation_type === 'AFS Add-on';
  // Per-contract pricing visibility: when false the AFS contract hides SERVICE
  // adjustment pricing (price columns + headings) so service changes can be
  // sent without dollar figures. MATERIAL adjustments always show their
  // pricing, regardless of this toggle. Defaults shown.
  const hideServicePricing = isAfs && quote.afs_pricing_visible === false;
  const fmtLineAmt = (v) => {
    const n = Number(v || 0);
    if (isAfs && n < 0) return `($${Math.abs(n).toFixed(2)})`;
    return formatCurrency(n);
  };

  const rowHtml = (s) => {
    const lineAmt = Number(s.total_price != null ? s.total_price : (s.unit_price || 0));
    return `
    <tr>
      <td style="border:1px solid #999; padding:4px 6px; vertical-align:top;" colspan="2">${stripAfterSigning(getDesc(s) || s.line_item_name)}</td>
      <td style="border:1px solid #999; padding:4px 6px; text-align:right; vertical-align:top;">${fmtLineAmt(lineAmt)}</td>
    </tr>`;
  };

  // AFS change layout for the customer: removed items first (red), then added
  // items (green), then any other price/detail adjustments (neutral). Keeps the
  // existing material/service section split — ordering is applied within each.
  // (Row ordering/colour helpers live in @/lib/afsChangeRows so the customer
  // quote link renders the change lines exactly like this contract.)
  const afsRowHtml = (s, hide, isServiceRow = false) => {
    const lineAmt = Number(s.total_price != null ? s.total_price : (s.unit_price || 0));
    const hasNew = typeof s.approved_unit_price === 'number' && (s.approved_unit_price !== 0 || isAfsRemovalRow(s));
    const newPrice = hasNew ? Number(s.approved_unit_price) : null;
    const color = afsRowColor(s);
    // SKU + material description live in the ServiceLineItem description, which
    // the AFS configurator writes as "<note> (SKU: <sku>) · <basis> || <matDesc>".
    // The " || <matDesc>" tail is the material's own description; the SKU is in
    // the "(SKU: …)" parenthetical. Shown as secondary detail beneath the row
    // description so the change detail stays in the table (no separate notes
    // preview block).
    const descRaw = s.description || '';
    const descParts = descRaw.split(' || ');
    const mainDesc = descParts[0] || '';
    const matDesc = (descParts[1] || '').trim();
    const skuMatch = mainDesc.match(/\(SKU:\s*([^)]+)\)/i);
    const rawSku = skuMatch ? skuMatch[1].trim() : '';
    const sku = /^n\/a$/i.test(rawSku) ? '' : rawSku;
    const detailHtml = (!isServiceRow && (sku || matDesc))
      ? `<div style="font-size:9px;color:#6B7280;font-weight:400;line-height:1.3;margin-top:2px;">${sku ? `SKU: ${sku}` : ''}${sku && matDesc ? ' &middot; ' : ''}${matDesc ? `Desc: ${matDesc}` : ''}</div>`
      : '';
    // A custom line carries its wording in the description (its name is just
    // "Custom"), so the customer must see the description on the row. A service
    // row shows the description customized in the AFS configurator in place of
    // the original catalog line item name.
    const rowTitle = isServiceRow
      ? afsServiceRowTitle(s)
      : (s.is_custom ? (mainDesc || s.line_item_name) : s.line_item_name);
    if (hide) {
      return `
    <tr style="color:${color};">
      <td style="border:1px solid #999; padding:4px 6px; vertical-align:top;">${s.quantity || 1}</td>
      <td style="border:1px solid #999; padding:4px 6px; vertical-align:top;">${stripAfterSigning(rowTitle)}${detailHtml}</td>
    </tr>`;
    }
    return `
    <tr style="color:${color};">
      <td style="border:1px solid #999; padding:4px 6px; vertical-align:top;">${s.quantity || 1}</td>
      <td style="border:1px solid #999; padding:4px 6px; vertical-align:top;">${stripAfterSigning(rowTitle)}${detailHtml}</td>
      <td style="border:1px solid #999; padding:4px 6px; text-align:right; vertical-align:top;">${newPrice != null ? formatCurrency(newPrice) : '—'}</td>
      <td style="border:1px solid #999; padding:4px 6px; text-align:right; vertical-align:top;">${fmtLineAmt(lineAmt)}</td>
    </tr>`;
  };

  const isMaterialAdjustment = (s) => s.category === 'AFS Adjustment' || s.service_type === 'AFS Adjustment';
  const materialItems = isAfs ? afsSortChangeRows(mainItems.filter(isMaterialAdjustment)) : [];
  const serviceItems = isAfs ? afsSortChangeRows(mainItems.filter((s) => !isMaterialAdjustment(s))) : mainItems;

  // Table column count: materials always show 4 columns (qty, description,
  // new price, amount). Services show 4 columns unless service pricing is
  // hidden, in which case they show 2. The table's column count is the max
  // across sections, so it's 4 whenever materials exist or service pricing is
  // shown; only an all-service, service-pricing-hidden contract is 2 wide.
  const colCount = isAfs ? ((materialItems.length > 0 || !hideServicePricing) ? 4 : 2) : 4;

  const afsColumnHeaderHtml = (hide) => hide ? `
    <tr>
      <th style="width:50px;">Quantity</th>
      <th>Description</th>
    </tr>` : `
    <tr>
      <th style="width:50px;">Quantity</th>
      <th>Description</th>
      <th style="width:90px; text-align:right;">New Price</th>
      <th style="width:90px; text-align:right;">Amount</th>
    </tr>`;
  const columnHeaderHtml = `
    <tr>
      <th>Description</th>
      <th>Reason for Change</th>
      <th style="width:110px; text-align:right;">Amount</th>
    </tr>`;
  const sectionHeaderHtml = (label) => `
    <tr>
      <th colspan="${colCount}" style="background:#4a5568; color:#fff; text-align:left; font-size:11px; letter-spacing:0.3px;">${label}</th>
    </tr>`;

  let lineItemsBodyHtml;
  if (isAfs) {
    const matSection = materialItems.length > 0
      ? sectionHeaderHtml('MATERIAL CHANGES / ADD-ONS') + afsColumnHeaderHtml(false) + materialItems.map((s) => afsRowHtml(s, false)).join('')
      : '';
    const svcSection = serviceItems.length > 0
      ? sectionHeaderHtml('SERVICE LINE CHANGES / ADD-ONS') + afsColumnHeaderHtml(hideServicePricing) + serviceItems.map((s) => afsRowHtml(s, hideServicePricing, true)).join('')
      : '';
    lineItemsBodyHtml = matSection + svcSection;
  } else {
    lineItemsBodyHtml = columnHeaderHtml + sectionedRows(mainItems, rowHtml, (label) => sectionRowHtml(label, 3));
  }

  // Empty filler rows
  const emptyRows = Array(Math.max(0, 4 - mainItems.length)).fill(0).map(() =>
    `<tr><td style="border:1px solid #999; padding:10px 6px;" colspan="${colCount}">&nbsp;</td></tr>`
  ).join('');

  // (Contract Notes Preview removed — change detail now lives inline beneath
  // each material-change row in the table.)

  // Parse address
  const addressParts = (quote.customer_address || '').split(',').map(p => p.trim());
  const streetAddr = addressParts[0] || '';
  const city = addressParts[1] || '';
  const postalProvince = addressParts.slice(2).join(', ').trim();

  const customerSig = signatureData?.signatureDataUrl || quote.customer_signature || '';
  const customerSigDate = signatureData?.dateSigned || quote.customer_signature_date || '';
  const repSig = quote.rep_signature || '';
  const repSigDate = quote.rep_signature_date || '';
  const repName = quote.sales_rep_name || '';

  const customerInfoTableHtml = `
        <table style="width:100%; border-collapse:collapse;">
          <tr><td style="border:1px solid #999; padding:4px 8px; font-size:11px;"><span style="font-size:9px; color:#555;">Customer Name:</span> ${quote.customer_name || ''}</td></tr>
          <tr><td style="border:1px solid #999; padding:4px 8px; font-size:11px;"><span style="font-size:9px; color:#555;">Address:</span> ${streetAddr}</td></tr>
          <tr><td style="border:1px solid #999; padding:4px 8px; font-size:11px;"><span style="font-size:9px; color:#555;">City:</span> ${city}</td></tr>
          <tr><td style="border:1px solid #999; padding:4px 8px; font-size:11px;"><span style="font-size:9px; color:#555;">Postal Code:</span> ${postalProvince}</td></tr>
          <tr><td style="border:1px solid #999; padding:4px 8px; font-size:11px;"><span style="font-size:9px; color:#555;">Telephone No:</span> ${quote.customer_phone || ''}</td></tr>
        </table>`;
  // Pricing-hidden AFS contracts keep the summary (Sub Total / Tax / Total
  // Payable) visible — only the line-level adjustment amounts and the
  // "Amount"/"Credit Due" adjustment rows are omitted.
  const totalsTableHtml = hideServicePricing ? `
      <td style="width:40%; vertical-align:top;">
        <table style="width:100%; border-collapse:collapse;">
          <tr>
            <td class="totals-cell"><strong>Sub Total:</strong></td>
            <td class="totals-cell" style="text-align:right;">${formatCurrency(subtotal)}</td>
          </tr>
          <tr>
            <td class="totals-cell"><strong>${taxLabel}:</strong></td>
            <td class="totals-cell" style="text-align:right;">${formatCurrency(taxAmount)}</td>
          </tr>
          <tr>
            <td class="totals-cell" style="background:#f0f0f0;"><strong>TOTAL PAYABLE<br>or CREDITED:</strong></td>
            <td class="totals-cell" style="text-align:right; background:#f0f0f0; font-size:14px;"><strong>${formatCurrency(total)}</strong></td>
          </tr>
        </table>
      </td>` : `
      <td style="width:40%; vertical-align:top;">
        <table style="width:100%; border-collapse:collapse;">
          <tr>
            <td class="totals-cell"><strong>Amount:</strong></td>
            <td class="totals-cell" style="text-align:right;">${formatCurrency(subtotal)}</td>
          </tr>
          <tr>
            <td class="totals-cell"><strong>Credit Due:</strong></td>
            <td class="totals-cell" style="text-align:right;">&nbsp;</td>
          </tr>
          <tr>
            <td class="totals-cell"><strong>Sub Total:</strong></td>
            <td class="totals-cell" style="text-align:right;">${formatCurrency(subtotal)}</td>
          </tr>
          <tr>
            <td class="totals-cell"><strong>${taxLabel}:</strong></td>
            <td class="totals-cell" style="text-align:right;">${formatCurrency(taxAmount)}</td>
          </tr>
          <tr>
            <td class="totals-cell" style="background:#f0f0f0;"><strong>TOTAL PAYABLE<br>or CREDITED:</strong><br><small>(Circle above)</small></td>
            <td class="totals-cell" style="text-align:right; background:#f0f0f0; font-size:14px;"><strong>${formatCurrency(total)}</strong></td>
          </tr>
        </table>
      </td>`;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset='utf-8'>
<title>Authorization for Change of Installation</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; margin: 0; background: #fff; }
  .page { width: 100%; max-width: 820px; margin: 0 auto; background: #ffffff; padding: 20px 24px; box-sizing: border-box; }
  table { border-collapse: collapse; }
  .header-title { font-size: 20px; font-weight: bold; text-align: center; line-height: 1.3; }
  .info-table td { border: 1px solid #999; padding: 4px 8px; font-size: 11px; }
  .info-table td.label { font-size: 9px; color: #555; display: block; margin-bottom: 1px; }
  .line-items { width: 100%; max-width: 100%; }
  .line-items th { background: #888; color: #fff; font-weight: bold; border: 1px solid #999; padding: 4px 6px; text-align: left; font-size: 11px; }
  /* Long unbreakable values (SKU strings, pasted URLs, long product names) used
     to stretch the change tables past the printable width, which made the
     browser shrink the whole contract when saving it as a PDF. Break them so
     the tables always stay inside the page. */
  .line-items th, .line-items td, .info-table td, .payment-section div { word-break: break-word; overflow-wrap: anywhere; }
  .totals-cell { border: 1px solid #999; padding: 3px 8px; font-size: 11px; }
  .sig-line { border-bottom: 1px solid #000; min-width: 200px; display: inline-block; height: 14px; }
  .payment-section { margin-top: 14px; border: 1px solid #000; padding: 10px 12px; font-size: 11px; }
  .payment-section .row { display: flex; gap: 8px; margin-bottom: 4px; }
  .checkbox { display: inline-block; width: 12px; height: 12px; border: 1px solid #333; margin-right: 4px; vertical-align: middle; }
  @media print {
    @page { margin: 0.45in; size: letter portrait; }
    html, body { width: 100%; }
    .page { width: 100%; max-width: 100%; padding: 0; }
  }
</style>
</head>
<body>
<div class='page'>
  <!-- Header -->
  <table style="width:100%; margin-bottom:14px;">
    <tr>
      <td style="width:110px; vertical-align:top;">
        <div style="border:2px solid #000; padding:6px; text-align:center; width:96px;">
          <img src="${logoUrl}" alt="Home Depot" style="height:50px; max-width:96px; object-fit:contain;" />
        </div>
      </td>
      <td style="text-align:center; vertical-align:middle; padding: 0 20px;">
        <div class="header-title">AUTHORIZATION FOR CHANGE<br>OF INSTALLATION</div>
      </td>
      <td style="width:120px;"></td>
    </tr>
  </table>

  <!-- Info Grid -->
  <table class="info-table" style="width:100%; margin-bottom:12px;">
    <tr>
      <td style="width:50%; border:1px solid #999; padding:4px 8px;">
        <span style="font-size:9px; color:#555;">To:</span><br/>
        <strong>Home Depot of Canada Inc.</strong>
      </td>
      <td style="width:50%; border:1px solid #999; padding:4px 8px;">
        <span style="font-size:9px; color:#555;">Service Provider:</span><br/>
        Tri Coast Renovations
      </td>
    </tr>
    <tr>
      <td style="border:1px solid #999; padding:4px 8px;">
        <span style="font-size:9px; color:#555;">Store #:</span><br/>
        ${quote.store_number || ''}
      </td>
      <td style="border:1px solid #999; padding:4px 8px;">
        <span style="font-size:9px; color:#555;">Store Name:</span><br/>
        ${quote.store_name || ''}
      </td>
    </tr>
    <tr>
      <td style="border:1px solid #999; padding:4px 8px;">
        <span style="font-size:9px; color:#555;">Subcontractor:</span><br/>
        Tri Coast Renovations
      </td>
      <td style="border:1px solid #999; padding:4px 8px;">
        <span style="font-size:9px; color:#555;">Date:</span><br/>
        ${dateStr}
      </td>
    </tr>
  </table>

  <!-- Authorization Text -->
  <p style="font-size:11px; margin:10px 0;">
    I hereby authorize and assume financial responsibility for the following changes from the original plans and
    specifications of the SF&amp;I Proposal and Agreement dated _____________________________.
  </p>

  <!-- Line Items Table -->
  <table class="line-items" style="width:100%; margin-bottom:8px;">
    ${lineItemsBodyHtml}
    ${emptyRows}
  </table>

  <!-- Customer Info + Totals -->
  <table style="width:100%; margin-bottom:14px;">
    <tr>
      <td style="width:60%; vertical-align:top; padding-right:12px;">
        ${customerInfoTableHtml}
      </td>
      ${totalsTableHtml}
    </tr>
  </table>

  <!-- Signatures -->
  <div style="margin-bottom:14px;">
    <div style="display:flex; justify-content:space-between; align-items:flex-end; margin-bottom:10px;">
      <div style="flex:1;">
        <strong>Customer Approval: X</strong>
        ${customerSig
          ? `<img src='${customerSig}' style='max-height:40px; max-width:200px; display:inline-block; vertical-align:middle; margin-left:6px; background:white; border-bottom:1px solid #000;' alt='Customer Signature'/>`
          : `<span class='sig-line' style='width:220px; display:inline-block; margin-left:6px;'></span>`}
      </div>
      <div style="text-align:right; font-size:11px;">
        <strong>Date:</strong> ${customerSigDate || '___________________'}
      </div>
    </div>
    <div style="display:flex; justify-content:space-between; align-items:flex-end;">
      <div style="flex:1;">
        <strong>Installer Signature: X</strong>
        ${repSig
          ? `<img src='${repSig}' style='max-height:40px; max-width:200px; display:inline-block; vertical-align:middle; margin-left:6px; background:white; border-bottom:1px solid #000;' alt='Installer Signature'/>`
          : `<span style='display:inline-block; margin-left:6px; font-size:11px;'>${repName}</span><span class='sig-line' style='width:150px; display:inline-block; margin-left:6px;'></span>`}
      </div>
      <div style="text-align:right; font-size:11px;">
        <strong>Date:</strong> ${repSigDate || '___________________'}
      </div>
    </div>
  </div>

  <!-- Method of Payment -->
  <div class="payment-section">
    <div style="font-weight:bold; font-size:12px; margin-bottom:8px;">METHOD OF PAYMENT:</div>
    <div style="margin-bottom:6px;">
      <strong>Method of Payment</strong>&nbsp;&nbsp;
      <span class="checkbox"></span>Visa&nbsp;&nbsp;
      <span class="checkbox"></span>MasterCard&nbsp;&nbsp;
      <span class="checkbox"></span>American Express&nbsp;&nbsp;
      <span class="checkbox"></span>Other ___________________
    </div>
    <div style="margin-bottom:4px;">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;<span class="checkbox"></span>Home Depot Consumer Card</div>
    <div style="margin-bottom:4px;"><strong>Payment Information</strong> Account Number<span style="display:inline-block; border-bottom:1px solid #000; width:260px; margin: 0 8px;">&nbsp;</span>Expiry Date <span style="display:inline-block; border-bottom:1px solid #000; width:120px;">&nbsp;</span></div>
    <div style="margin-bottom:4px;">Name as it Appears on Account <span style="display:inline-block; border-bottom:1px solid #000; width:380px;">&nbsp;</span></div>
    <div style="margin-bottom:6px;">Account Authorization # <span style="display:inline-block; border-bottom:1px solid #000; width:240px; margin-right:12px;">&nbsp;</span>Identification Type: <span style="display:inline-block; border-bottom:1px solid #000; width:160px;">&nbsp;</span></div>
    <div style="margin-bottom:6px;"><strong>Credit Card Limit</strong>&nbsp;&nbsp; Customer has sufficient limit <span class="checkbox"></span>&nbsp;&nbsp; HD Consumer Card limit needs to be increased <span class="checkbox"></span></div>
    <div style="font-size:10px; line-height:1.4;">By signing this Change Order, you agree to allow Home Depot to charge the Total Payable (as shown above) to the method of payment and/or account number chosen or indicated above.</div>
  </div>

  <!-- Footer -->
  <div style="text-align:center; margin-top:18px; font-size:11px;">
    <strong>* TERMS AND CONDITIONS APPLY TO ORIGINAL PROPOSAL AND AGREEMENT.</strong>
  </div>
  <div style="text-align:center; margin-top:6px; font-size:10px; color:#555;">
    White: Home Depot &nbsp;&nbsp;&nbsp; Yellow: Customer Acceptance
  </div>
  <div style="font-size:9px; color:#888; margin-top:4px;">CHDS-531 (01/15)</div>
</div>
</body>
</html>`;
};

export const buildContractHTML = (quote, services, materials, signatureData = null, sourceQuotes = []) => {
  const validMaterials = materials.filter(m => m.material);
  const validServices = services.filter(s => s.line_item_name && !s.is_optional);
  // Use stored values; fall back to computing from line items when quote totals weren't saved
  const computedServiceTotal = validServices.reduce((sum, s) => sum + (s.total_price || 0), 0);
  const computedMaterialTotal = validMaterials.reduce((sum, m) => sum + ((m.quantity || 1) * (m.unit_price || m.material_allowance || 0)), 0);
  const taxRate = quote.tax_rate ?? 13;
  const computedCondoCharge = quote.condo_charge_enabled
    ? (quote.condo_charge > 0 ? quote.condo_charge : computedServiceTotal * 0.10)
    : 0;
  const computedSubtotal = computedServiceTotal + computedMaterialTotal + computedCondoCharge;
  const computedTax = Math.round(computedSubtotal * taxRate) / 100;
  const computedTotal = computedSubtotal + computedTax;

  const subtotal = quote.subtotal || computedSubtotal;
  const taxAmount = quote.tax_amount || computedTax;
  const total = quote.total || computedTotal;
  const taxLabel = getTaxLabel(quote.region);
  const isAddOn = !!quote.parent_quote_id;
  const payment1 = total * 0.40;
  const payment2 = total * 0.40;
  const payment3 = total * 0.20;
  const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/1ee799ab9_image.png';
  const address = quote.customer_address || '';
  const getDesc = (s) => s.scope_description || s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name || '';

  // Format description with bullet points for HTML output
  const formatDescForHTML = (desc) => {
    if (!desc) return '';
    const lines = desc.split('\n');
    const hasBullets = lines.some(line => line.trim().startsWith('-') || line.trim().startsWith('•'));
    
    if (hasBullets) {
      const bulletItems = lines
        .filter(line => line.trim().startsWith('-') || line.trim().startsWith('•'))
        .map(line => line.replace(/^[-•]\s*/, '').trim());
      
      return `<ul style="margin:4px 0 4px 16px; padding:0; list-style-type: disc;">${bulletItems.map(item => `<li style="margin-bottom:2px; font-size:11px; color:#333;">${item}</li>`).join('')}</ul>`;
    }
    
    return desc.replace(/\n/g, '<br/>');
  };

  // Group services by service_type/category in construction order (matches QuotePreview)
  const isMerged = sourceQuotes && sourceQuotes.length > 0;
  
  // Sort services by construction order before grouping
  const sortedServices = [...validServices].sort((a, b) => {
    const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
    const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
    return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
  });
  
  const grouped = {};
  sortedServices.forEach(s => {
    const key = s.service_type || s.category || 'Services';
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(s);
  });
  
  let serviceDescHtml = '';
  if (isMerged) {
    // For merged quotes, group by source quote (duplicate reno types get "#N" labels), then sort each group by construction order
    const sortedForGroups = [...validServices].sort((a, b) => {
      const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
      const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
      return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
    });
    serviceDescHtml = buildMergedGroups(sortedForGroups, sourceQuotes, quote).map(({ label: renoType, items }) => {
      const sortedItems = [...items].sort((a, b) => {
        const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
        const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
        return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
      });
      // Sub-group by service_type within reno type
      const subGrouped = {};
      sortedItems.forEach(s => {
        const key = s.service_type || s.category || 'Services';
        if (!subGrouped[key]) subGrouped[key] = [];
        subGrouped[key].push(s);
      });
      const innerHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(subGrouped)])]
        .filter(key => subGrouped[key])
        .map(scope => `
          <div style="font-weight:700; font-size:12px; margin:8px 0 3px 0; text-transform:uppercase;">${scope}</div>
          <ul style="margin:0 0 8px 0; padding-left:18px; list-style-type: disc;">
            ${subGrouped[scope].map(s => {
              const d = getDesc(s);
              const formattedDesc = formatDescForHTML(d);
              return `<li style="margin-bottom:3px; font-size:11px; color:#333;">${serviceQtyPrefix(s)}${formattedDesc}</li>`;
            }).join('')}
          </ul>
        `).join('');
      return `<div style="font-weight:800; font-size:13px; margin:14px 0 6px 0; padding:6px 10px; background:#f0f0f0; border-left:4px solid #F26522;">${renoType.toUpperCase()}</div>${innerHtml}`;
    }).join('');
  } else {
    // Group by service type/category with bullet points (matches QuotePreview).
    // A quote with more than one renovation section prints one band per section.
    const tradeBulletsHtml = (items) => {
      const byTrade = {};
      items.forEach(s => {
        const key = s.service_type || s.category || 'Services';
        if (!byTrade[key]) byTrade[key] = [];
        byTrade[key].push(s);
      });
      return Object.keys(byTrade).map(scope => `
        <div style="font-weight:700; font-size:12px; margin:10px 0 4px 0; text-transform:uppercase;">${scope}</div>
        <ul style="margin:0 0 10px 0; padding-left:18px; list-style-type: disc;">
          ${byTrade[scope].map(s => {
            const d = getDesc(s);
            return `<li style="margin-bottom:3px; font-size:11px; color:#333;">${serviceQtyPrefix(s)}${formatDescForHTML(d) || s.line_item_name}</li>`;
          }).join('')}
        </ul>
      `).join('');
    };
    const secGroups = sectionGroups(sortedServices);
    serviceDescHtml = secGroups.length
      ? secGroups.map(g => sectionBandHtml(g.label) + tradeBulletsHtml(g.items)).join('')
      : tradeBulletsHtml(sortedServices);
  }

  let materialRowsHtml = '';
  if (isMerged && validMaterials.some(m => m.source_quote_id || m.source_renovation_type)) {
    materialRowsHtml = buildMergedGroups(validMaterials, sourceQuotes, quote).map(({ label: renoType, items }) =>
      `<tr><td colspan="3" style="background:#f0f0f0; font-weight:bold; border-left:3px solid #F26522; padding-left:6px;">${renoType}</td></tr>` +
      items.map(m => {
        const qty = m.quantity || 1;
        const unitPrice = m.unit_price || 0;
        const allowance = m.material_allowance || 0;
        const priceValue = unitPrice > 0 ? formatCurrency(unitPrice * qty) + ' (Unit Price)' : formatCurrency(allowance * qty) + ' (Allowance)';
        return `<tr><td>${m.sku || ''}</td><td><strong>${m.material}</strong></td><td>${priceValue}</td></tr>`;
      }).join('')
    ).join('');
  } else {
    const materialRowHtml = (m) => {
      const qty = m.quantity || 1;
      const unitPrice = m.unit_price || 0;
      const allowance = m.material_allowance || 0;
      const priceValue = unitPrice > 0 ? formatCurrency(unitPrice * qty) + ' (Unit Price)' : formatCurrency(allowance * qty) + ' (Allowance)';
      return `<tr><td>${m.sku || ''}</td><td><strong>${m.material}</strong></td><td>${priceValue}</td></tr>`;
    };
    materialRowsHtml = sectionedRows(validMaterials, materialRowHtml, (label) => sectionRowHtml(label, 3));
  }

  const headerHtml = (pageLabel, showCheckboxes = false) => `
    <table style="width:100%; border-collapse:collapse; margin-bottom:10px;">
      <tr>
        <td style="width:130px; vertical-align:top;">
          <div style="border:1px solid #000; padding:4px 5px; text-align:center;">
            <img src="${logoUrl}" alt="Logo" style="height:44px; max-width:120px; object-fit:contain;" />
          </div>
        </td>
        <td style="text-align:center; vertical-align:middle; font-weight:bold; font-size:14px; padding:0 10px;">
          PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS
          <div style="font-weight:normal; font-size:10px; margin-top:4px;">SOLD, FURNISHED AND INSTALLED BY AN AUTHORIZED CONTRACTOR OF<br>HOME DEPOT OF CANADA INC. ('HOME DEPOT').</div>
        </td>
        <td style="width:200px; vertical-align:top;">
          <div style="border:1px solid #000; padding:4px 6px; font-size:8px;">
            <div style="margin-bottom:3px;"><strong>HD STORE No.</strong> ___________________</div>
            <div style="margin-bottom:3px;"><strong>CONTRACT No.</strong> __________________</div>
            ${showCheckboxes ? '<div style="margin-top:5px;"><span>&#9744; Basement</span>&nbsp;&nbsp;<span>&#9744; Bathroom</span></div>' : ''}
          </div>
        </td>
      </tr>
    </table>
    <div style="text-align:right; font-size:10px; margin-bottom:4px;">${pageLabel}</div>
  `;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset='utf-8'>
<title>Home Services Proposal and Agreement</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 16px; margin: 0; }
  .page { width: 100%; max-width: 850px; margin: 0 auto; background: #ffffff; border: 1px solid #000; padding: 8px 14px; box-sizing: border-box; }
  .page1 { min-height: 1050px; height: auto; overflow: visible; position: relative; padding-bottom: 12px; }
  .page2 { min-height: auto; height: auto; page-break-after: always; page-break-before: always; }
  .page3 { min-height: 1050px; height: auto; page-break-before: always; position: relative; }
  table.form-grid { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
  table.form-grid td { border: 1px solid #000; padding: 3px 4px; vertical-align: top; }
  table.form-grid td.label { width: 22%; background: #f5f5f5; font-weight: bold; }
  .section-title { font-weight: bold; margin: 10px 0 4px 0; font-size: 11px; }
  .description-box { border: 1px solid #000; min-height: 60px; height: auto; padding: 4px; white-space: normal; word-wrap: break-word; overflow-wrap: break-word; overflow: visible; }
  .payment-row { display: flex; margin-top: 6px; }
  .payment-block { flex: 1; border: 1px solid #000; padding: 4px; font-size: 12px; }
  .payment-block + .payment-block { border-left: none; }
  .payment-label { font-weight: bold; display: block; margin-bottom: 3px; }
  .totals-table { width: 100%; border-collapse: collapse; margin-top: 4px; margin-bottom: 4px; }
  .totals-table th, .totals-table td { border: 1px solid #000; padding: 3px 4px; font-size: 14px; }
  .totals-table th { background: #f5f5f5; text-align: left; }
  .right { text-align: right; }
  .note { font-size: 9px; }
  .signature-area { margin-top: 8px; font-size: 10px; }
  .sig-row { display: flex; justify-content: space-between; margin-top: 4px; }
  .sig-block { width: 48%; }
  .line { border-bottom: 1px solid #000; height: 6px; margin-top: 1px; margin-bottom: 2px; }
  .footer { font-size: 8px; margin-top: 16px; text-align: center; }
  .products-table { width: 100%; border-collapse: collapse; margin-top: 12px; margin-bottom: 12px; }
  .products-table th, .products-table td { border: 1px solid #000; padding: 3px 4px; font-size: 13px; }
  .products-table th { background: #f5f5f5; }
  .initials-row { display: flex; justify-content: flex-end; margin-top: 18px; font-size: 10px; }
  .initials-cell { text-align: center; width: 130px; }
  .page3-sig { font-size: 10px; min-width: 180px; text-align: right; }
  .terms-box { background: #fff8d0; padding: 10px 12px; font-size: 9px; line-height: 1.3; }
  .terms-box h4 { margin: 6px 0 3px 0; font-size: 10px; text-transform: uppercase; }
  .terms-box p { margin: 3px 0; }
  @media print { @page { margin: 0.4in; size: letter; } }
</style>
</head>
<body>
<div class='page page1'>
  ${headerHtml('PAGE 1 OF 4', true)}
  <table class='form-grid'>
    <tr><td class='label'>CUSTOMER NAME</td><td colspan='3'>${quote.customer_name || ''}</td></tr>
    <tr><td class='label'>INSTALLATION ADDRESS</td><td colspan='3'>${address}</td></tr>
    <tr><td class='label'>PHONE</td><td>${quote.customer_phone || ''}</td><td class='label'>EMAIL</td><td>${quote.customer_email || ''}</td></tr>
    <tr><td class='label'>CONSULTANT/CONTRACTOR NAME</td><td>${quote.sales_rep_name || ''}</td><td class='label'>COMPANY NAME</td><td>Tricoast Renovations Ltd.</td></tr>
    <tr><td class='label'>PHONE No.</td><td>O:1-888-510-7366${quote.sales_rep_phone ? ' C:' + quote.sales_rep_phone : ''}</td><td class='label'>STORE</td><td>${quote.store_name || ''}${quote.store_number ? ' #' + quote.store_number : ''}</td></tr>
  </table>
  <div class='section-title'>DESCRIPTION OF MATERIALS AND WORK TO BE PERFORMED</div>
  <div class='description-box'>${serviceDescHtml}${quote.notes ? `<div style="margin-top:10px; padding:8px; border-top:1px solid #ddd; background:#fffbf0;"><strong>Notes:</strong><br/>${quote.notes.replace(/\n/g, '<br/>')}</div>` : ''}</div>
  <div class='payment-row'>
    <div class='payment-block'><span class='payment-label'>Price quoted will be valid for 30 days</span>COMMENCEMENT DATE<br><span class='note'>Note: Subject to receipt of all necessary permits.</span></div>
    <div class='payment-block'>
      <span class='payment-label'>PRODUCTS AND SERVICES</span>
      ${sourceQuotes.length > 0 ? sourceQuotes.map(sq => `<div style='margin-bottom:3px;'><strong>${sq.renovation_type || sq.quote_number}</strong> (${sq.quote_number}): ${formatCurrency(sq.total || 0)}</div>`).join('') : ''}
      ${sourceQuotes.length > 0 ? '<hr style="margin:4px 0; border:none; border-top:1px solid #ccc;">' : ''}
      ${renovationTotalsHtml({ services: validServices, materials: validMaterials, quote: { ...quote, subtotal }, fontSize: 12, money: formatCurrency })}
      <span style="font-size:13px;">SUB TOTAL ${formatCurrency(subtotal)}<br>${taxLabel} ${formatCurrency(taxAmount)}</span><br><br><strong style="font-size:16px;">TOTAL ${formatCurrency(total)}</strong>
    </div>
  </div>
  <table class='totals-table'>
    ${isAddOn ? `
    <tr><th>Due upon Signing<br>Payment #1 – 100%</th><th class='right'>TOTAL PAYABLE</th></tr>
    <tr><td><strong>${formatCurrency(total)}</strong></td><td><strong>${formatCurrency(total)}</strong></td></tr>
    ` : `
    <tr><th>Due upon Signing<br>Payment #1 – 40%</th><th>Due Upon Delivery<br>Payment #2 – 40%</th><th>Due upon Completion<br>Payment #3 – 20%</th><th class='right'>TOTAL PAYABLE</th></tr>
    <tr><td>${formatCurrency(payment1)}</td><td>${formatCurrency(payment2)}</td><td>${formatCurrency(payment3)}</td><td>${formatCurrency(total)}</td></tr>
    `}
  </table>
  <div class='signature-area'>
    <p class='note'>By signing this contract, you agree to allow Home Depot to charge the Total Payable to your account per the terms above.</p>
    <div class='sig-row'>
      <div class='sig-block'>CUSTOMER SIGNATURE<br>
        ${quote.customer_signature ? `<img src='${quote.customer_signature}' style='max-height:50px;max-width:220px;display:block;background:white;border:1px solid #ccc;border-radius:4px;padding:2px;' alt='Customer Signature'/>` : '<div class=\'line\'></div>'}
        DATE SIGNED<br><div style='font-size:10px;padding-top:2px;'>${quote.customer_signature_date || ''}</div>
      </div>
      <div class='sig-block'>SERVICE PROVIDER SIGNATURE<br>
        ${quote.rep_signature ? `<img src='${quote.rep_signature}' style='max-height:50px;max-width:220px;display:block;background:white;border:1px solid #ccc;border-radius:4px;padding:2px;' alt='Rep Signature'/>` : '<div class=\'line\'></div>'}
        DATE SIGNED<br><div style='font-size:10px;padding-top:2px;'>${quote.rep_signature_date || ''}</div>
      </div>
    </div>
  </div>
</div>
<div class='page page2'>
  ${headerHtml('PAGE 2 OF 4')}
  <div style='display: flex; justify-content: space-between; width: 100%; padding-bottom: 8px;'>
    <div style='width: 48%; border: 1px solid #000; padding: 8px;'><strong>CUSTOMER NAME</strong><br>${quote.customer_name || ''}</div>
    <div style='width: 48%; border: 1px solid #000; padding: 8px;'><strong>INSTALLATION ADDRESS</strong><br>${address}</div>
  </div>
  <div class='section-title'>DESCRIPTION OF PRODUCTS AND SERVICES TO BE PROVIDED:</div>
  <table class='products-table'>
    <tr><th style='width:150px;'>SKU / MODEL #</th><th>DESCRIPTION</th><th style='width:140px;'>ALLOWANCE</th></tr>
    ${materialRowsHtml || '<tr><td colspan="3" style="text-align:center;color:#888;">No materials listed.</td></tr>'}
  </table>
  <div class='section-title'>ADDITIONAL INFORMATION</div>
  <div style='border:1px solid #000;height:200px;'></div>
  <div class='note' style='margin-top:10px;'>Customer Initials: By initialing, you agree that you have read and accepted all Terms and Conditions.</div>
  <div class='initials-row'>
    <div class='initials-cell'>INITIALS/DATE<br>______________________</div>
    <div class='initials-cell'>INITIALS/DATE<br>______________________</div>
  </div>
</div>
<div class='page page3'>
  ${headerHtml('PAGE 3 OF 4')}
  <div style='text-align:right; font-size:10px; margin-bottom:6px;'>SIGNATURE: __________________&nbsp;&nbsp;&nbsp;DATE: __________________</div>
  <div class='terms-box'>
    <h4>Authorization.</h4>
    <p>"You" means the customer set forth on this Proposal and Agreement for Installation and any attached or incorporated documents (collectively, the "Agreement"). You authorize Home Depot or its agents: (1) to arrange for an independent contractor, licenced where required by law (the "Service Provider") to provide the installation of goods and services specified in this Agreement (the "Installation"); (2) to inspect the Installation; and (3) to pay the balance due, if any, to the Service Provider when the Installation is complete, from monies paid by You to Home Depot.</p>
    <h4>Installation Information.</h4>
    <p>You acknowledge that Home Depot will not install the goods listed in this Agreement, but will arrange for the Installation to be performed by the Service Provider. The Installation is limited to the description of work in this Agreement. It does not include any changes to Your electrical, gas, or plumbing systems unless specifically noted. Home Depot does not provide, or arrange for, any architectural or engineering services, nor provide or arrange for structural changes to any dwelling. You understand that the expected delivery date in this Agreement is an approximate date and is subject to change. Home Depot and the Service Provider are not responsible for any delays in the Installation caused by unavailability of materials, manufacturer's delay, the funding of any home improvement loans, changes or alterations in the work requested by You or required by applicable law, or resulting from incorrect information or measurements supplied by You. Your failure to do those things required of You under this Agreement, Your acts of negligence, acts of God, weather, fire, strikes, war, governmental regulations or any causes beyond the control of Home Depot or the Service Provider. If You have claims against Home Depot or Service Provider for problems or defects arising out of this Agreement or the Installation, You agree to give Home Depot written notice within ten (10) days of their first occurrence or Your first being aware of such problem or defect.</p>
    <h4>Responsibilities of Service Provider.</h4>
    <p>The Service Provider will complete the Installation in a workmanlike manner and in accordance with all applicable laws, codes and ordinances. However, the Service Provider is under no obligation to begin or complete the Installation if it cannot be performed in accordance with applicable laws, codes or ordinances. The Service Provider may, at Your request, perform additional work to comply with applicable laws, codes or ordinances, subject to Your and Home Depot's prior written approval and for an additional fee to be paid to Home Depot. You agree that Home Depot has no responsibility for any injuries or damages caused to You, directly or indirectly by the Service Provider or the Installation. The manufacturer of the goods is responsible for problems with the goods themselves. The Service Provider's responsibility is limited to the Installation warranty described below (see "Warranty" section). Home Depot will help You with any claims You may have against the Service Provider.</p>
    <h4>Your Responsibilities.</h4>
    <p>You agree to pay Home Depot for the Installation according to the terms of the order. (If a credit transaction, payments will be automatically charged to Your account consistent with Your province's law.) If Your property is subject to any covenants and/or other restrictions that may affect the Installation, You agree to let Home Depot know about them before the Installation. You agree to give the Service Provider access to work areas during working hours and to make drinking water and sanitary facilities available to the Service Provider or pay the rental costs. You agree to provide power to, and, as applicable, climate control in, work areas. You agree not to allow unattended minors or any persons under eighteen years of age on Your property or in or near work areas while the Service Provider is present. Pets must be kept under control and away from work areas. Permits posted by the Service Provider must be displayed at all times. You agree not to ask Home Depot or the Service Provider to perform work without a permit, if one is required. You agree that if You or anyone You control interferes with or delays the Installation, You may be subject to storage fees or other resulting charges. You agree any claims against Home Depot or the Service Provider for problems or defects regarding the Installation must be made to Home Depot in writing within ten (10) days of the date You first became aware of them. You agree not to assign or transfer this Agreement. You assume the risk and the full liability of assisting Home Depot or the Service Provider with any work You performed in connection with the delivery of materials or with the Installation.</p>
    <h4>Construction or Mechanic's Liens.</h4>
    <p>If You make all payments as required under this Agreement, no lien or other security interest will be placed against Your property by Home Depot. If a security interest is placed on Your property by another party, it creates a mortgage, lien or other claim against Your property to secure payment and may cause a loss of Your property if You fail to pay. In such a case, You may want to consult a lawyer about Your rights to discharge any security interest.</p>
    <h4>Changes.</h4>
    <p>Any changes to the Installation's original scope will require You, Home Depot and the Service Provider to first sign a Change Order that will become part of this Agreement. Any Change Order must: (i) be clear in its scope; (ii) specify any additional payment(s) You will have to make; and (iii) specify any change in the anticipated finish date. Hidden conditions that could not have been reasonably determined at time of inspection at Your property, or conditions differing from what You represented, may entitle Home Depot to discontinue the Installation without further obligation to You or ask for a Change Order. If You decide not to make any requested changes, You or Home Depot may terminate this Agreement as set forth below.</p>
    <h4>Warranty and Handling.</h4>
    <p>Home Depot warrants the workmanship of the Installation for one year from its completion date. Home Depot will repair, at no charge to You, any defects due to faulty workmanship appearing during the one year period. Home Depot's warranty does not cover damage caused by improper use, improper cleaning, abuse or neglect. Products and materials are covered exclusively by the manufacturer's warranty, if any. Home Depot will help You with warranty claims against manufacturers. These are the only warranties provided by Home Depot and the Service Provider. Any others, either expressly stated or implied, are not valid.</p>
    <h4>Payment.</h4>
    <p>You are responsible for compliance with all of Home Depot's payment procedures. If paying on Home Depot Consumer Card, Your available credit may be reviewed 72 hours prior to the Installation. If Your available credit is insufficient at that time, You will be called prior to the Installation starting, to establish alternative payment procedures. The Service Provider is not obligated to commence the Installation until this Agreement has been signed by both parties. It is Your obligation to provide payment to Home Depot upon completion of the Installation and inspection.</p>
    <h4>Costs and Expenses.</h4>
    <p>If Home Depot incurs any costs or expenses to enforce any of its rights under this Agreement or to collect any amounts due, You agree to reimburse Home Depot for all such costs and expenses, including legal fees on a substantial indemnity basis.</p>
    <h4>Taxes.</h4>
    <p>The Harmonized Sales / Goods and Services tax rate charged herein is based on information You provided to Home Depot. Should such information change, You shall reimburse Home Depot for any additional taxes due to the appropriate governmental authority due to the aforementioned change.</p>
  </div>
</div>
<div class='page page3'>
  ${headerHtml('PAGE 4 OF 4')}
  <div class='terms-box' style='background:#fff; border:1px solid #000; padding:10px 12px; font-size:9px; line-height:1.4;'>
    <p>You may cancel this agreement at any time during the period that ends <strong>ten (10) days</strong> after the day You receive a written copy of the agreement. You do not need to give the supplier a reason for canceling during this 10-day period.</p>
    <p>If the supplier does not make delivery within 30 days after the delivery date specified in this agreement or if the supplier does not begin performance on his, her or its obligations within 30 days after the commencement specified in this agreement, You may cancel this agreement at any time before delivery or commencement of performance. You lose the right to cancel if, after the 30-day period has expired, You agree to accept delivery or authorize commencement of performance.</p>
    <p>If the delivery date or commencement date is not specified in this agreement and the supplier does not deliver or commence performance within 30 days after the date this agreement is entered into, You may cancel this agreement at any time before delivery or commencement of performance. You lose the right to cancel if, after the 30-day period has expired, You agree to accept delivery or authorize commencement of performance.</p>
    <p>In addition, there are other grounds that allow You to cancel this agreement. You may also have other rights, duties and remedies at law. For more information, You may contact the Ministry of Consumer and Business Services.</p>
    <p>To cancel this agreement, You must give notice of cancellation to the supplier, at the address set out in the agreement, by means that allows You to prove the date on which You gave notice. If no address is set out in the agreement, use any address of the supplier that is on record with the Government of Ontario or the Government of Canada or is known to You.</p>
    <p>However, if You cancel this agreement after having solicited the goods or services from the supplier and having requested that delivery be made or performance be commenced within ten (10) days after the date this agreement is entered into, the supplier is entitled to reasonable compensation for the goods and services that You received before the earlier of the 11th day after the date this agreement was entered into and the date on which You gave notice of cancellation, except goods that can be repossessed by or returned to the supplier.</p>
    <p>If the supplier requests in writing repossession of any goods that came into Your possession under the agreement, You must return the goods to the supplier's address, or allow one of the following persons to repossess the goods at Your address: the supplier, or a person designated in writing by the supplier.</p>
    <p>If You cancel this agreement, You must take reasonable care of any goods that came into Your possession under the agreement until one of the following happens: (i) the supplier repossesses the goods; (ii) the supplier has been given a reasonable opportunity to repossess the goods and twenty-one (21) days have passed since the agreement was cancelled; (iii) You return the goods; or (iv) the supplier directs You in writing to destroy the goods and You do so in accordance with the supplier's instructions.</p>
    <h4>Returns.</h4>
    <p>Special order returns are subject to a 25% restocking charge. Custom made products such as cabinetry, countertops, flooring, roofing, windows, doors and window treatments are non-returnable and their purchase price cannot be refunded. A copy of this Proposal and Agreement must be presented to Home Depot at the time of any and all returns.</p>
    <h4>Mediation.</h4>
    <p>If Your transaction is valued over 10,000.00, You agree before taking legal action to participate in non-binding mediation using a professional mediation service acceptable to You and Home Depot. Mediation should take about half a day. Home Depot will pay for the service.</p>
    <h4>Entire Agreement and Governing Law.</h4>
    <p>This Agreement constitutes the entire Agreement for the purchase of the goods and services listed and it supersedes all prior negotiations or representations. Once You and Home Depot have signed the Agreement, no changes or modifications of any term and/or condition contained herein or on Customer's purchase order shall be valid or binding on either party unless made separately in writing on a second Agreement, dated and signed by an authorized representative of each party, and attached hereto.</p>
    <p>This Agreement shall be governed by the law of the province where the Installation is to take place.</p>
  </div>
  <div class='sig-row' style='margin-top:24px;'>
    <div class='sig-block'>CUSTOMER SIGNATURE<br>
      ${quote.customer_signature ? `<img src='${quote.customer_signature}' style='max-height:50px;max-width:220px;display:block;background:white;border:1px solid #ccc;border-radius:4px;padding:2px;' alt='Customer Signature'/>` : '<div class=\'line\'></div>'}
      DATE SIGNED<br><div style='font-size:10px;padding-top:2px;'>${quote.customer_signature_date || ''}</div>
    </div>
    <div class='sig-block'>SERVICE PROVIDER SIGNATURE<br>
      ${quote.rep_signature ? `<img src='${quote.rep_signature}' style='max-height:50px;max-width:220px;display:block;background:white;border:1px solid #ccc;border-radius:4px;padding:2px;' alt='Rep Signature'/>` : '<div class=\'line\'></div>'}
      DATE SIGNED<br><div style='font-size:10px;padding-top:2px;'>${quote.rep_signature_date || ''}</div>
    </div>
  </div>
  <div class='footer' style='position:absolute; bottom:10px; width:95%;'>WHITE – HOME DEPOT&nbsp;&nbsp;&nbsp;&nbsp;YELLOW – CUSTOMER ACCEPTANCE</div>
</div>

${signatureData ? `
<div style='page-break-before:always; padding:40px 50px; font-family:Arial,Helvetica,sans-serif; box-sizing:border-box;'>
  <div style='text-align:center; margin-bottom:20px;'><img src='${logoUrl}' alt='Logo' style='height:50px;'/></div>
  <div style='text-align:center; font-size:16px; font-weight:bold; margin-bottom:6px;'>CUSTOMER SIGNATURE PAGE</div>
  <div style='text-align:center; font-size:10px; color:#555; margin-bottom:30px;'>This agreement has been signed by the customer.</div>
  <table style='width:100%; border-collapse:collapse; margin-bottom:30px; font-size:11px;'>
    <tr><td style='padding:6px 10px; border:1px solid #ccc; background:#f5f5f5; font-weight:bold; width:30%;'>Customer Name</td><td style='padding:6px 10px; border:1px solid #ccc;'>${quote.customer_name || ''}</td></tr>
    <tr><td style='padding:6px 10px; border:1px solid #ccc; background:#f5f5f5; font-weight:bold;'>Installation Address</td><td style='padding:6px 10px; border:1px solid #ccc;'>${quote.customer_address || ''}</td></tr>
    <tr><td style='padding:6px 10px; border:1px solid #ccc; background:#f5f5f5; font-weight:bold;'>Quote / Contract No.</td><td style='padding:6px 10px; border:1px solid #ccc;'>${quote.quote_number || ''}</td></tr>
    <tr><td style='padding:6px 10px; border:1px solid #ccc; background:#f5f5f5; font-weight:bold;'>Total Amount</td><td style='padding:6px 10px; border:1px solid #ccc;'>${formatCurrency(total)}</td></tr>
    <tr><td style='padding:6px 10px; border:1px solid #ccc; background:#f5f5f5; font-weight:bold;'>Date Signed</td><td style='padding:6px 10px; border:1px solid #ccc;'>${signatureData.dateSigned || ''}</td></tr>
  </table>
  <div style='margin-bottom:8px; font-size:11px; font-weight:bold;'>CUSTOMER SIGNATURE</div>
  <div style='border:2px solid #16a34a; border-radius:6px; padding:16px; background:#f0fdf4; display:inline-block;'>
    <img src='${signatureData.signatureDataUrl}' alt='Customer Signature' style='max-height:100px; max-width:600px; display:block; background:white;'/>
  </div>
  <div style='margin-top:24px; font-size:10px; color:#555; border-top:1px solid #ddd; padding-top:16px; line-height:1.5;'>
    By signing above, the customer confirms they have read, understood, and agreed to all terms and conditions set out in this Proposal and Agreement for Interior Renovations.
  </div>
</div>` : ''}
</body>
</html>`;
};

// Alberta-specific HD contract layout — mirrors the "Alberta Prepaid Contractor's License #351990"
// Proposal and Agreement for Home Services form (GST only, deposit + two payment structure).
export const buildAlbertaContractHTML = (quote, services, materials, signatureData = null, sourceQuotes = []) => {
  const validMaterials = materials.filter(m => m.material);
  const validServices = services.filter(s => s.line_item_name && !s.is_optional);

  const subtotal = quote.subtotal || 0;
  const taxAmount = quote.tax_amount || 0;
  const total = quote.total || 0;
  const deposit = total * 0.40;
  const payment1 = total * 0.40;
  const payment2 = total * 0.20;

  const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/1ee799ab9_image.png';

  const today = new Date();
  const dateStr = today.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
  // Bob Moulton jobs print the date the contract was actually sent, never the quote date.
  const quoteDate = bobMoultonContractDate(quote) || (quote.quote_date ? new Date(quote.quote_date).toLocaleDateString('en-CA') : dateStr);
  const commencementDate = bobMoultonCommencementDate(quote) || quote.site_visit_date || '';

  const address = quote.customer_address || '';
  // The job-site street lives in customer_address; city and postal code are
  // stored in their own fields (customer_city / customer_postal_code). For
  // Alberta the region holds the city (Edmonton / Calgary), so it is the city
  // fallback. Province is always AB on this Alberta contract. A legacy quote
  // that stored the full "street, city, province, postal" string in
  // customer_address is split as a fallback when the dedicated fields are empty.
  const legacyParts = address.split(',').map(p => p.trim()).filter(Boolean);
  const isLegacyFull = legacyParts.length >= 3;
  const streetAddr = isLegacyFull ? legacyParts[0] : address;
  const legacyCity = isLegacyFull ? legacyParts[1] : '';
  const legacyPostal = isLegacyFull ? (legacyParts[3] || '') : '';
  const city = quote.customer_city || legacyCity || (isAlberta(quote.region) ? quote.region : '') || '';
  const province = 'AB';
  const postal = quote.customer_postal_code || legacyPostal || '';

  const customerSig = signatureData?.signatureDataUrl || quote.customer_signature || '';
  const customerSigDate = signatureData?.dateSigned || quote.customer_signature_date || '';
  const repSig = quote.rep_signature || '';
  const repSigDate = quote.rep_signature_date || '';

  const getDesc = (s) => s.scope_description || s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name || '';
  const formatDescForHTML = (desc) => {
    if (!desc) return '';
    const lines = desc.split('\n');
    const hasBullets = lines.some(line => line.trim().startsWith('-') || line.trim().startsWith('•'));
    if (hasBullets) {
      const bulletItems = lines.filter(line => line.trim().startsWith('-') || line.trim().startsWith('•')).map(line => line.replace(/^[-•]\s*/, '').trim());
      return `<ul style="margin:3px 0 3px 16px;padding:0;list-style-type:disc;">${bulletItems.map(item => `<li style="margin-bottom:2px;font-size:10px;">${item}</li>`).join('')}</ul>`;
    }
    return desc.replace(/\n/g, '<br/>');
  };

  // Group services by type for description (merged quotes group by renovation type first)
  const isMergedAlberta = sourceQuotes && sourceQuotes.length > 0;
  let serviceDescHtml;
  if (isMergedAlberta) {
    const sortedForGroups = [...validServices].sort((a, b) => {
      const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
      const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
      return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
    });
    serviceDescHtml = buildMergedGroups(sortedForGroups, sourceQuotes, quote).map(({ label: renoType, items }) => {
      const sortedItems = [...items].sort((a, b) => {
        const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
        const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
        return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
      });
      const subGrouped = {};
      sortedItems.forEach(s => {
        const key = s.service_type || s.category || 'Services';
        if (!subGrouped[key]) subGrouped[key] = [];
        subGrouped[key].push(s);
      });
      const innerHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(subGrouped)])]
        .filter(key => subGrouped[key])
        .map(scope => `<div style="font-weight:700;font-size:11px;margin:8px 0 3px 0;text-transform:uppercase;">${scope}</div><ul style="margin:0 0 8px 0;padding-left:18px;list-style-type:disc;">${subGrouped[scope].map(s => `<li style="margin-bottom:2px;font-size:10px;">${serviceQtyPrefix(s)}${formatDescForHTML(getDesc(s)) || s.line_item_name}</li>`).join('')}</ul>`)
        .join('');
      return `<div style="font-weight:800;font-size:12px;margin:12px 0 4px 0;padding:4px 8px;background:#f0f0f0;border-left:4px solid #F26522;">${renoType.toUpperCase()}</div>${innerHtml}`;
    }).join('');
  } else {
    // A quote with more than one renovation section prints one band per section.
    const tradeBulletsHtml = (items) => {
      const byTrade = {};
      items.forEach(s => {
        const key = s.service_type || s.category || 'Services';
        if (!byTrade[key]) byTrade[key] = [];
        byTrade[key].push(s);
      });
      return Object.keys(byTrade).map(scope => `<div style="font-weight:700;font-size:11px;margin:8px 0 3px 0;text-transform:uppercase;">${scope}</div><ul style="margin:0 0 8px 0;padding-left:18px;list-style-type:disc;">${byTrade[scope].map(s => `<li style="margin-bottom:2px;font-size:10px;">${serviceQtyPrefix(s)}${formatDescForHTML(getDesc(s)) || s.line_item_name}</li>`).join('')}</ul>`).join('');
    };
    const secGroups = sectionGroups(validServices);
    serviceDescHtml = secGroups.length
      ? secGroups.map(g => sectionBandHtml(g.label) + tradeBulletsHtml(g.items)).join('')
      : tradeBulletsHtml(validServices);
  }

  // Material rows for page 3 (merged quotes group by renovation type)
  let materialRowsHtml;
  if (isMergedAlberta && validMaterials.some(m => m.source_quote_id || m.source_renovation_type)) {
    materialRowsHtml = buildMergedGroups(validMaterials, sourceQuotes, quote).map(({ label: renoType, items }) =>
      `<tr><td colspan="4" style="background:#f0f0f0;font-weight:bold;border-left:3px solid #F26522;padding-left:6px;">${renoType}</td></tr>` +
      items.map((m, i) => {
        const qty = m.quantity || 1;
        const allowance = m.material_allowance || 0;
        return `<tr style="background:${i%2===0?'white':'#fafafa'}">
          
          <td style="border:1px solid #999;padding:3px 5px;font-family:monospace;font-size:10px;">${m.sku||''}</td>
          <td style="border:1px solid #999;padding:3px 5px;">${m.material}</td>
          <td style="border:1px solid #999;padding:3px 5px;">${m.description||''}</td>
          <td style="border:1px solid #999;padding:3px 5px;text-align:right;">${formatCurrency((m.unit_price || 0) > 0 ? (m.unit_price || 0) * qty : allowance * qty)}</td>
        </tr>`;
      }).join('')
    ).join('');
  } else {
    const materialRowHtml = (m) => {
      const qty = m.quantity || 1;
      const allowance = m.material_allowance || 0;
      return `<tr>
        <td style="border:1px solid #999;padding:3px 5px;font-family:monospace;font-size:10px;">${m.sku||''}</td>
        <td style="border:1px solid #999;padding:3px 5px;">${m.material}</td>
        <td style="border:1px solid #999;padding:3px 5px;">${m.description||''}</td>
        <td style="border:1px solid #999;padding:3px 5px;text-align:right;">${formatCurrency((m.unit_price || 0) > 0 ? (m.unit_price || 0) * qty : allowance * qty)}</td>
      </tr>`;
    };
    materialRowsHtml = sectionedRows(validMaterials, materialRowHtml, (label) => sectionRowHtml(label, 4));
  }

  const hdHeader = () => `
    <table style="width:100%;border-collapse:collapse;margin-bottom:10px;">
      <tr>
        <td style="width:120px;vertical-align:top;">
          <div style="border:2px solid #000;padding:5px;text-align:center;">
            <img src="${logoUrl}" alt="Home Depot Home Services" style="height:48px;max-width:110px;object-fit:contain;"/>
          </div>
        </td>
        <td style="text-align:center;vertical-align:middle;padding:0 16px;">
          <div style="font-size:15px;font-weight:800;line-height:1.3;">Home Depot of Canada Inc.</div>
          <div style="font-size:9px;color:#555;margin:3px 0 6px 0;">400-1 Concorde Gate | Toronto, Ontario M3C 4H9 | Phone: 1-800-628-0525</div>
          <div style="font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;">Proposal and Agreement for Home Services</div>
        </td>
        <td style="width:120px;"></td>
      </tr>
    </table>`;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset='utf-8'>
<title>Alberta — Home Services Proposal and Agreement</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; margin: 0; background: #fff; color: #111; }
  .page { width: 100%; max-width: 850px; margin: 0 auto; background: #fff; border: 1px solid #000; padding: 16px 20px; box-sizing: border-box; }
  .page + .page { page-break-before: always; }
  table { border-collapse: collapse; }
  .fg td { border: 1px solid #999; padding: 4px 6px; vertical-align: top; font-size: 10px; }
  .fg td.lbl { background: #f0f0f0; font-weight: 700; font-size: 9px; width: 120px; }
  .desc-box { border: 1px solid #999; min-height: 100px; padding: 6px; font-size: 10px; }
  .totals-box { border: 1px solid #999; padding: 4px 8px; font-size: 11px; }
  .totals-row { display: flex; justify-content: space-between; padding: 3px 0; border-bottom: 1px solid #eee; }
  .totals-row:last-child { border-bottom: none; }
  .sig-line { display: inline-block; border-bottom: 1px solid #000; min-width: 200px; height: 14px; }
  .footer-note { text-align: center; font-size: 9px; font-weight: 800; margin-top: 12px; }
  .terms-h { font-weight: 800; font-size: 11px; margin: 10px 0 4px 0; }
  .terms-p { font-size: 10px; line-height: 1.5; margin: 4px 0; text-align: justify; }
  @media print { @page { size: letter; margin: 0.4in; } }
</style>
</head>
<body>

<!-- PAGE 1 -->
<div class="page">
  ${hdHeader()}
  <div style="text-align:right;font-size:9px;margin-bottom:6px;">Page 1 of 4 &nbsp;&nbsp; <strong>Alberta Prepaid Contractor's License #351990</strong></div>

  <!-- Customer Info grid -->
  <table class="fg" style="width:100%;margin-bottom:6px;">
    <tr>
      <td class="lbl">CUSTOMER NAME (Mr., Mrs., Miss, Ms.)</td>
      <td colspan="3">${quote.customer_name || ''}</td>
      <td class="lbl">INSTALLATION ADDRESS</td>
      <td colspan="3">${streetAddr}</td>
    </tr>
    <tr>
      <td class="lbl">CITY</td><td>${city}</td>
      <td class="lbl">PROVINCE</td><td>${province}</td>
      <td class="lbl">POSTAL CODE</td><td>${postal}</td>
      <td class="lbl">DATE</td><td>${quoteDate}</td>
    </tr>
    <tr>
      <td class="lbl">DAY PHONE</td><td>${quote.customer_phone || ''}</td>
      <td class="lbl">EMAIL</td><td colspan="5">${quote.customer_email || ''}</td>
    </tr>
    <tr>
      <td class="lbl">SERVICE PROVIDER REPRESENTATIVE</td>
      <td>${quote.sales_rep_name || ''}</td>
      <td class="lbl">SERVICE PROVIDER NAME</td>
      <td colspan="2">Tri Coast Renovations</td>
      <td class="lbl">PHONE NO.</td>
      <td colspan="2">O: 1-888-510-7366${quote.sales_rep_phone ? ' C: ' + quote.sales_rep_phone : ''}</td>
    </tr>
    <tr>
      <td class="lbl">SERVICE PROVIDER ADDRESS</td>
      <td colspan="5">4 Abacus Rd, Brampton, Ontario L6T 5J6</td>
      <td class="lbl">FAX NO.</td><td></td>
    </tr>
    <tr>
      <td class="lbl">STORE</td>
      <td colspan="7">${quote.store_name || ''}${quote.store_number ? ' #' + quote.store_number : ''}</td>
    </tr>
  </table>

  <!-- Description of products/services -->
  <div style="font-weight:700;font-size:10px;margin-bottom:4px;">DETAILED DESCRIPTION OF PRODUCTS PURCHASED AND SERVICES TO BE PERFORMED (Continue on page 3 where needed)</div>
  <div class="desc-box">${serviceDescHtml}${quote.notes ? `<div style="margin-top:8px;border-top:1px solid #ddd;padding-top:6px;"><strong>Notes:</strong><br/>${quote.notes.replace(/\n/g,'<br/>')}</div>` : ''}</div>

  <!-- Dates + Totals -->
  <table style="width:100%;margin-top:8px;border-collapse:collapse;">
    <tr>
      <td style="width:45%;vertical-align:top;padding-right:10px;border:1px solid #999;padding:8px;">
        <div style="font-size:10px;margin-bottom:6px;">Price quoted will be valid for a period of <strong>30 days</strong> from the proposal date of this contract.</div>
        <div style="font-size:10px;font-style:italic;"><strong>Note:</strong> The Commencement Date and Completion Date are estimates only and are dependent upon all preconditions being met.</div>
      </td>
      <td style="width:25%;vertical-align:top;border:1px solid #999;padding:6px;">
        <div style="font-weight:700;font-size:10px;border-bottom:1px solid #ccc;padding-bottom:4px;margin-bottom:6px;">COMMENCEMENT DATE</div>
        <div style="font-size:10px;margin-bottom:12px;">${commencementDate}</div>
        <div style="font-weight:700;font-size:10px;border-bottom:1px solid #ccc;padding-bottom:4px;margin-bottom:6px;">COMPLETION DATE</div>
        <div style="font-size:10px;margin-bottom:12px;">&nbsp;</div>
        <div style="font-weight:700;font-size:10px;border-bottom:1px solid #ccc;padding-bottom:4px;margin-bottom:4px;">DELIVERY DATE</div>
        <div style="font-size:10px;">&nbsp;</div>
      </td>
      <td style="width:30%;vertical-align:top;border:1px solid #999;padding:0;">
        <div class="totals-box">
          ${renovationTotalsHtml({ services: validServices, materials: validMaterials, quote: { ...quote, subtotal }, fontSize: 10, money: formatCurrency })}
          <div class="totals-row"><span>PRODUCTS AND SERVICES</span><span>${formatCurrency(subtotal)}</span></div>
          <div class="totals-row"><span>PROMO DISCOUNT</span><span>—</span></div>
          <div class="totals-row"><span>SUBTOTAL</span><span>${formatCurrency(subtotal)}</span></div>
          <div class="totals-row"><span>GST/TPS (5%)</span><span>${formatCurrency(taxAmount)}</span></div>
          <div class="totals-row"><span>PST/TVQ</span><span>—</span></div>
          <div class="totals-row"><span>HST</span><span>—</span></div>
          <div class="totals-row" style="font-weight:800;font-size:12px;border-top:2px solid #000;margin-top:4px;padding-top:4px;"><span>TOTAL PAYABLE</span><span>${formatCurrency(total)}</span></div>
        </div>
      </td>
    </tr>
  </table>

  <!-- Payment schedule -->
  <table style="width:100%;border-collapse:collapse;margin-top:6px;">
    <tr>
      <td style="border:1px solid #999;padding:5px;width:33%;vertical-align:top;">
        <div style="font-size:9px;font-weight:700;margin-bottom:4px;">Paid upon signing</div>
        <div style="font-size:12px;font-weight:600;">${formatCurrency(deposit)}</div>
      </td>
      <td style="border:1px solid #999;padding:5px;width:33%;vertical-align:top;border-left:none;">
        <div style="font-size:9px;font-weight:700;margin-bottom:4px;">Paid upon delivery</div>
        <div style="font-size:12px;font-weight:600;">${formatCurrency(payment1)}</div>
      </td>
      <td style="border:1px solid #999;padding:5px;width:34%;vertical-align:top;border-left:none;">
        <div style="font-size:9px;font-weight:700;margin-bottom:4px;">Paid upon completion</div>
        <div style="font-size:12px;font-weight:600;">${formatCurrency(payment2)}</div>
      </td>
    </tr>
  </table>
  <div style="font-size:9px;margin-top:5px;border:1px solid #999;padding:5px;">Full payment of the TOTAL PAYABLE PRICE is due upon completion of the Installation. For certain Installations, Customer is required to pay a deposit in the amount stipulated above.</div>

  <!-- SEE REVERSE notice -->
  <div style="text-align:center;font-weight:800;font-size:12px;border:2px solid #000;padding:6px;margin-top:6px;">SEE REVERSE OF CONTRACT FOR YOUR RIGHT TO CANCEL</div>

  <!-- Signatures -->
  <table style="width:100%;border-collapse:collapse;margin-top:10px;">
    <tr>
      <td style="width:50%;vertical-align:top;padding-right:10px;font-size:10px;">
        <strong>Customer's Signature:</strong> By agreeing to the terms and conditions You agree that You have read and accepted the terms and conditions at the bottom of this agreement. You also agree that You and the provider have certain rights against each other as reflected in the bottom of this agreement.<br/><br/>
        <span>&#9744; I agree to the terms and conditions</span>
      </td>
      <td style="width:50%;vertical-align:top;font-size:10px;">
        <strong>Seller's Signature:</strong> (by an Authorized Contractor, as a representative or agent of the Service Provider, and authorized to sign on behalf of Home Depot)
      </td>
    </tr>
  </table>
  <table class="fg" style="width:100%;margin-top:8px;">
    <tr>
      <td class="lbl" style="width:18%;">BUYERS SIGNATURE</td>
      <td style="width:32%;">
        ${customerSig ? `<img src='${customerSig}' style='max-height:36px;max-width:180px;display:inline-block;vertical-align:middle;background:white;border-bottom:1px solid #000;' alt='Customer Signature'/>` : '<span class="sig-line"></span>'}
      </td>
      <td class="lbl" style="width:14%;">DATE SIGNED</td>
      <td style="width:20%;">${customerSigDate || ''}</td>
      <td class="lbl" style="width:8%;">ADDRESS SIGNED</td>
      <td>${address}</td>
    </tr>
    <tr>
      <td class="lbl">SERVICE PROVIDER'S AUTHORIZED SIGNATURE</td>
      <td>
        ${repSig ? `<img src='${repSig}' style='max-height:36px;max-width:180px;display:inline-block;vertical-align:middle;background:white;border-bottom:1px solid #000;' alt='Rep Signature'/>` : '<span class="sig-line"></span>'}
      </td>
      <td class="lbl">DATE SIGNED</td>
      <td>${repSigDate || ''}</td>
      <td class="lbl">ADDRESS SIGNED</td>
      <td>4 Abacus Rd, Brampton, ON</td>
    </tr>
  </table>
</div>

<!-- PAGE 2 — Terms and Conditions -->
<div class="page">
  ${hdHeader()}
  <div style="text-align:right;font-size:9px;margin-bottom:6px;">Page 2 of 4 &nbsp;&nbsp; <strong>Alberta Prepaid Contractor's License #351990</strong></div>
  <div style="font-size:10px;text-align:center;font-style:italic;margin-bottom:10px;">This contract is not considered to be valid without the signature of a SERVICE PROVIDER'S representative. By signing this contract, the authorized contractor of Home Depot acknowledges that all work to be performed will be in accordance with all federal, provincial and local codes.</div>

  <div style="text-align:center;font-weight:800;font-size:13px;margin:10px 0;">TERMS AND CONDITIONS</div>

  <div class="terms-h">Buyer's Right to Cancel</div>
  <p class="terms-p" style="font-size:12px;">You may cancel this contract from the day You enter into the contract until <strong>10 days</strong> after you receive a copy of the contract. You do not need a reason to cancel.</p>
  <p class="terms-p">If you do not receive the goods or services within 30 days of the date stated in the contract, you may cancel this contract within one year of the contract date. You lose that right if you accept delivery after the 30 days. There are other grounds for extended cancellation. For more information, you may contact your provincial/territorial consumer affairs office.</p>
  <p class="terms-p">If you cancel this contract, the seller has 15 days to refund your money and any trade-in, or the cash value of the trade-in. You must then return the goods.</p>
  <p class="terms-p">To cancel, you must give notice of cancellation at the address in this contract. You must give notice of cancellation by a method that will allow you to prove that you gave notice, including registered mail, fax or by personal delivery.</p>
  <p class="terms-p">You may cancel this contract by sending an email to "<strong>customercare_canada@homedepot.com</strong>" and including your full name, the contact phone # used to initiate this contract as well as your address as identified on this contract. A representative will contact you if any additional information is required or to arrange for the return of any material.</p>

  <div class="terms-h">Returns</div>
  <p class="terms-p">Special order returns are subject to a 15% restocking charge. Custom made products such as cabinetry, countertops, flooring, roofing, windows, doors and window treatments are non-returnable and their purchase price cannot be refunded. A copy of this Proposal and Agreement must be presented to Home Depot at the time of any and all returns.</p>

  <div class="terms-h">Mediation</div>
  <p class="terms-p">If Your transaction is valued over $10,000.00, You agree before taking legal action to participate in non-binding mediation using a professional mediation service acceptable to You and Home Depot. Mediation should take about half a day. Home Depot will pay for the service.</p>

  <div class="terms-h">Entire Agreement and Governing Law</div>
  <p class="terms-p">"You" means the customer set forth on this Proposal and Agreement for Installation and any attached or incorporated documents (collectively, the "Agreement"). You authorize Home Depot or its agents: 1) to arrange for an independent contractor, licensed where required by law (the "Service Provider") to provide the installation of goods and services specified in this Agreement (the "Installation"); 2) to inspect the Installation and 3) to pay the balance due, if any, to the Service Provider when the installation is complete, from monies paid by You to Home Depot.</p>

  <div class="terms-h">Authorization</div>
  <p class="terms-p">Once signed by you, this Agreement constitutes the entire agreement, for the purchase of the goods and services listed therein. Once You and Home Depot have signed the Agreement, no changes or modifications of any term and or condition contained herein or on Customer's purchase order shall be valid or binding on either party unless made in conformity with this Agreement.</p>
</div>

<!-- PAGE 3 — Detailed products / materials -->
<div class="page">
  ${hdHeader()}
  <div style="text-align:right;font-size:9px;margin-bottom:6px;">Page 3 of 4 &nbsp;&nbsp; <strong>Alberta Prepaid Contractor's License #351990</strong></div>

  <table class="fg" style="width:100%;margin-bottom:10px;">
    <tr>
      <td class="lbl">CUSTOMER NAME (Mr., Mrs., Miss, Ms.)</td>
      <td colspan="2">${quote.customer_name || ''}</td>
      <td class="lbl">BILLING ADDRESS</td>
      <td colspan="2">${streetAddr}</td>
      <td class="lbl">CITY</td>
      <td>${city}</td>
    </tr>
    <tr>
      <td class="lbl">PROVINCE</td><td>${province}</td>
      <td class="lbl">POSTAL CODE</td><td colspan="5">${postal}</td>
    </tr>
  </table>

  <div style="font-weight:700;font-size:10px;margin-bottom:6px;">DETAILED DESCRIPTION OF PRODUCTS AND SERVICES TO BE PROVIDED:</div>
  <table style="width:100%;border-collapse:collapse;margin-bottom:10px;">
    <tr style="background:#222;color:#fff;">
      
      <th style="border:1px solid #999;padding:5px 6px;font-size:10px;width:100px;">SKU / MODEL #</th>
      <th style="border:1px solid #999;padding:5px 6px;font-size:10px;width:130px;">STYLE</th>
      <th style="border:1px solid #999;padding:5px 6px;font-size:10px;">COLOUR &amp; DESCRIPTION</th>
      <th style="border:1px solid #999;padding:5px 6px;font-size:10px;width:100px;text-align:right;">AMOUNT $</th>
    </tr>
    ${materialRowsHtml || Array(10).fill(0).map(() => `<tr><td style="border:1px solid #eee;padding:10px;">&nbsp;</td><td style="border:1px solid #eee;">&nbsp;</td><td style="border:1px solid #eee;">&nbsp;</td><td style="border:1px solid #eee;">&nbsp;</td></tr>`).join('')}
  </table>

  <div style="border:1px solid #999;padding:6px;min-height:60px;margin-bottom:10px;font-size:10px;">
    <strong>DESCRIPTION OF SECURITY UNDER CREDIT AGREEMENT(S) RELATED TO THIS AGREEMENT.</strong> If Home Depot arranged credit for You related to this Agreement, please include a description of the subject matter of any security interest under that credit agreement here:
  </div>

  <div style="font-size:9px;margin-top:12px;">Customer's Initials: By initialing this page, you agree that you have read and accepted all the Terms and Conditions on pages 1 through 4 of this agreement. You also agree that you and the Service Provider have certain rights against each other as reflected in these terms and conditions.</div>
  <table style="width:100%;border-collapse:collapse;margin-top:6px;">
    <tr>
      <td style="border-bottom:1px solid #000;width:60%;">&nbsp;</td>
      <td style="width:20%;padding:0 8px;font-size:9px;font-weight:700;">INITIALS</td>
      <td style="border-bottom:1px solid #000;font-size:9px;font-weight:700;">DATE</td>
    </tr>
  </table>
</div>

<!-- PAGE 4 — Installation Info & responsibilities -->
<div class="page">
  ${hdHeader()}
  <div style="text-align:right;font-size:9px;margin-bottom:6px;">Page 4 of 4 &nbsp;&nbsp; <strong>Alberta Prepaid Contractor's License #351990</strong></div>

  <div class="terms-h">Installation Information</div>
  <p class="terms-p">You acknowledge that Home Depot will not install the goods listed in this Agreement, but will arrange for the Installation to be performed by the Service Provider. The Installation is limited to the description of work in this Agreement. It does not include any changes to Your electrical, gas, or plumbing systems unless specifically noted. Home Depot does not provide, or arrange for, any architectural or engineering services, nor provide or arrange for structural changes to any dwelling. You understand that the expected delivery date in this Agreement is an approximate date and is subject to change. Home Depot and the Service Provider are not responsible for any delays in the Installation caused by unavailability of materials, manufacturer's delay, the funding of any home improvement loans, changes or alterations in the work requested by You or required by applicable law, or resulting from incorrect information or measurements supplied by You, Your failure to do those things required of You under this Agreement, Your acts of negligence, acts of God, weather, fire, strikes, war, governmental regulations or any causes beyond the control of Home Depot or the Service Provider. If You have claims against Home Depot or Service Provider for problems or defects arising out of this Agreement or the Installation, You agree to give Home Depot written notice within ten (10) days of their first occurrence or Your first being aware of such problem or defect.</p>

  <div class="terms-h">Your Responsibilities</div>
  <p class="terms-p">You agree to pay Home Depot for the Installation according to the terms of the order. If Your property is subject to any covenants and/or other restrictions that may affect the Installation, You agree to let Home Depot know about them before the Installation. You agree to give the Service Provider access to work areas during working hours and to make drinking water and sanitary facilities available to the Service Provider or pay the rental costs. You agree to provide power to, and, as applicable, climate control in, work areas. You agree not to allow unattended minors or any persons under eighteen years of age on Your property or in or near work areas while the Service Provider is present. Pets must be kept under control and away from work areas. Permits posted by the Service Provider must be displayed at all times. You agree not to ask Home Depot or the Service Provider to perform work without a permit, if one is required. You agree that if You or anyone You control interferes with or delays the Installation, You may be subject to storage fees or other resulting charges. You agree any claims against Home Depot or the Service Provider for problems or defects regarding the Installation must be made to Home Depot in writing within ten (10) days of the date You first became aware of them. You agree not to assign or transfer this Agreement. You assume the risk and the full liability of assisting Home Depot or the Service Provider with any work You performed in connection with the delivery of materials or with the Installation.</p>

  <div class="terms-h">Responsibilities of Service Provider</div>
  <p class="terms-p">The Service Provider will complete the Installation in a workmanlike manner and in accordance with all applicable laws, codes and ordinances. However, the Service Provider is under no obligation to begin or complete the Installation if it cannot be performed in accordance with applicable laws, codes or ordinances. The Service Provider may, at Your request, perform additional work to comply with applicable laws, codes and ordinances, subject to Your and Home Depot's prior written approval and for an additional fee to be paid to Home Depot. You agree that Home Depot has no responsibility for any injuries or damages caused to You, directly or indirectly by the Service Provider or the Installation. The manufacturer of the goods is responsible for problems with the goods themselves. The Service Provider's responsibility is limited to the Installation warranty described below. Home Depot will help You with any claims You may have against the Service Provider.</p>

  <div class="terms-h">Construction or Mechanic's Liens</div>
  <p class="terms-p">If You make all payments as required under this Agreement, no lien or other security interest will be placed against Your property by Home Depot. If a security interest is placed on Your property by another party, it creates a mortgage, lien or other claim against Your property to secure payment and may cause a loss of Your property if You fail to pay. In such a case, You may want to consult a lawyer about Your rights to discharge any security interest.</p>

  <div class="terms-h">Changes</div>
  <p class="terms-p">Any changes to the Installation's original scope will require You, Home Depot and the Service Provider to first sign a Change Order that will become part of this Agreement. Any Change Order must (i) be clear in its scope; (ii) specify any additional payment(s) You will have to make; and (iii) specify any change in the anticipated finish date. Hidden conditions that could not have been reasonably determined at time of inspection at Your property, or conditions differing from what You represented, may entitle Home Depot to discontinue the Installation without further obligation to You or ask for a Change Order.</p>

  <div class="terms-h">Warranty and Handling</div>
  <p class="terms-p">Home Depot warrants the workmanship of the Installation for one year from its completion date. Home Depot will repair at no charge to You, any defects due to faulty workmanship appearing during the one year period. Home Depot's warranty does not cover damage caused by improper use, improper cleaning, abuse or neglect. Products and materials are covered exclusively by the manufacturer's warranty, if any. Home Depot will help You with warranty claims against manufacturers. These are the only warranties provided by Home Depot and the Service Provider. Any others, either expressly stated or implied, are not valid.</p>

  <div class="terms-h">Finance Charges</div>
  <p class="terms-p">*Payment is for labour and services rendered. Any interest payments or other finance charges are determined by Customer's separate cardholder or loan agreement, to which Home Depot is NOT a party. Please do not pay cash to service provider's representative, payments can be made in store once contract is created. Cheques are accepted and should be made payable to Home Depot.</p>

  <div class="terms-h">Costs and Expenses</div>
  <p class="terms-p">If Home Depot incurs any costs or expenses to enforce any of its rights under this Agreement or to collect any amounts due, You agree to reimburse Home Depot for all such costs and expenses, including legal fees on a substantial indemnity basis.</p>

  <div class="terms-h">Taxes</div>
  <p class="terms-p">The Goods and Services tax rate charged herein is based on information You provided to Home Depot. Should such information change, You shall reimburse Home Depot for any additional taxes due to the appropriate governmental authority due to the aforementioned change.</p>

  <div class="footer-note" style="margin-top:16px;">Alberta Prepaid Contractor's License #351990</div>
</div>

${signatureData ? `
<div style='page-break-before:always; padding:40px 50px; font-family:Arial,Helvetica,sans-serif; box-sizing:border-box;'>
  <div style='text-align:center; margin-bottom:20px;'><img src='${logoUrl}' alt='Logo' style='height:50px;'/></div>
  <div style='text-align:center; font-size:16px; font-weight:bold; margin-bottom:6px;'>CUSTOMER SIGNATURE PAGE</div>
  <div style='text-align:center; font-size:10px; color:#555; margin-bottom:30px;'>This agreement has been signed by the customer.</div>
  <table style='width:100%; border-collapse:collapse; margin-bottom:30px; font-size:11px;'>
    <tr><td style='padding:6px 10px; border:1px solid #ccc; background:#f5f5f5; font-weight:bold; width:30%;'>Customer Name</td><td style='padding:6px 10px; border:1px solid #ccc;'>${quote.customer_name || ''}</td></tr>
    <tr><td style='padding:6px 10px; border:1px solid #ccc; background:#f5f5f5; font-weight:bold;'>Installation Address</td><td style='padding:6px 10px; border:1px solid #ccc;'>${quote.customer_address || ''}</td></tr>
    <tr><td style='padding:6px 10px; border:1px solid #ccc; background:#f5f5f5; font-weight:bold;'>Quote / Contract No.</td><td style='padding:6px 10px; border:1px solid #ccc;'>${quote.quote_number || ''}</td></tr>
    <tr><td style='padding:6px 10px; border:1px solid #ccc; background:#f5f5f5; font-weight:bold;'>Total Amount</td><td style='padding:6px 10px; border:1px solid #ccc;'>${formatCurrency(total)}</td></tr>
    <tr><td style='padding:6px 10px; border:1px solid #ccc; background:#f5f5f5; font-weight:bold;'>Date Signed</td><td style='padding:6px 10px; border:1px solid #ccc;'>${signatureData.dateSigned || ''}</td></tr>
  </table>
  <div style='margin-bottom:8px; font-size:11px; font-weight:bold;'>CUSTOMER SIGNATURE</div>
  <div style='border:2px solid #16a34a; border-radius:6px; padding:16px; background:#f0fdf4; display:inline-block;'>
    <img src='${signatureData.signatureDataUrl}' alt='Customer Signature' style='max-height:100px; max-width:600px; display:block; background:white;'/>
  </div>
  <div style='margin-top:24px; font-size:10px; color:#555; border-top:1px solid #ddd; padding-top:16px; line-height:1.5;'>
    By signing above, the customer confirms they have read, understood, and agreed to all terms and conditions set out in this Proposal and Agreement for Home Services (Alberta).
  </div>
</div>` : ''}

</body>
</html>`;
};

// British Columbia — Home Depot "Installation Services Proposal and Agreement" form.
// Used for the British Columbia pricing region (Vancouver Mainland, Victoria, Kelowna).
// BC charges GST (5%) + PST (7%); the consumer cancellation rights follow the
// Business Practices and Consumer Protection Act (page 6 notice).
export const buildBCContractHTML = (quote, services, materials, signatureData = null, sourceQuotes = []) => {
  const validMaterials = materials.filter(m => m.material);
  const validServices = services.filter(s => s.line_item_name && !s.is_optional);

  const subtotal = quote.subtotal || 0;
  const taxAmount = quote.tax_amount || 0;
  const total = quote.total || 0;
  const payment1 = total * 0.40; // on signing
  const payment2 = total * 0.40; // at start
  const payment3 = total * 0.20; // on completion

  // BC tax breakdown — GST 5% + PST 7% (12% combined). Derive PST so the two
  // lines always sum exactly to the stored combined tax amount.
  const gstAmount = Math.round(subtotal * 0.05 * 100) / 100;
  const pstAmount = Math.max(0, Math.round(((taxAmount || subtotal * 0.12) - gstAmount) * 100) / 100);

  const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/1ee799ab9_image.png';

  const today = new Date();
  const dateStr = today.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
  const quoteDate = quote.quote_date ? new Date(quote.quote_date).toLocaleDateString('en-CA') : dateStr;

  const address = quote.customer_address || '';
  // customer_address holds the street; city and postal come from their own
  // fields (customer_city / customer_postal_code). Province is always BC on this
  // BC contract. A legacy full-address string in customer_address is split as a
  // fallback when the dedicated fields are empty.
  const legacyParts = address.split(',').map(p => p.trim()).filter(Boolean);
  const isLegacyFull = legacyParts.length >= 3;
  const streetAddr = isLegacyFull ? legacyParts[0] : address;
  const legacyCity = isLegacyFull ? legacyParts[1] : '';
  const legacyPostal = isLegacyFull ? (legacyParts[3] || '') : '';
  const city = quote.customer_city || legacyCity || '';
  const province = 'BC';
  const postal = quote.customer_postal_code || legacyPostal || '';

  const customerSig = signatureData?.signatureDataUrl || quote.customer_signature || '';
  const customerSigDate = signatureData?.dateSigned || quote.customer_signature_date || '';
  const repSig = quote.rep_signature || '';
  const repSigDate = quote.rep_signature_date || '';

  const getDesc = (s) => s.scope_description || s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name || '';
  const formatDescForHTML = (desc) => {
    if (!desc) return '';
    const lines = desc.split('\n');
    const hasBullets = lines.some(line => line.trim().startsWith('-') || line.trim().startsWith('•'));
    if (hasBullets) {
      const bulletItems = lines.filter(line => line.trim().startsWith('-') || line.trim().startsWith('•')).map(line => line.replace(/^[-•]\s*/, '').trim());
      return `<ul style="margin:3px 0 3px 16px;padding:0;list-style-type:disc;">${bulletItems.map(item => `<li style="margin-bottom:2px;font-size:10px;">${item}</li>`).join('')}</ul>`;
    }
    return desc.replace(/\n/g, '<br/>');
  };

  // Scope of work — description of services to be performed (merged quotes group by renovation type)
  const isMergedBC = sourceQuotes && sourceQuotes.length > 0;
  let scopeRowsHtml;
  if (isMergedBC) {
    scopeRowsHtml = buildMergedGroups(validServices, sourceQuotes, quote).map(({ label: renoType, items }) =>
      `<tr><td style="background:#f0f0f0;font-weight:800;font-size:11px;border-left:3px solid #F26522;padding-left:6px;">${renoType.toUpperCase()}</td></tr>` +
      items.map(s => {
        const d = getDesc(s);
        const label = d && d !== s.line_item_name ? formatDescForHTML(d) : s.line_item_name;
        return `<tr><td style="border:1px solid #999;padding:4px 6px;font-size:10px;">${serviceQtyPrefix(s)}${label}</td></tr>`;
      }).join('')
    ).join('');
  } else {
    const scopeRowHtml = (s) => {
      const d = getDesc(s);
      const label = d && d !== s.line_item_name ? formatDescForHTML(d) : s.line_item_name;
      return `<tr><td style="border:1px solid #999;padding:4px 6px;font-size:10px;">${serviceQtyPrefix(s)}${label}</td></tr>`;
    };
    scopeRowsHtml = sectionedRows(validServices, scopeRowHtml, (label) => sectionRowHtml(label, 1));
  }

  // List of purchased products (materials) — merged quotes group by renovation type
  let materialRowsHtml;
  if (isMergedBC && validMaterials.some(m => m.source_quote_id || m.source_renovation_type)) {
    materialRowsHtml = buildMergedGroups(validMaterials, sourceQuotes, quote).map(({ label: renoType, items }) =>
      `<tr><td colspan="3" style="background:#f0f0f0;font-weight:800;font-size:11px;border-left:3px solid #F26522;padding-left:6px;">${renoType.toUpperCase()}</td></tr>` +
      items.map((m, i) => {
        const qty = m.quantity || 1;
        const unitPrice = m.unit_price || 0;
        const allowance = m.material_allowance || 0;
        const priceValue = unitPrice > 0 ? unitPrice * qty : allowance * qty;
        return `<tr style="background:${i % 2 === 0 ? 'white' : '#fafafa'}">
          <td style="border:1px solid #999;padding:3px 5px;font-family:monospace;font-size:10px;">${m.sku || ''}</td>
          <td style="border:1px solid #999;padding:3px 5px;font-size:10px;">${m.material}${m.description ? '<br/><span style="color:#666;font-size:9px;">' + m.description + '</span>' : ''}</td>
          <td style="border:1px solid #999;padding:3px 5px;text-align:right;font-size:10px;">${formatCurrency(priceValue)}</td>
        </tr>`;
      }).join('')
    ).join('');
  } else {
    const materialRowHtml = (m) => {
      const qty = m.quantity || 1;
      const unitPrice = m.unit_price || 0;
      const allowance = m.material_allowance || 0;
      const priceValue = unitPrice > 0 ? unitPrice * qty : allowance * qty;
      return `<tr>
        <td style="border:1px solid #999;padding:3px 5px;font-family:monospace;font-size:10px;">${m.sku || ''}</td>
        <td style="border:1px solid #999;padding:3px 5px;font-size:10px;">${m.material}${m.description ? '<br/><span style="color:#666;font-size:9px;">' + m.description + '</span>' : ''}</td>
        <td style="border:1px solid #999;padding:3px 5px;text-align:right;font-size:10px;">${formatCurrency(priceValue)}</td>
      </tr>`;
    };
    materialRowsHtml = sectionedRows(validMaterials, materialRowHtml, (label) => sectionRowHtml(label, 3));
  }

  const hdHeader = (pageLabel) => `
    <table style="width:100%;border-collapse:collapse;margin-bottom:10px;">
      <tr>
        <td style="width:120px;vertical-align:top;">
          <div style="border:2px solid #000;padding:5px;text-align:center;">
            <img src="${logoUrl}" alt="Home Depot Home Services" style="height:48px;max-width:110px;object-fit:contain;"/>
          </div>
        </td>
        <td style="text-align:center;vertical-align:middle;padding:0 16px;">
          <div style="font-size:15px;font-weight:800;line-height:1.3;">Home Depot of Canada Inc.</div>
          <div style="font-size:9px;color:#555;margin:3px 0 6px 0;">400-1 Concorde Gate | Toronto, Ontario M3C 4H9 | Customer Inquiries: 1-800-628-0525</div>
          <div style="font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;">Installation Services Proposal and Agreement</div>
        </td>
        <td style="width:120px;"></td>
      </tr>
    </table>
    <div style="text-align:right;font-size:9px;margin-bottom:6px;">${pageLabel} &nbsp;&nbsp; <strong>British Columbia</strong></div>`;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset='utf-8'>
<title>British Columbia — Installation Services Proposal and Agreement</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; margin: 0; background: #fff; color: #111; }
  .page { width: 100%; max-width: 850px; margin: 0 auto; background: #fff; border: 1px solid #000; padding: 16px 20px; box-sizing: border-box; }
  .page + .page { page-break-before: always; }
  table { border-collapse: collapse; }
  .fg td { border: 1px solid #999; padding: 4px 6px; vertical-align: top; font-size: 10px; }
  .fg td.lbl { background: #f0f0f0; font-weight: 700; font-size: 9px; width: 150px; }
  .sec-h { font-weight: 800; font-size: 11px; margin: 12px 0 5px 0; text-transform: uppercase; }
  .terms-h { font-weight: 800; font-size: 11px; margin: 10px 0 4px 0; }
  .terms-p { font-size: 10px; line-height: 1.5; margin: 4px 0; text-align: justify; }
  .sig-line { display: inline-block; border-bottom: 1px solid #000; min-width: 200px; height: 14px; }
  .notice { text-align: center; font-weight: 800; font-size: 11px; border: 2px solid #000; padding: 6px; margin: 8px 0; }
  @media print { @page { size: letter; margin: 0.4in; } }
</style>
</head>
<body>

<!-- PAGE 1 — Service Provider + Customer + Price & Schedule -->
<div class="page">
  ${hdHeader('Page 1 of 6')}
  <div class="notice">SEE "BRITISH COLUMBIA CONSUMER'S RIGHT TO CANCEL" NOTICE ON PAGE 6 OF THIS AGREEMENT</div>

  <div class="sec-h">Service Provider</div>
  <table class="fg" style="width:100%;margin-bottom:8px;">
    <tr><td class="lbl">NAME OF SERVICE PROVIDER</td><td colspan="3">Tri Coast Renovations</td><td class="lbl">HOME DEPOT STORE NO.</td><td>${quote.store_number || ''}</td></tr>
    <tr><td class="lbl">AUTHORIZED REPRESENTATIVE</td><td colspan="3">${quote.sales_rep_name || ''}</td><td class="lbl">DATE</td><td>${quoteDate}</td></tr>
    <tr><td class="lbl">SERVICE PROVIDER ADDRESS</td><td colspan="3">4 Abacus Rd, Brampton, Ontario</td><td class="lbl">CITY / PROVINCE / POSTAL</td><td>Brampton, ON L6T 5J6</td></tr>
    <tr><td class="lbl">SERVICE PROVIDER EMAIL</td><td>${quote.sales_rep_email || ''}</td><td class="lbl">SERVICE PROVIDER PHONE</td><td>O: 1-888-510-7366${quote.sales_rep_phone ? ' C: ' + quote.sales_rep_phone : ''}</td><td class="lbl">QUOTE / CONTRACT NO.</td><td>${quote.quote_number || ''}</td></tr>
  </table>

  <div class="sec-h">Customer Information</div>
  <table class="fg" style="width:100%;margin-bottom:8px;">
    <tr><td class="lbl">CUSTOMER NAME</td><td colspan="3">${quote.customer_name || ''}</td><td class="lbl">LEAD #</td><td>${quote.quote_number || ''}</td></tr>
    <tr><td class="lbl">INSTALLATION ADDRESS</td><td colspan="3">${streetAddr}</td><td class="lbl">STORE</td><td>${quote.store_name || ''}${quote.store_number ? ' #' + quote.store_number : ''}</td></tr>
    <tr><td class="lbl">CITY</td><td>${city}</td><td class="lbl">PROVINCE</td><td>${province}</td><td class="lbl">POSTAL CODE</td><td>${postal}</td></tr>
    <tr><td class="lbl">PHONE NUMBER</td><td>${quote.customer_phone || ''}</td><td class="lbl">CUSTOMER EMAIL</td><td colspan="3">${quote.customer_email || ''}</td></tr>
  </table>

  <div class="sec-h">Price and Payment Schedule</div>
  <table class="fg" style="width:100%;margin-bottom:8px;">
    <tr><td colspan="4" style="border:1px solid #999;padding:3px 5px;">${renovationTotalsHtml({ services: validServices, materials: validMaterials, quote: { ...quote, subtotal }, fontSize: 10, money: formatCurrency })}</td></tr>
    <tr><td class="lbl">GOODS & SERVICES TOTAL</td><td>${formatCurrency(subtotal)}</td><td class="lbl">SUB TOTAL</td><td>${formatCurrency(subtotal)}</td></tr>
    <tr><td class="lbl">GST</td><td>${formatCurrency(gstAmount)}</td><td class="lbl">PST</td><td>${formatCurrency(pstAmount)}</td></tr>
    <tr><td class="lbl">TOTAL PAYABLE PRICE</td><td><strong>${formatCurrency(total)}</strong></td><td class="lbl">PAYMENT UPON COMPLETION</td><td>${formatCurrency(payment3)}</td></tr>
    <tr><td class="lbl">INITIAL PAYMENT (AT SIGNING)</td><td>${formatCurrency(payment1)}</td><td class="lbl">PAYMENT AT JOB START</td><td>${formatCurrency(payment2)}</td></tr>
  </table>
  <div style="font-size:9px;border:1px solid #999;padding:5px;">Full payment of the TOTAL PAYABLE PRICE is due upon completion of the Installation Services.</div>

  <div class="sec-h">Anticipated Installation Schedule</div>
  <table class="fg" style="width:100%;margin-bottom:8px;">
    <tr><td class="lbl">APPROX. INSTALLATION START DATE</td><td>${quote.site_visit_date || ''}</td><td class="lbl">APPROX. INSTALLATION FINISH DATE</td><td>${quote.projected_duration || ''}</td></tr>
    <tr><td class="lbl">PLACE OF DELIVERY</td><td colspan="3">${address || 'Same as Installation Address'}</td></tr>
  </table>
  <div style="font-size:9px;font-style:italic;color:#555;">All dates are approximate and subject to change. Please see Section 3 of the Terms and Conditions for more information.</div>
</div>

<!-- PAGE 2 — Authorizations & Acceptance -->
<div class="page">
  ${hdHeader('Page 2 of 6')}

  <div class="sec-h">Electronic Records Authorization</div>
  <div style="border:1px solid #999;padding:6px;margin-bottom:6px;font-size:10px;line-height:1.5;">You are entitled to a paper copy of this Agreement if You choose. If You consent to an e-mailed copy, Your consent applies to this Agreement and all subsequent documents and written communications related to this Agreement. By contacting Your Service Provider, You may update your email address, withdraw Your consent, or obtain a paper copy of the Agreement or related documents at no charge. By providing Your consent and verifying Your email address above, You confirm that You have access to a computer that can receive and open emails and PDF documents.</div>
  <div style="font-size:10px;border:1px solid #999;padding:6px;margin-bottom:10px;">By initialing this paragraph, I consent to receive only electronic records related to this Agreement. &nbsp;&nbsp;&nbsp; <strong>INITIAL: ___</strong></div>

  <div class="sec-h">Privacy Notice</div>
  <div style="border:1px solid #999;padding:6px;margin-bottom:6px;font-size:10px;line-height:1.5;">Home Depot and/or the Service Provider will collect, use, and disclose Your personal information as set out in Home Depot's privacy policy, which may be accessed at <a href="https://www.homedepot.ca/en/home/customer-support/privacy-and-security.html">homdepot.ca/privacy</a>.</div>

  <div class="sec-h">Customer-Initiated Appointment Confirmation</div>
  <div style="border:1px solid #999;padding:6px;margin-bottom:6px;font-size:10px;line-height:1.5;">I confirm that I requested and invited Home Depot and/or the Service Provider to attend at the Address to discuss and/or provide a quote for the project requested by me and, where applicable, to enter into a contract for the requested goods or services. I further confirm that neither Home Depot, the Service Provider, nor any representative thereof, solicited me for the purposes of this project.</div>
  <div style="font-size:10px;border:1px solid #999;padding:6px;margin-bottom:10px;">By initialing this paragraph, You acknowledge and agree to the above. &nbsp;&nbsp;&nbsp; <strong>INITIAL: ___</strong></div>

  <div class="sec-h">Acceptance and Authorization</div>
  <div style="border:1px solid #999;padding:6px;margin-bottom:8px;font-size:10px;line-height:1.5;">Do not sign this Agreement if blank or incomplete (Service Provider's/permitting information may need to be provided to You later). By signing, You acknowledge that You received a complete copy of this Agreement, and You have read, understand, and accept this Agreement in its entirety, including the Terms and Conditions (which You confirm having received). Keep this Agreement to protect Your legal rights, including the rights that You and Home Depot and/or the Service Provider have against each other as reflected in the Agreement.</div>
  <table class="fg" style="width:100%;">
    <tr>
      <td class="lbl">CUSTOMER NAME (PRINT)</td><td>${quote.customer_printed_name || quote.customer_name || ''}</td>
      <td class="lbl">CUSTOMER SIGNATURE</td><td>${customerSig ? `<img src='${customerSig}' style='max-height:32px;max-width:160px;display:inline-block;vertical-align:middle;background:white;border-bottom:1px solid #000;' alt='Customer Signature'/>` : '<span class="sig-line"></span>'}</td>
      <td class="lbl">DATE</td><td>${customerSigDate || ''}</td>
    </tr>
    <tr>
      <td class="lbl">ADDRESS, CITY, PROVINCE of SIGNATURE</td><td colspan="2">${address}</td>
      <td class="lbl">REP SIGNATURE</td><td>${repSig ? `<img src='${repSig}' style='max-height:32px;max-width:160px;display:inline-block;vertical-align:middle;background:white;border-bottom:1px solid #000;' alt='Rep Signature'/>` : '<span class="sig-line"></span>'}</td>
      <td class="lbl">DATE</td><td>${repSigDate || ''}</td>
    </tr>
  </table>
</div>

<!-- PAGE 3 — Scope of Work -->
<div class="page">
  ${hdHeader('Page 3 of 6')}
  <div class="sec-h">Scope of Work</div>
  <table style="width:100%;border-collapse:collapse;margin-bottom:10px;">
    <tr style="background:#222;color:#fff;">
      <th style="border:1px solid #999;padding:5px 6px;font-size:10px;">DESCRIPTION OF SERVICES TO BE PERFORMED</th>
    </tr>
    ${scopeRowsHtml || '<tr><td style="border:1px solid #999;padding:8px;text-align:center;color:#888;">No services listed.</td></tr>'}
    <tr><td style="border:1px solid #999;padding:5px 6px;font-weight:800;text-align:right;">SUBTOTAL (before taxes) ${formatCurrency(subtotal)}</td></tr>
  </table>
  ${quote.notes ? `<div class="sec-h" style="margin-top:10px;">Additional Information</div><div style="border:1px solid #999;padding:6px;font-size:10px;min-height:50px;">${quote.notes.replace(/\n/g, '<br/>')}</div>` : ''}
</div>

<!-- PAGE 4 — List of Purchased Products -->
<div class="page">
  ${hdHeader('Page 4 of 6')}
  <div class="sec-h">List of Purchased Products</div>
  <div style="font-size:10px;font-style:italic;color:#555;margin-bottom:6px;">NOTICE TO CUSTOMER: This is a list of products that You are purchasing from Home Depot under this Agreement.</div>
  <table style="width:100%;border-collapse:collapse;margin-bottom:10px;">
    <tr style="background:#222;color:#fff;">
      <th style="border:1px solid #999;padding:5px 6px;font-size:10px;width:120px;">SKU</th>
      <th style="border:1px solid #999;padding:5px 6px;font-size:10px;">DESCRIPTION</th>
      <th style="border:1px solid #999;padding:5px 6px;font-size:10px;width:110px;text-align:right;">AMOUNT $</th>
    </tr>
    ${materialRowsHtml || '<tr><td colspan="3" style="border:1px solid #999;padding:8px;text-align:center;color:#888;">No purchased products listed.</td></tr>'}
  </table>
</div>

<!-- PAGE 5 — Terms and Conditions -->
<div class="page">
  ${hdHeader('Page 5 of 6')}
  <div style="text-align:center;font-weight:800;font-size:13px;margin:6px 0 10px 0;">TERMS AND CONDITIONS</div>
  <div class="terms-h">Authorization</div>
  <p class="terms-p">"You" means the customer set forth on this Installation Services Proposal and Agreement and any attached or incorporated documents (collectively, the "Agreement"). You authorize Home Depot or its agents: (1) to arrange for an independent contractor, licenced where required by law (the "Service Provider") to provide the installation of goods and services specified in this Agreement (the "Installation"); (2) to inspect the Installation; and (3) to pay the balance due, if any, to the Service Provider when the Installation is complete, from monies paid by You to Home Depot.</p>
  <div class="terms-h">Installation Information</div>
  <p class="terms-p">You acknowledge that Home Depot will not install the goods listed in this Agreement, but will arrange for the Installation to be performed by the Service Provider. The Installation is limited to the description of work in this Agreement. Home Depot does not provide, or arrange for, any architectural or engineering services, nor provide or arrange for structural changes to any dwelling. All dates are approximate and subject to change.</p>
  <div class="terms-h">Responsibilities of Service Provider</div>
  <p class="terms-p">The Service Provider will complete the Installation in a workmanlike manner and in accordance with all applicable laws, codes and ordinances. The Service Provider may, at Your request, perform additional work to comply with applicable laws, codes or ordinances, subject to Your and Home Depot's prior written approval and for an additional fee to be paid to Home Depot.</p>
  <div class="terms-h">Your Responsibilities</div>
  <p class="terms-p">You agree to pay Home Depot for the Installation according to the terms of the order. You agree to give the Service Provider access to work areas during working hours and to make drinking water and sanitary facilities available. You agree to provide power to, and, as applicable, climate control in, work areas. You agree not to allow unattended minors or any persons under eighteen years of age on Your property while the Service Provider is present. Pets must be kept under control and away from work areas.</p>
  <div class="terms-h">Changes</div>
  <p class="terms-p">Any changes to the Installation's original scope will require You, Home Depot and the Service Provider to first sign a Change Order that will become part of this Agreement.</p>
  <div class="terms-h">Warranty and Handling</div>
  <p class="terms-p">Home Depot warrants the workmanship of the Installation for one year from its completion date. Home Depot will repair, at no charge to You, any defects due to faulty workmanship appearing during the one year period. Products and materials are covered exclusively by the manufacturer's warranty, if any.</p>
  <div class="terms-h">Payment</div>
  <p class="terms-p">You are responsible for compliance with all of Home Depot's payment procedures. The Service Provider is not obligated to commence the Installation until this Agreement has been signed by both parties.</p>
  <div class="terms-h">Costs and Expenses</div>
  <p class="terms-p">If Home Depot incurs any costs or expenses to enforce any of its rights under this Agreement or to collect any amounts due, You agree to reimburse Home Depot for all such costs and expenses, including legal fees on a substantial indemnity basis.</p>
  <div class="terms-h">Taxes</div>
  <p class="terms-p">The Goods and Services tax and Provincial Sales tax rates charged herein are based on information You provided to Home Depot. Should such information change, You shall reimburse Home Depot for any additional taxes due.</p>
  <div class="terms-h">Returns</div>
  <p class="terms-p">Special order returns are subject to a 15% restocking charge. Custom made products such as cabinetry, countertops, flooring, roofing, windows, doors and window treatments are non-returnable and their purchase price cannot be refunded. A copy of this Proposal and Agreement must be presented to Home Depot at the time of any and all returns.</p>
  <div class="terms-h">Mediation</div>
  <p class="terms-p">If Your transaction is valued over $10,000.00, You agree before taking legal action to participate in non-binding mediation using a professional mediation service acceptable to You and Home Depot. Home Depot will pay for the service.</p>
  <div class="terms-h">Entire Agreement and Governing Law</div>
  <p class="terms-p">This Agreement constitutes the entire Agreement for the purchase of the goods and services listed and supersedes all prior negotiations or representations. This Agreement shall be governed by the law of the province where the Installation is to take place.</p>
</div>

<!-- PAGE 6 — British Columbia Consumer's Right to Cancel -->
<div class="page">
  ${hdHeader('Page 6 of 6')}
  <div style="text-align:center;font-weight:800;font-size:13px;margin:6px 0 10px 0;">BRITISH COLUMBIA — CONSUMER'S RIGHT TO CANCEL</div>
  <div style="border:2px solid #000;padding:12px 14px;">
    <p class="terms-p" style="font-size:11px;"><strong>This is a contract to which the Business Practices and Consumer Protection Act applies.</strong></p>
    <p class="terms-p" style="font-size:11px;">You may cancel this contract from the day you enter the contract until <strong>10 days</strong> after you receive a copy of this contract. You do not need a reason to cancel.</p>
    <p class="terms-p" style="font-size:11px;">If you do not receive the goods or services within 30 days of the date stated in the contract, you may cancel this contract within one year of the contract date. You lose that right if you accept delivery after the 30 days. There are other grounds for extended cancellation.</p>
    <p class="terms-p" style="font-size:11px;">If you cancel this contract, the seller has 15 days to refund your money and any trade-in, or the cash value of the trade-in. You must then return the goods.</p>
    <p class="terms-p" style="font-size:11px;">To cancel, you must give notice of cancellation at the address in this contract. You must give notice of cancellation by a method that will allow you to prove that you gave notice, including registered mail, electronic mail, facsimile or personal delivery.</p>
    <p class="terms-p" style="font-size:11px;">If you send the notice of cancellation by mail, facsimile or electronic mail, it doesn't matter if the seller receives the notice within the required period as long as you sent it within the required period.</p>
    <p class="terms-p" style="font-size:11px;"><strong>Address for notice:</strong> See the header on page 1 of this Agreement.</p>
  </div>
  <div class="sig-line" style="display:block;margin-top:8px;min-width:0;"></div>
  <div style="font-size:9px;margin-top:4px;">Customer Initials: __________ &nbsp;&nbsp; Date: __________</div>
</div>

${signatureData ? `
<div style='page-break-before:always; padding:40px 50px; font-family:Arial,Helvetica,sans-serif; box-sizing:border-box;'>
  <div style='text-align:center; margin-bottom:20px;'><img src='${logoUrl}' alt='Logo' style='height:50px;'/></div>
  <div style='text-align:center; font-size:16px; font-weight:bold; margin-bottom:6px;'>CUSTOMER SIGNATURE PAGE</div>
  <div style='text-align:center; font-size:10px; color:#555; margin-bottom:30px;'>This Installation Services Proposal and Agreement has been signed by the customer.</div>
  <table style='width:100%; border-collapse:collapse; margin-bottom:30px; font-size:11px;'>
    <tr><td style='padding:6px 10px; border:1px solid #ccc; background:#f5f5f5; font-weight:bold; width:30%;'>Customer Name</td><td style='padding:6px 10px; border:1px solid #ccc;'>${quote.customer_name || ''}</td></tr>
    <tr><td style='padding:6px 10px; border:1px solid #ccc; background:#f5f5f5; font-weight:bold;'>Installation Address</td><td style='padding:6px 10px; border:1px solid #ccc;'>${quote.customer_address || ''}</td></tr>
    <tr><td style='padding:6px 10px; border:1px solid #ccc; background:#f5f5f5; font-weight:bold;'>Quote / Contract No.</td><td style='padding:6px 10px; border:1px solid #ccc;'>${quote.quote_number || ''}</td></tr>
    <tr><td style='padding:6px 10px; border:1px solid #ccc; background:#f5f5f5; font-weight:bold;'>Total Amount</td><td style='padding:6px 10px; border:1px solid #ccc;'>${formatCurrency(total)}</td></tr>
    <tr><td style='padding:6px 10px; border:1px solid #ccc; background:#f5f5f5; font-weight:bold;'>Date Signed</td><td style='padding:6px 10px; border:1px solid #ccc;'>${signatureData.dateSigned || ''}</td></tr>
  </table>
  <div style='margin-bottom:8px; font-size:11px; font-weight:bold;'>CUSTOMER SIGNATURE</div>
  <div style='border:2px solid #16a34a; border-radius:6px; padding:16px; background:#f0fdf4; display:inline-block;'>
    <img src='${signatureData.signatureDataUrl}' alt='Customer Signature' style='max-height:100px; max-width:600px; display:block; background:white;'/>
  </div>
  <div style='margin-top:24px; font-size:10px; color:#555; border-top:1px solid #ddd; padding-top:16px; line-height:1.5;'>
    By signing above, the customer confirms they have read, understood, and agreed to all terms and conditions set out in this Installation Services Proposal and Agreement (British Columbia).
  </div>
</div>` : ''}

</body>
</html>`;
};

// TriCoast's own private Renovation Contract (vs. the Home Depot Proposal & Agreement above).
// Used whenever a Lead is flagged as Private — the Quote carries the flag down to contract rendering.
export const buildPrivateContractHTML = (quote, services, materials, signatureData = null, sourceQuotes = []) => {
const validServices = services.filter(s => s.line_item_name && !s.is_optional);
const validMaterials = materials.filter(m => m.material);
const subtotal = quote.subtotal || 0;
const taxAmount = quote.tax_amount || 0;
const total = quote.total || 0;
const taxLabel = getTaxLabel(quote.region);
const p1 = total * 0.40;
const p2 = total * 0.40;
const p3 = total * 0.20;

const contractDateRaw = quote.quote_date || quote.sold_date || new Date().toISOString().split('T')[0];
let dateStr = '';
try {
  dateStr = new Date(contractDateRaw).toLocaleDateString('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });
} catch { dateStr = contractDateRaw || ''; }

// Parse "street, city, province, postal" out of customer_address
const addressParts = (quote.customer_address || '').split(',').map(p => p.trim()).filter(Boolean);
const street = addressParts[0] || '';
let city = '';
let province = quote.region || '';
let postal = '';
if (addressParts.length >= 4) {
  city = addressParts[1] || '';
  const postalMatch = addressParts[addressParts.length - 1].match(/[A-Z]\d[A-Z]\s?\d[A-Z]\d/);
  if (postalMatch) postal = postalMatch[0];
  const provinceCandidate = (addressParts[addressParts.length - 1].replace(postal, '').trim()) || (addressParts[addressParts.length - 2] || '');
  province = province || provinceCandidate;
} else if (addressParts.length === 3) {
  city = addressParts[1] || '';
  const postalMatch = addressParts[2].match(/[A-Z]\d[A-Z]\s?\d[A-Z]\d/);
  if (postalMatch) {
    postal = postalMatch[0];
    const rest = addressParts[2].replace(postal, '').trim();
    province = province || rest || '';
  } else {
    province = province || addressParts[2] || '';
  }
} else if (addressParts.length === 2) {
  const postalMatch = addressParts[1].match(/[A-Z]\d[A-Z]\s?\d[A-Z]\d/);
  if (postalMatch) {
    postal = postalMatch[0];
    province = province || addressParts[1].replace(postal, '').trim() || '';
  }
}

// Description of Work — services + materials (merged quotes group by renovation type)
const getDesc = (s) => s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name || '';
const hasMergedSources = (sourceQuotes && sourceQuotes.length > 0) || validServices.some(s => s.source_quote_id || s.source_renovation_type) || validMaterials.some(m => m.source_quote_id || m.source_renovation_type);
let descriptionOfWork;
if (hasMergedSources) {
  const serviceGroups = buildMergedGroups(validServices, sourceQuotes, quote);
  const materialGroups = buildMergedGroups(validMaterials, sourceQuotes, quote);
  const groupKeys = [...new Set([...serviceGroups.map(g => g.key), ...materialGroups.map(g => g.key)])];
  descriptionOfWork = groupKeys.map((gk) => {
    const svcGroup = serviceGroups.find(g => g.key === gk);
    const matGroup = materialGroups.find(g => g.key === gk);
    const renoType = (svcGroup || matGroup).label;
    const services = svcGroup ? svcGroup.items : [];
    const materials = matGroup ? matGroup.items : [];
    const lines = [];
    services.forEach(s => {
      const d = getDesc(s);
      const itemLines = d.split('\n').map(l => l.replace(/^[-•]\s*/, '').trim()).filter(Boolean);
      lines.push(`• ${serviceQtyPrefix(s)}${itemLines.join('; ') || s.line_item_name}`);
    });
    materials.forEach(m => {
      const qty = m.quantity || 1;
      lines.push(`• ${m.material}${m.sku ? ` (${m.sku})` : ''}${m.description ? ' — ' + m.description : ''}`);
    });
    return `【${renoType}】\n${lines.join('\n')}`;
  }).join('\n\n') || 'To be confirmed.';
} else {
  const serviceLine = (s) => {
    const d = getDesc(s);
    const itemLines = d.split('\n').map(l => l.replace(/^[-•]\s*/, '').trim()).filter(Boolean);
    return `• ${serviceQtyPrefix(s)}${itemLines.join('; ') || s.line_item_name}`;
  };
  const materialLine = (m) => `• ${m.material}${m.sku ? ` (${m.sku})` : ''}${m.description ? ' — ' + m.description : ''}`;
  // A quote with more than one renovation section names each section's work.
  const secGroups = sectionGroups([...validServices, ...validMaterials]);
  if (secGroups.length) {
    descriptionOfWork = secGroups.map((g) => {
      const lines = [
        ...g.items.filter(x => validServices.includes(x)).map(serviceLine),
        ...g.items.filter(x => validMaterials.includes(x)).map(materialLine),
      ];
      return `【${g.label}】\n${lines.join('\n')}`;
    }).join('\n\n');
  } else {
    descriptionOfWork = [
      ...validServices.map(serviceLine),
      ...validMaterials.map(materialLine),
    ].join('\n') || 'To be confirmed.';
  }
}
const projectDescription = quote.renovation_type || 'Renovation project';

const customerSig = signatureData?.signatureDataUrl || quote.customer_signature || '';
const customerSigDate = signatureData?.dateSigned || quote.customer_signature_date || '';
const customerPrintedName = quote.customer_printed_name || quote.customer_name || '';
const repSig = quote.rep_signature || '';
const repSigDate = quote.rep_signature_date || '';
const repName = quote.sales_rep_name || '';
const estStartDate = quote.job_start_date || quote.site_visit_date || '';

return `<!DOCTYPE html>
<html>
<head>
<meta charset='utf-8'>
<title>Renovation Contract — TriCoast Renovations</title>
<style>
body { font-family: Arial, Helvetica, sans-serif; font-size: 10px; margin: 0; color: #111; background: #fff; }
  .page { padding: 18px 22px; box-sizing: border-box; min-height: 980px; max-width: 6.8in; margin: 0 auto; position: relative; }
  .page + .page { page-break-before: always; }
  .logo-block { text-align: center; margin: 2px 0 4px 0; }
  .logo-block img { max-height: 60px; max-width: 240px; display: inline-block; }
  .page-heading { text-align: center; font-size: 16px; font-weight: 800; letter-spacing: 0.5px; margin: 4px 0 8px 0; }
  .date-row { text-align: right; font-size: 9px; margin-bottom: 4px; }
  .info-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .info-table td { border: 1px solid #000; padding: 3px 5px; vertical-align: top; font-size: 9px; word-wrap: break-word; }
  .info-table td.label { background: #f5f5f5; font-weight: 700; font-size: 8px; width: 14%; }
  .section-label { font-size: 8px; font-weight: 800; text-transform: uppercase; margin: 10px 0 2px 0; }
  .desc-box { border: 1px solid #000; padding: 5px 6px; min-height: 40px; font-size: 9px; line-height: 1.4; white-space: pre-wrap; word-break: break-word; }
  .desc-box.work { min-height: 200px; }
  .totals-table { width: 100%; border-collapse: collapse; margin-top: 8px; table-layout: fixed; }
  .totals-table td { border: 1px solid #000; padding: 4px 5px; vertical-align: top; }
  .totals-table td .tl { font-size: 7px; font-weight: 700; text-transform: uppercase; color: #555; display: block; margin-bottom: 2px; }
  .totals-table td .tv { font-size: 11px; font-weight: 600; text-align: right; display: block; }
  .totals-table td.r-total .tv { font-weight: 800; font-size: 13px; }
  .sig-table { width: 100%; border-collapse: collapse; margin-top: 14px; table-layout: fixed; }
  .sig-table td { border: 1px solid #000; padding: 5px 6px; font-size: 9px; vertical-align: bottom; word-wrap: break-word; }
  .sig-table td.label { background: #f5f5f5; font-weight: 700; font-size: 8px; width: 14%; }
  .sig-empty { display: inline-block; border-bottom: 1px solid #000; min-width: 120px; height: 12px; }
  .sig-img { max-height: 30px; max-width: 160px; display: inline-block; vertical-align: bottom; background: #fff; }
.footer-line { text-align: center; font-size: 10px; margin-top: 14px; padding-top: 6px; border-top: 1px solid #ccc; }
.see-back { text-align: center; font-size: 9px; font-weight: 800; text-transform: uppercase; margin-top: 6px; letter-spacing: 0.5px; }
.terms-p { margin: 7px 0; line-height: 1.55; font-size: 10px; text-align: justify; }
.terms-p strong { font-weight: 700; }
.initial-line { text-align: right; font-size: 11px; margin-top: 28px; }
@media print { @page { margin: 0.5in; size: letter; } }
</style>
</head>
<body>

<div class="page">
<div class="date-row">Page 1 of 2</div>
<div class="logo-block"><img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/4ab1bf21d_image.png" alt="Tricoast Renovations"/></div>
<div class="page-heading">RENOVATION CONTRACT</div>
<div class="date-row">DATE: <strong>${dateStr}</strong></div>

<table class="info-table">
  <tr>
    <td class="label">Customer Name:</td>
    <td colspan="3"><strong>${quote.customer_name || ''}</strong></td>
    <td class="label">Installation Address:</td>
    <td colspan="3">${street}${city ? ', ' + city : ''}${province ? ', ' + province : ''}${postal ? ' ' + postal : ''}</td>
  </tr>
  <tr>
    <td class="label">City:</td><td>${city || ''}</td>
    <td class="label">Province:</td><td>${province || ''}</td>
    <td class="label">Postal:</td><td>${postal || ''}</td>
    <td class="label">Home Phone:</td><td>${quote.customer_phone || ''}</td>
  </tr>
  <tr>
    <td class="label">Email:</td><td colspan="3">${quote.customer_email || ''}</td>
    <td class="label">Mobile:</td><td colspan="3">${quote.customer_phone || ''}</td>
  </tr>
</table>

<div class="section-label">General Project Description:</div>
<div class="desc-box">${projectDescription}</div>

<div class="section-label">Description Of Work:</div>
<div class="desc-box work">${descriptionOfWork}</div>
${quote.notes ? `<div class="section-label" style="margin-top:8px;">Notes:</div><div class="desc-box" style="min-height:30px;">${quote.notes.replace(/\n/g, '<br/>')}</div>` : ''}

<table class="totals-table">
  <tr>
    <td colspan="4" style="border:1px solid #999;padding:3px 5px;">${renovationTotalsHtml({ services: validServices, materials: validMaterials, quote: { ...quote, subtotal }, fontSize: 10, money: formatCurrency })}</td>
  </tr>
  <tr>
    <td><span class="tl">Est Start Date</span><span class="tv" style="text-align:left;">${estStartDate || '—'}</span></td>
    <td><span class="tl">Deposit Upon Signing</span><span class="tv">${formatCurrency(p1)}</span></td>
    <td><span class="tl">Due Upon Start</span><span class="tv">${formatCurrency(p2)}</span></td>
    <td><span class="tl">Sub Total</span><span class="tv">${formatCurrency(subtotal)}</span></td>
  </tr>
  <tr>
    <td><span class="tl">Est Complete Date</span><span class="tv" style="text-align:left;">—</span></td>
    <td><span class="tl">Due Mid-Project</span><span class="tv">${formatCurrency(p2)}</span></td>
    <td><span class="tl">Due on Completion</span><span class="tv">${formatCurrency(p3)}</span></td>
    <td class="r-total"><span class="tl">Total</span><span class="tv">${formatCurrency(total)}</span></td>
  </tr>
  <tr>
    <td colspan="2"><span class="tl">${taxLabel}</span><span class="tv" style="text-align:left;">${formatCurrency(taxAmount)}</span></td>
    <td colspan="2"><span class="tl">&nbsp;</span><span class="tv">&nbsp;</span></td>
  </tr>
</table>

<table class="sig-table">
  <tr>
    <td class="label">Customer Signature:</td>
    <td colspan="3">${customerSig ? `<img class="sig-img" src='${customerSig}' alt='Customer Signature'/>` : '<span class="sig-empty"></span>'}</td>
    <td class="label">Print Name:</td>
    <td colspan="2">${customerPrintedName || '<span class="sig-empty"></span>'}</td>
    <td class="label">Date:</td>
    <td style="min-width:90px;">${customerSigDate || ''}</td>
  </tr>
  <tr>
    <td class="label">Cera Stone Ltd. Signature</td>
    <td colspan="3">
      ${repSig
        ? `<img class="sig-img" src='${repSig}' alt='Tricoast Signature'/>`
        : `<span class="sig-empty"></span>${repName ? `<div style="font-size:9px;color:#555;margin-top:4px;">${repName}</div>` : ''}`}
    </td>
    <td class="label">Print Name:</td>
    <td colspan="2">${repName || '<span class="sig-empty"></span>'}</td>
    <td class="label">Date:</td>
    <td style="min-width:90px;">${repSigDate || ''}</td>
  </tr>
</table>

<div class="footer-line">Tricoast Renovations 10-4 Abacus Road. Brampton, Ontario L6T 5J6 905-669-7298</div>
<div class="see-back">Please see back for additional terms and conditions</div>
</div>

<div class="page">
<div class="logo-block"><img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/4ab1bf21d_image.png" alt="Tricoast Renovations"/></div>
<div class="page-heading">RENOVATION CONTRACT</div>
<p class="terms-p">This document constitutes the entire agreement for the purchase of the goods and a service listed on it and supersedes all prior negotiations or representations.</p>
<p class="terms-p">Your signature on the front of this contract indicates that you accept these terms and conditions.</p>

<p class="terms-p"><strong>Standards of Work</strong> — Tricoast Renovations will perform work in accordance with all local and provincial building standards and codes. We will decline and not undertake any work that is hazardous or that cannot be completed to meet building codes and standards.</p>

<p class="terms-p"><strong>Commencement</strong> — A start date has been estimated for the benefit of planning accordingly for both parties. The precise start date may change slightly, and you will be notified. The customer has the right to cancel once notified of any delay greater than 30 days from the agreed commencement in this contract.</p>

<p class="terms-p"><strong>Changes — Deletions or Additional Work</strong> — The customer may decide to either delete or add to work listed on this contract. In these instances, a Change Work Order will be written up to keep track of these changes and their charges. Additional work must be paid in full at the time of signing the change work order. Credits back to the customer will be adjusted at their next scheduled payment.</p>

<p class="terms-p"><strong>Completion</strong> — The customer agrees to make final payment upon completion of the project. Completion is defined as the time when the area of renovation is substantially complete in materials and labour, and can be used for its intended purpose. Arrangements can be made at completion for the customer to withhold an amount approximately equal to any items and/or work that remains incomplete or any items that have had to be re-ordered due to error or damage, until such time that the remaining items or work can be installed or performed.</p>

<p class="terms-p"><strong>Unforeseen Conditions</strong> — Tricoast Renovations will not be held responsible for any pre-existing or hidden conditions it uncovers during the renovation. Unless noted prior, it will be assumed that the customer's house and property has been constructed according to local codes and standards and is in general good order. Any unforeseen conditions that require alteration for Tricoast Renovations to complete the work contracted in the agreement may be subject to additional charges once brought to the attention of the customer. By way of example, the discovery of termites in walls, thus requiring fumigation or additional framing replacement is an unforeseen condition and may be a chargeable item to the customer.</p>

<p class="terms-p"><strong>Extra Materials</strong> — Tricoast Renovations may deliver to the site more material than required to ensure no shortages in supplies for the workers on site. Unless noted, extra materials above what has been ordered by the customer are the property of Tricoast Renovations and will be removed from the site.</p>

<p class="terms-p"><strong>Warranty</strong> — Tricoast Renovations will warrant for a period of One Year from completion all material and labour listed on this contract and associated Change Work Order. We cannot warrant materials supplied by the customer and not listed on this contract.</p>

<p class="terms-p">You may have other rights under the Consumer Protection Act. 2002. For further information regarding your rights, consult the Ontario Ministry of Government and Consumer Affairs website.</p>

<div class="initial-line">Initial: _______________</div>
<div class="footer-line">Tricoast Renovations 10-4 Abacus Road. Brampton, Ontario L6T 5J6 905-669-7298</div>
</div>

</body>
</html>`;
};