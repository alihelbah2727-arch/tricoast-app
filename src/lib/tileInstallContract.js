import { formatCurrency, CONSTRUCTION_ORDER } from '@/lib/quoteUtils';
import { buildMergedGroups } from '@/lib/mergedQuoteGroups';
import { sectionGroups, sectionBandHtml, sectionRowHtml, sectionedRows } from '@/lib/quoteSectionsDisplay';
import { renovationTotalsHtml } from '@/lib/quoteSectionTotals';
import { serviceQtyPrefix } from '@/lib/serviceQuantity';

// Cera Stone Ltd. logo — used on tile-install contracts and previews instead
// of the Tri Coast / Home Depot logo.
export const CERA_STONE_LOGO_URL = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/a5642727c_image.png';

// The Home Depot Home Services logo — shown alongside the Cera Stone logo on the
// tile-install contract since the work is sold by an authorized HD contractor.
export const HOME_DEPOT_LOGO_URL = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/1ee799ab9_image.png';

export const isTileInstall = (quote) => quote?.renovation_type === 'Tile Install';

const getDesc = (s) => s.scope_description || s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name || '';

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

// Tile-install contract: Cera Stone branding, single full payment due upon
// signing. Mirrors the Home Depot ceramic/tile installation Proposal and
// Agreement form. Only tile-install quotes route here; every other renovation
// type keeps its existing region-based contract.
export function buildTileInstallContractHTML(quote, services, materials, signatureData = null, sourceQuotes = []) {
  const validMaterials = materials.filter(m => m.material);
  const validServices = services.filter(s => s.line_item_name && !s.is_optional);

  const subtotal = quote.subtotal || 0;
  const taxAmount = quote.tax_amount || 0;
  const total = quote.total || 0;
  const taxLabel = 'HST';
  const logoUrl = CERA_STONE_LOGO_URL;
  const address = quote.customer_address || '';

  const isMerged = sourceQuotes && sourceQuotes.length > 0;
  const sortedServices = [...validServices].sort((a, b) => {
    const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
    const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
    return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
  });

  let serviceDescHtml;
  if (isMerged) {
    serviceDescHtml = buildMergedGroups(sortedServices, sourceQuotes, quote).map(({ label: renoType, items }) => {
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
        .map(scope => `
          <div style="font-weight:700; font-size:12px; margin:8px 0 3px 0; text-transform:uppercase;">${scope}</div>
          <ul style="margin:0 0 8px 0; padding-left:18px; list-style-type: disc;">
            ${subGrouped[scope].map(s => `<li style="margin-bottom:3px; font-size:11px; color:#333;">${serviceQtyPrefix(s)}${formatDescForHTML(getDesc(s)) || s.line_item_name}</li>`).join('')}
          </ul>
        `).join('');
      return `<div style="font-weight:800; font-size:13px; margin:14px 0 6px 0; padding:6px 10px; background:#f0f0f0; border-left:4px solid #F26522;">${renoType.toUpperCase()}</div>${innerHtml}`;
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
      return Object.keys(byTrade).map(scope => `
        <div style="font-weight:700; font-size:12px; margin:10px 0 4px 0; text-transform:uppercase;">${scope}</div>
        <ul style="margin:0 0 10px 0; padding-left:18px; list-style-type: disc;">
          ${byTrade[scope].map(s => `<li style="margin-bottom:3px; font-size:11px; color:#333;">${serviceQtyPrefix(s)}${formatDescForHTML(getDesc(s)) || s.line_item_name}</li>`).join('')}
        </ul>
      `).join('');
    };
    const secGroups = sectionGroups(sortedServices);
    serviceDescHtml = secGroups.length
      ? secGroups.map(g => sectionBandHtml(g.label) + tradeBulletsHtml(g.items)).join('')
      : tradeBulletsHtml(sortedServices);
  }

  const materialRowHtml = (m) => {
    const qty = m.quantity || 1;
    const unitPrice = m.unit_price || 0;
    const allowance = m.material_allowance || 0;
    const priceValue = unitPrice > 0 ? formatCurrency(unitPrice * qty) + ' (Unit Price)' : formatCurrency(allowance * qty) + ' (Allowance)';
    return `<tr><td>${m.sku || ''}</td><td><strong>${m.material}</strong></td><td>${priceValue}</td></tr>`;
  };
  const materialRowsHtml = sectionedRows(validMaterials, materialRowHtml, (label) => sectionRowHtml(label, 3));

  const headerHtml = (pageLabel) => `
    <table style="width:100%; border-collapse:collapse; margin-bottom:10px;">
      <tr>
        <td style="width:170px; vertical-align:top;">
          <div style="border:1px solid #000; padding:4px 5px; text-align:center;">
            <img src="${logoUrl}" alt="Cera Stone Ltd." style="height:68px; max-width:158px; object-fit:contain;" />
          </div>
        </td>
        <td style="text-align:center; vertical-align:middle; font-weight:bold; font-size:14px; padding:0 10px;">
          <img src="${HOME_DEPOT_LOGO_URL}" alt="The Home Depot" style="height:40px; max-width:180px; object-fit:contain; margin-bottom:6px;" />
          PROPOSAL AND AGREEMENT FOR<br>TILE INSTALLATION
          <div style="font-weight:normal; font-size:10px; margin-top:4px;">SOLD, FURNISHED AND INSTALLED BY AN AUTHORIZED CONTRACTOR OF<br>HOME DEPOT OF CANADA INC. ('HOME DEPOT').</div>
        </td>
        <td style="width:200px; vertical-align:top;">
          <div style="border:1px solid #000; padding:4px 6px; font-size:8px;">
            <div style="margin-bottom:3px;"><strong>HD STORE No.</strong> ___________________</div>
            <div style="margin-bottom:3px;"><strong>CONTRACT No.</strong> __________________</div>
          </div>
        </td>
      </tr>
    </table>
    <div style="text-align:right; font-size:10px; margin-bottom:4px;">${pageLabel}</div>
  `;

  const customerSig = signatureData?.signatureDataUrl || quote.customer_signature || '';
  const customerSigDate = signatureData?.dateSigned || quote.customer_signature_date || '';
  const repSig = quote.rep_signature || '';
  const repSigDate = quote.rep_signature_date || '';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset='utf-8'>
<title>Tile Installation — Proposal and Agreement</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 16px; margin: 0; }
  .page { width: 100%; max-width: 850px; margin: 0 auto; background: #ffffff; border: 1px solid #000; padding: 8px 14px; box-sizing: border-box; }
  .page + .page { page-break-before: always; }
  table.form-grid { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
  table.form-grid td { border: 1px solid #000; padding: 3px 4px; vertical-align: top; }
  table.form-grid td.label { width: 22%; background: #f5f5f5; font-weight: bold; }
  .section-title { font-weight: bold; margin: 10px 0 4px 0; font-size: 11px; }
  .description-box { border: 1px solid #000; min-height: 60px; padding: 4px; white-space: normal; word-wrap: break-word; overflow-wrap: break-word; overflow: visible; }
  .payment-row { display: flex; margin-top: 6px; }
  .payment-block { flex: 1; border: 1px solid #000; padding: 4px; font-size: 12px; }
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
  .terms-box { background: #fff8d0; padding: 10px 12px; font-size: 9px; line-height: 1.3; }
  .terms-box h4 { margin: 6px 0 3px 0; font-size: 10px; text-transform: uppercase; }
  .terms-box p { margin: 3px 0; }
  @media print { @page { margin: 0.4in; size: letter; } }
</style>
</head>
<body>
<div class='page'>
  ${headerHtml('PAGE 1 OF 4')}
  <table class='form-grid'>
    <tr><td class='label'>CUSTOMER NAME</td><td colspan='3'>${quote.customer_name || ''}</td></tr>
    <tr><td class='label'>INSTALLATION ADDRESS</td><td colspan='3'>${address}</td></tr>
    <tr><td class='label'>PHONE</td><td>${quote.customer_phone || ''}</td><td class='label'>EMAIL</td><td>${quote.customer_email || ''}</td></tr>
    <tr><td class='label'>CONSULTANT/CONTRACTOR NAME</td><td>${quote.sales_rep_name || ''}</td><td class='label'>COMPANY NAME</td><td>Cerastone LTD</td></tr>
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
    <tr><th>Due upon Signing — Payment (100%)</th><th class='right'>TOTAL PAYABLE</th></tr>
    <tr><td><strong>${formatCurrency(total)}</strong></td><td><strong>${formatCurrency(total)}</strong></td></tr>
  </table>
  <div class='note' style='margin-top:4px;'>Full payment of the TOTAL PAYABLE PRICE is due upon signing of this Agreement.</div>
  <div class='signature-area'>
    <p class='note'>By signing this contract, you agree to allow Home Depot to charge the Total Payable to your account per the terms above.</p>
    <div class='sig-row'>
      <div class='sig-block'>CUSTOMER SIGNATURE<br>
        ${customerSig ? `<img src='${customerSig}' style='max-height:50px;max-width:220px;display:block;background:white;border:1px solid #ccc;border-radius:4px;padding:2px;' alt='Customer Signature'/>` : '<div class=\'line\'></div>'}
        DATE SIGNED<br><div style='font-size:10px;padding-top:2px;'>${customerSigDate || ''}</div>
      </div>
      <div class='sig-block'>SERVICE PROVIDER SIGNATURE<br>
        ${repSig ? `<img src='${repSig}' style='max-height:50px;max-width:220px;display:block;background:white;border:1px solid #ccc;border-radius:4px;padding:2px;' alt='Rep Signature'/>` : '<div class=\'line\'></div>'}
        DATE SIGNED<br><div style='font-size:10px;padding-top:2px;'>${repSigDate || ''}</div>
      </div>
    </div>
  </div>
</div>
<div class='page'>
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
</div>
<div class='page'>
  ${headerHtml('PAGE 3 OF 4')}
  <div class='terms-box'>
    <h4>Authorization.</h4>
    <p>You authorize Home Depot or its agents: (1) to arrange for an independent contractor, licenced where required by law (the "Service Provider") to provide the installation of goods and services specified in this Agreement (the "Installation"); (2) to inspect the Installation; and (3) to pay the balance due, if any, to the Service Provider when the Installation is complete, from monies paid by You to Home Depot.</p>
    <h4>Installation Information.</h4>
    <p>You acknowledge that Home Depot will not install the goods listed in this Agreement, but will arrange for the Installation to be performed by the Service Provider. The Installation is limited to the description of work in this Agreement. It does not include any changes to Your electrical, gas, or plumbing systems unless specifically noted.</p>
    <h4>Responsibilities of Service Provider.</h4>
    <p>The Service Provider will complete the Installation in a workmanlike manner and in accordance with all applicable laws, codes and ordinances.</p>
    <h4>Your Responsibilities.</h4>
    <p>You agree to pay Home Depot for the Installation according to the terms of the order. You agree to give the Service Provider access to work areas during working hours and to make drinking water and sanitary facilities available. Pets must be kept under control and away from work areas.</p>
    <h4>Construction or Mechanic's Liens.</h4>
    <p>If You make all payments as required under this Agreement, no lien or other security interest will be placed against Your property by Home Depot.</p>
    <h4>Changes.</h4>
    <p>Any changes to the Installation's original scope will require You, Home Depot and the Service Provider to first sign a Change Order that will become part of this Agreement.</p>
    <h4>Warranty and Handling.</h4>
    <p>Home Depot warrants the workmanship of the Installation for one year from its completion date. Products and materials are covered exclusively by the manufacturer's warranty, if any.</p>
    <h4>Payment.</h4>
    <p>You are responsible for compliance with all of Home Depot's payment procedures. The Service Provider is not obligated to commence the Installation until this Agreement has been signed by both parties and full payment has been received per the terms above.</p>
    <h4>Costs and Expenses.</h4>
    <p>If Home Depot incurs any costs or expenses to enforce any of its rights under this Agreement or to collect any amounts due, You agree to reimburse Home Depot for all such costs and expenses, including legal fees on a substantial indemnity basis.</p>
    <h4>Taxes.</h4>
    <p>The Harmonized Sales / Goods and Services tax rate charged herein is based on information You provided to Home Depot. Should such information change, You shall reimburse Home Depot for any additional taxes due.</p>
  </div>
</div>
<div class='page'>
  ${headerHtml('PAGE 4 OF 4')}
  <div class='terms-box' style='background:#fff; border:1px solid #000; padding:10px 12px; font-size:9px; line-height:1.4;'>
    <p>You may cancel this agreement at any time during the period that ends <strong>ten (10) days</strong> after the day You receive a written copy of the agreement. You do not need to give the supplier a reason for canceling during this 10-day period.</p>
    <p>If the supplier does not make delivery within 30 days after the delivery date specified in this agreement or if the supplier does not begin performance on his, her or its obligations within 30 days after the commencement specified in this agreement, You may cancel this agreement at any time before delivery or commencement of performance. You lose the right to cancel if, after the 30-day period has expired, You agree to accept delivery or authorize commencement of performance.</p>
    <p>In addition, there are other grounds that allow You to cancel this agreement. You may also have other rights, duties and remedies at law. For more information, You may contact the Ministry of Consumer and Business Services.</p>
    <p>To cancel this agreement, You must give notice of cancellation to the supplier, at the address set out in the agreement, by means that allows You to prove the date on which You gave notice.</p>
    <h4>Returns.</h4>
    <p>Special order returns are subject to a 25% restocking charge. Custom made products such as cabinetry, countertops, flooring, roofing, windows, doors and window treatments are non-returnable and their purchase price cannot be refunded. A copy of this Proposal and Agreement must be presented to Home Depot at the time of any and all returns.</p>
    <h4>Mediation.</h4>
    <p>If Your transaction is valued over 10,000.00, You agree before taking legal action to participate in non-binding mediation using a professional mediation service acceptable to You and Home Depot. Mediation should take about half a day. Home Depot will pay for the service.</p>
    <h4>Entire Agreement and Governing Law.</h4>
    <p>This Agreement constitutes the entire Agreement for the purchase of the goods and services listed and it supersedes all prior negotiations or representations. This Agreement shall be governed by the law of the province where the Installation is to take place.</p>
  </div>
  <div class='sig-row' style='margin-top:24px;'>
    <div class='sig-block'>CUSTOMER SIGNATURE<br>
      ${customerSig ? `<img src='${customerSig}' style='max-height:50px;max-width:220px;display:block;background:white;border:1px solid #ccc;border-radius:4px;padding:2px;' alt='Customer Signature'/>` : '<div class=\'line\'></div>'}
      DATE SIGNED<br><div style='font-size:10px;padding-top:2px;'>${customerSigDate || ''}</div>
    </div>
    <div class='sig-block'>SERVICE PROVIDER SIGNATURE<br>
      ${repSig ? `<img src='${repSig}' style='max-height:50px;max-width:220px;display:block;background:white;border:1px solid #ccc;border-radius:4px;padding:2px;' alt='Rep Signature'/>` : '<div class=\'line\'></div>'}
      DATE SIGNED<br><div style='font-size:10px;padding-top:2px;'>${repSigDate || ''}</div>
    </div>
  </div>
  <div class='footer'>WHITE – HOME DEPOT&nbsp;&nbsp;&nbsp;&nbsp;YELLOW – CUSTOMER ACCEPTANCE</div>
</div>
</body>
</html>`;
}