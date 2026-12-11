// deno-lint-ignore-file no-undef
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { isQuebec, buildQuebecContractHTML } from '../../shared/quebecContract.ts';
import { localizeQuoteServicesFr } from '../../shared/catalogFrench.ts';
import { resolveContractLink } from '../../shared/quoteAccessLinks.ts';
import { resolveQuoteSnapshot } from '../../shared/quoteSnapshot.ts';
import { bobMoultonContractDate, bobMoultonCommencementDate } from '../../shared/bobMoultonContractDates.ts';

const DOCRAPTOR_API_KEY = Deno.env.get('DOCRAPTOR_API_KEY');

const STAFF_ROLES = [
  'admin', 'sales_manager', 'scheduling', 'finance', 'contract_admin',
  'po_orderer', 'project_manager', 'data_admin', 'hr',
];

Deno.serve(async (req) => {
  try {
    const { quote_id, token } = await req.json().catch(() => ({} as any)) || {};

    if (!quote_id) {
      return Response.json({ error: 'Missing quote_id' }, { status: 400 });
    }

    const base44 = createClientFromRequest(req);

    // This endpoint serves a customer's contract, and it is reachable without a
    // login. Access is therefore proven, never assumed: the caller either holds
    // the quote's own link token, or is a signed-in user entitled to this quote.
    // A quote id on its own grants nothing.
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    let authorized = false;
    if (token && typeof token === 'string') {
      authorized = !!(await resolveContractLink(base44, quote_id, token))
        || !!(await resolveQuoteSnapshot(base44, token, quote_id));
    } else if (user) {
      const visible = await base44.asServiceRole.entities.Quote
        .get(quote_id)
        .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
      authorized = !!visible && (
        STAFF_ROLES.includes(user.role) ||
        visible.customer_email === user.email ||
        visible.sales_rep_email === user.email ||
        visible.created_by_id === user.id
      );
    }
    if (!authorized) {
      return Response.json({ error: 'Not authorized to view this contract' }, { status: 403 });
    }

    // Fetch quote and line items as service role (the token above is the check)
    const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quote_id });
    const quote = quotes[0];
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    // Once the contract is fully signed (both signatures) or a signed copy was
    // uploaded, the contract is LOCKED: always serve the frozen PDF so any later
    // Quote Builder edits can never change the original signed contract.
    const fullySigned = (quote.customer_signature && quote.rep_signature) || !!quote.signed_contract_url;
    if (fullySigned && quote.signed_contract_url) {
      return Response.json({ file_url: quote.signed_contract_url });
    }

    const services = await base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id });
    const materials = await base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id });

    // A Quebec / French contract prints the reviewed French catalog wording for
    // its line items. If the catalog cannot be read, the English wording is kept.
    let frenchServices = services;
    try {
      frenchServices = await localizeQuoteServicesFr(base44, quote, services);
    } catch (_) { /* keep the English line items */ }

    const formatCurrency = (n) => {
      const num = parseFloat(n) || 0;
      return new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(num);
    };

    const total = quote.total || 0;
    const subtotal = quote.subtotal || 0;
    const taxAmount = quote.tax_amount || 0;
    const payment1 = total * 0.40;
    const payment2 = total * 0.40;
    const payment3 = total * 0.20;
    const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/3e0fbc937_image.png';
    const address = quote.customer_address || '';

    const getDesc = (s) => s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name || '';

    // Exclude AFS Service Archive snapshots (parent-service mirrors stored on
    // AFS add-on quotes for configurator round-tripping) — they are record-keeping
    // only and must never appear on the rendered contract.
    const validServices = services.filter(s => s.line_item_name && s.service_type !== 'AFS Service Archive');
    const validMaterials = materials.filter(m => m.material && m.source !== 'AFS Archive');

    const serviceDescHtml = validServices.map(s => {
      const d = getDesc(s);
      return `${s.line_item_name}${d !== s.line_item_name ? ' – ' + d : ''}<br>`;
    }).join('');

    // A material is priced EITHER by unit price OR by allowance: a quote priced
    // with unit prices carries a material_allowance of 0, so reading the
    // allowance alone printed $0.00 for every line. Use the unit price when
    // there is one and fall back to the allowance.
    const materialRowsHtml = validMaterials.map(m => {
      const qty = m.quantity || 1;
      const unitPrice = Number(m.unit_price || 0);
      const allowance = Number(m.material_allowance || 0);
      const lineAmount = unitPrice > 0 ? unitPrice * qty : allowance * qty;
      return `<tr><td>${qty}</td><td>${m.sku || ''}</td><td><strong>${m.material}</strong></td><td>${formatCurrency(lineAmount)}</td></tr>`;
    }).join('');

    const isAlberta = quote.region === 'Calgary' || quote.region === 'Edmonton';
    const isBC = ['british columbia','bc','vancouver mainland','vancouver - mainland','victoria','kelowna'].includes((quote.region || '').toLowerCase());
    const gstAmount = (isAlberta || isBC) ? (subtotal * 0.05) : taxAmount;
    const bcPstAmount = isBC ? Math.max(0, (taxAmount || subtotal * 0.12) - gstAmount) : 0;

    // Tile-install jobs use a dedicated Cera Stone contract with a single full
    // payment due upon signing, instead of the regional HD form.
    const isTileInstall = quote.renovation_type === 'Tile Install';
    // Bob Moulton contracts print the date the contract was actually sent, and a
    // commencement date seven weeks after it.
    const bobMoultonDate = bobMoultonContractDate(quote);
    const bobMoultonCommencement = bobMoultonCommencementDate(quote);
    const tileLogoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/a5642727c_image.png';
    const hdLogoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/1ee799ab9_image.png';

    const contractHtml = (isQuebec(quote.region) && !isTileInstall) ? buildQuebecContractHTML(quote, frenchServices, materials) : isTileInstall ? `<!DOCTYPE html>
<html>
<head>
<meta charset='utf-8'>
<title>Tile Installation — Proposal and Agreement</title>
<style>
  @page { size: letter; margin: 0.4in; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; margin: 0; }
  .page { width: 100%; background: #ffffff; border: 1px solid #000; padding: 8px 14px; box-sizing: border-box; page-break-after: always; }
  .header-row { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px; }
  .logo-box { border: 1px solid #000; padding: 4px 5px; text-align: center; }
  .title-block { text-align: center; flex: 1; font-weight: bold; font-size: 14px; padding: 0 10px; }
  .title-block small { display: block; font-weight: normal; font-size: 10px; margin-top: 4px; }
  .top-right-box { border: 1px solid #000; padding: 2px 4px; font-size: 8px; min-width: 190px; }
  table.form-grid { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
  table.form-grid td { border: 1px solid #000; padding: 3px 4px; vertical-align: top; }
  table.form-grid td.label { width: 22%; background: #f5f5f5; font-weight: bold; }
  .section-title { font-weight: bold; margin: 10px 0 4px 0; font-size: 11px; }
  .description-box { border: 1px solid #000; min-height: 60px; padding: 4px; }
  .totals-table { width: 100%; border-collapse: collapse; margin-top: 4px; margin-bottom: 4px; }
  .totals-table th, .totals-table td { border: 1px solid #000; padding: 3px 4px; font-size: 12px; }
  .totals-table th { background: #f5f5f5; text-align: left; }
  .sig-row { display: flex; justify-content: space-between; margin-top: 12px; font-size: 10px; }
  .sig-block { width: 48%; }
  .line { border-bottom: 1px solid #000; height: 20px; margin-bottom: 4px; }
  .products-table { width: 100%; border-collapse: collapse; margin-top: 12px; margin-bottom: 12px; }
  .products-table th, .products-table td { border: 1px solid #000; padding: 3px 4px; font-size: 10px; }
  .products-table th { background: #f5f5f5; }
  .terms-box { background: #fff8d0; padding: 10px 12px; font-size: 9px; line-height: 1.4; }
  .terms-box h4 { margin: 6px 0 3px 0; font-size: 10px; text-transform: uppercase; }
  .terms-box p { margin: 3px 0; }
</style>
</head>
<body>
<div class='page'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 1 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'><img src='${tileLogoUrl}' alt='Cera Stone Ltd.' style='height:68px; max-width:158px; object-fit:contain;' /></div>
    <div class='title-block'><img src='${hdLogoUrl}' alt='The Home Depot' style='height:38px; max-width:170px; object-fit:contain; display:block; margin:0 auto 4px;' />PROPOSAL AND AGREEMENT FOR<br>TILE INSTALLATION<small>SOLD, FURNISHED AND INSTALLED BY AN AUTHORIZED CONTRACTOR OF<br>HOME DEPOT OF CANADA INC. ('HOME DEPOT').</small></div>
    <div class='top-right-box'><div><strong>HD STORE No.</strong> ___________________</div><div><strong>CONTRACT No.</strong> __________________</div></div>
  </div>
  <table class='form-grid'>
    <tr><td class='label'>CUSTOMER NAME</td><td colspan='3'>${quote.customer_name || ''}</td></tr>
    <tr><td class='label'>INSTALLATION ADDRESS</td><td colspan='3'>${address}</td></tr>
    <tr><td class='label'>PHONE</td><td>${quote.customer_phone || ''}</td><td class='label'>EMAIL</td><td>${quote.customer_email || ''}</td></tr>
    <tr><td class='label'>CONSULTANT/CONTRACTOR NAME</td><td>${quote.sales_rep_name || ''}</td><td class='label'>COMPANY NAME</td><td>Cerastone LTD</td></tr>
    <tr><td class='label'>PHONE No.</td><td>O:1-888-510-7366${quote.sales_rep_phone ? ' C:' + quote.sales_rep_phone : ''}</td><td class='label'>STORE</td><td>${quote.store_name || ''}${quote.store_number ? ' #' + quote.store_number : ''}</td></tr>
  </table>
  <div class='section-title'>DESCRIPTION OF MATERIALS AND WORK TO BE PERFORMED</div>
  <div class='description-box'>${serviceDescHtml}</div>
  <div style='margin-top:6px;'>
    <div style='border:1px solid #000; padding:4px; font-size:10px; margin-bottom:6px;'><strong>Price quoted will be valid for 30 days.</strong> SUB TOTAL ${formatCurrency(subtotal)} &nbsp; HST ${formatCurrency(taxAmount)} &nbsp; <strong>TOTAL ${formatCurrency(total)}</strong></div>
  </div>
  <table class='totals-table'>
    <tr><th>Due upon Signing — Payment (100%)</th><th style='text-align:right;'>TOTAL PAYABLE</th></tr>
    <tr><td><strong>${formatCurrency(total)}</strong></td><td><strong>${formatCurrency(total)}</strong></td></tr>
  </table>
  <div style='font-size:9px; margin-top:4px;'>Full payment of the TOTAL PAYABLE PRICE is due upon signing of this Agreement.</div>
  <div class='sig-row'>
    <div class='sig-block'>CUSTOMER SIGNATURE<br>${quote.customer_signature ? `<img src='${quote.customer_signature}' style='max-height:40px;max-width:200px;display:block;background:white;border-bottom:1px solid #000;' alt='Customer Signature'/>` : '<div class=\'line\'></div>'}DATE SIGNED<br><div style='font-size:10px;'>${quote.customer_signature_date || ''}</div></div>
    <div class='sig-block'>SERVICE PROVIDER SIGNATURE<br>${quote.rep_signature ? `<img src='${quote.rep_signature}' style='max-height:40px;max-width:200px;display:block;background:white;border-bottom:1px solid #000;' alt='Rep Signature'/>` : '<div class=\'line\'></div>'}DATE SIGNED<br><div style='font-size:10px;'>${quote.rep_signature_date || ''}</div></div>
  </div>
</div>
<div class='page'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 2 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'><img src='${tileLogoUrl}' alt='Cera Stone Ltd.' style='height:68px; max-width:158px; object-fit:contain;' /></div>
    <div class='title-block'><img src='${hdLogoUrl}' alt='The Home Depot' style='height:38px; max-width:170px; object-fit:contain; display:block; margin:0 auto 4px;' />PROPOSAL AND AGREEMENT FOR<br>TILE INSTALLATION</div>
  </div>
  <div class='section-title'>DESCRIPTION OF PRODUCTS AND SERVICES TO BE PROVIDED:</div>
  <table class='products-table'>
    <tr><th style='width:130px;'>SKU / MODEL #</th><th>DESCRIPTION</th><th style='width:130px;'>ALLOWANCE</th></tr>
    ${materialRowsHtml || '<tr><td colspan="3" style="text-align:center;color:#888;">No materials listed.</td></tr>'}
  </table>
</div>
<div class='page'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 3 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'><img src='${tileLogoUrl}' alt='Cera Stone Ltd.' style='height:68px; max-width:158px; object-fit:contain;' /></div>
    <div class='title-block'><img src='${hdLogoUrl}' alt='The Home Depot' style='height:38px; max-width:170px; object-fit:contain; display:block; margin:0 auto 4px;' />PROPOSAL AND AGREEMENT FOR<br>TILE INSTALLATION<small>TERMS AND CONDITIONS</small></div>
  </div>
  <div class='terms-box'>
    <h4>Authorization.</h4>
    <p>You authorize Home Depot or its agents: (1) to arrange for an independent contractor (the "Service Provider") to provide the installation of goods and services specified in this Agreement; (2) to inspect the Installation; and (3) to pay the balance due, if any, to the Service Provider when the Installation is complete.</p>
    <h4>Installation Information.</h4>
    <p>You acknowledge that Home Depot will not install the goods listed in this Agreement, but will arrange for the Installation to be performed by the Service Provider. The Installation is limited to the description of work in this Agreement.</p>
    <h4>Responsibilities of Service Provider.</h4>
    <p>The Service Provider will complete the Installation in a workmanlike manner and in accordance with all applicable laws, codes and ordinances.</p>
    <h4>Your Responsibilities.</h4>
    <p>You agree to pay Home Depot for the Installation according to the terms of the order and to give the Service Provider access to work areas during working hours.</p>
    <h4>Warranty and Handling.</h4>
    <p>Home Depot warrants the workmanship of the Installation for one year from its completion date. Products and materials are covered exclusively by the manufacturer's warranty, if any.</p>
    <h4>Payment.</h4>
    <p>You are responsible for compliance with all of Home Depot's payment procedures. Full payment of the Total Payable is due upon signing. The Service Provider is not obligated to commence the Installation until this Agreement has been signed by both parties.</p>
    <h4>Costs and Expenses.</h4>
    <p>If Home Depot incurs any costs or expenses to enforce any of its rights under this Agreement or to collect any amounts due, You agree to reimburse Home Depot for all such costs and expenses, including legal fees.</p>
    <h4>Taxes.</h4>
    <p>The Harmonized Sales / Goods and Services tax rate charged herein is based on information You provided to Home Depot. Should such information change, You shall reimburse Home Depot for any additional taxes due.</p>
  </div>
</div>
<div class='page'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 4 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'><img src='${tileLogoUrl}' alt='Cera Stone Ltd.' style='height:68px; max-width:158px; object-fit:contain;' /></div>
    <div class='title-block'><img src='${hdLogoUrl}' alt='The Home Depot' style='height:38px; max-width:170px; object-fit:contain; display:block; margin:0 auto 4px;' />PROPOSAL AND AGREEMENT FOR<br>TILE INSTALLATION<small>YOUR RIGHTS UNDER THE CONSUMER PROTECTION ACT, 2002</small></div>
  </div>
  <div class='terms-box' style='background:#fff; border:1px solid #000; padding:10px 12px; font-size:9px; line-height:1.4;'>
    <p>You may cancel this agreement at any time during the period that ends <strong>ten (10) days</strong> after the day You receive a written copy of the agreement. You do not need to give the supplier a reason for canceling during this 10-day period.</p>
    <p>If the supplier does not make delivery within 30 days after the delivery date specified in this agreement, You may cancel this agreement at any time before delivery or commencement of performance. You lose the right to cancel if, after the 30-day period has expired, You agree to accept delivery or authorize commencement of performance.</p>
    <p>To cancel this agreement, You must give notice of cancellation to the supplier, at the address set out in the agreement, by means that allows You to prove the date on which You gave notice.</p>
    <h4>Returns.</h4>
    <p>Special order returns are subject to a 25% restocking charge. Custom made products such as cabinetry, countertops, flooring, roofing, windows, doors and window treatments are non-returnable and their purchase price cannot be refunded.</p>
    <h4>Mediation.</h4>
    <p>If Your transaction is valued over $10,000.00, You agree before taking legal action to participate in non-binding mediation using a professional mediation service acceptable to You and Home Depot. Home Depot will pay for the service.</p>
    <h4>Entire Agreement and Governing Law.</h4>
    <p>This Agreement constitutes the entire Agreement for the purchase of the goods and services listed. This Agreement shall be governed by the law of the province where the Installation is to take place.</p>
  </div>
  <div class='sig-row'>
    <div class='sig-block'>CUSTOMER SIGNATURE<br>${quote.customer_signature ? `<img src='${quote.customer_signature}' style='max-height:40px;max-width:200px;display:block;background:white;border-bottom:1px solid #000;' alt='Customer Signature'/>` : '<div class=\'line\'></div>'}DATE SIGNED<br><div style='font-size:10px;'>${quote.customer_signature_date || ''}</div></div>
    <div class='sig-block'>SERVICE PROVIDER SIGNATURE<br>${quote.rep_signature ? `<img src='${quote.rep_signature}' style='max-height:40px;max-width:200px;display:block;background:white;border-bottom:1px solid #000;' alt='Rep Signature'/>` : '<div class=\'line\'></div>'}DATE SIGNED<br><div style='font-size:10px;'>${quote.rep_signature_date || ''}</div></div>
  </div>
</div>
</body>
</html>` : isBC ? `<!DOCTYPE html>
<html>
<head>
<meta charset='utf-8'>
<title>British Columbia — Installation Services Proposal and Agreement</title>
<style>
  @page { size: letter; margin: 0.4in; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 10px; margin: 0; background: #fff; color: #111; }
  .page { width: 100%; background: #fff; border: 1px solid #000; padding: 14px 18px; box-sizing: border-box; page-break-after: always; }
  table { border-collapse: collapse; }
  .fg td { border: 1px solid #999; padding: 4px 6px; vertical-align: top; font-size: 10px; }
  .fg td.lbl { background: #f0f0f0; font-weight: 700; font-size: 9px; width: 150px; }
  .terms-h { font-weight: 800; font-size: 11px; margin: 10px 0 4px 0; }
  .terms-p { font-size: 10px; line-height: 1.5; margin: 4px 0; text-align: justify; }
  .notice { text-align: center; font-weight: 800; font-size: 11px; border: 2px solid #000; padding: 5px; margin: 8px 0; }
  .sig-line { display: inline-block; border-bottom: 1px solid #000; min-width: 200px; height: 14px; }
</style>
</head>
<body>
<div class="page">
  <div style="text-align:center;font-size:14px;font-weight:800;">Home Depot of Canada Inc.</div>
  <div style="text-align:center;font-size:9px;color:#555;margin-bottom:6px;">Customer Inquiries: 1-800-628-0525</div>
  <div style="text-align:center;font-size:12px;font-weight:800;text-transform:uppercase;margin-bottom:8px;">Installation Services Proposal and Agreement</div>
  <div style="text-align:right;font-size:9px;margin-bottom:4px;"><strong>British Columbia</strong></div>
  <div class="notice">SEE "BRITISH COLUMBIA CONSUMER'S RIGHT TO CANCEL" NOTICE ON PAGE 5 OF THIS AGREEMENT</div>
  <div style="font-weight:700;font-size:11px;margin:8px 0 4px 0;">Service Provider</div>
  <table class="fg" style="width:100%;margin-bottom:6px;">
    <tr><td class="lbl">NAME OF SERVICE PROVIDER</td><td>Tri Coast Renovations</td><td class="lbl">HOME DEPOT STORE NO.</td><td>${quote.store_number || ''}</td></tr>
    <tr><td class="lbl">AUTHORIZED REPRESENTATIVE</td><td>${quote.sales_rep_name || ''}</td><td class="lbl">DATE</td><td>${quote.quote_date || ''}</td></tr>
    <tr><td class="lbl">SERVICE PROVIDER ADDRESS</td><td>4 Abacus Rd, Brampton, ON L6T 5J6</td><td class="lbl">PHONE NO.</td><td>O: 1-888-510-7366${quote.sales_rep_phone ? ' C: ' + quote.sales_rep_phone : ''}</td></tr>
    <tr><td class="lbl">QUOTE / CONTRACT NO.</td><td>${quote.quote_number || ''}</td><td class="lbl">EMAIL</td><td>${quote.sales_rep_email || ''}</td></tr>
  </table>
  <div style="font-weight:700;font-size:11px;margin:8px 0 4px 0;">Customer Information</div>
  <table class="fg" style="width:100%;margin-bottom:6px;">
    <tr><td class="lbl">CUSTOMER NAME</td><td colspan="3">${quote.customer_name || ''}</td></tr>
    <tr><td class="lbl">INSTALLATION ADDRESS</td><td colspan="3">${address}</td></tr>
    <tr><td class="lbl">CITY</td><td>${(address.split(',')[1]||'').trim()}</td><td class="lbl">PROVINCE</td><td>British Columbia</td></tr>
    <tr><td class="lbl">PHONE NUMBER</td><td>${quote.customer_phone || ''}</td><td class="lbl">CUSTOMER EMAIL</td><td>${quote.customer_email || ''}</td></tr>
  </table>
  <div style="font-weight:700;font-size:11px;margin:8px 0 4px 0;">Price and Payment Schedule</div>
  <table class="fg" style="width:100%;margin-bottom:6px;">
    <tr><td class="lbl">GOODS & SERVICES TOTAL</td><td>${formatCurrency(subtotal)}</td><td class="lbl">SUB TOTAL</td><td>${formatCurrency(subtotal)}</td></tr>
    <tr><td class="lbl">GST (5%)</td><td>${formatCurrency(gstAmount)}</td><td class="lbl">PST (7%)</td><td>${formatCurrency(bcPstAmount)}</td></tr>
    <tr><td class="lbl">TOTAL PAYABLE PRICE</td><td><strong>${formatCurrency(total)}</strong></td><td class="lbl">PAYMENT UPON COMPLETION</td><td>${formatCurrency(total * 0.20)}</td></tr>
    <tr><td class="lbl">INITIAL PAYMENT (AT SIGNING)</td><td>${formatCurrency(total * 0.40)}</td><td class="lbl">PAYMENT AT JOB START</td><td>${formatCurrency(total * 0.40)}</td></tr>
  </table>
  <div style="font-size:9px;border:1px solid #999;padding:5px;">Full payment of the TOTAL PAYABLE PRICE is due upon completion of the Installation Services.</div>
  <div style="font-weight:700;font-size:11px;margin:8px 0 4px 0;">Anticipated Installation Schedule</div>
  <table class="fg" style="width:100%;margin-bottom:6px;">
    <tr><td class="lbl">APPROX. INSTALLATION START DATE</td><td>${quote.site_visit_date || ''}</td><td class="lbl">APPROX. FINISH DATE</td><td>${quote.projected_duration || ''}</td></tr>
    <tr><td class="lbl">PLACE OF DELIVERY</td><td colspan="3">${address || 'Same as Installation Address'}</td></tr>
  </table>
  <div style="font-size:9px;font-style:italic;color:#555;">All dates are approximate and subject to change.</div>
  <table class="fg" style="width:100%;margin-top:10px;">
    <tr><td class="lbl">CUSTOMER NAME (PRINT)</td><td>${quote.customer_printed_name || quote.customer_name || ''}</td><td class="lbl">DATE</td><td>${quote.customer_signature_date || ''}</td></tr>
    <tr><td class="lbl">CUSTOMER SIGNATURE</td><td>${quote.customer_signature ? `<img src='${quote.customer_signature}' style='max-height:30px;display:inline-block;background:white;border-bottom:1px solid #000;'/>` : '<span class="sig-line"></span>'}</td><td class="lbl">REP SIGNATURE</td><td>${quote.rep_signature ? `<img src='${quote.rep_signature}' style='max-height:30px;display:inline-block;background:white;border-bottom:1px solid #000;'/>` : '<span class="sig-line"></span>'}</td></tr>
    <tr><td class="lbl">REP SIGNATURE DATE</td><td>${quote.rep_signature_date || ''}</td><td class="lbl">ADDRESS SIGNED</td><td>${address}</td></tr>
  </table>
</div>
<div class="page">
  <div style="text-align:center;font-size:14px;font-weight:800;">Home Depot of Canada Inc. — Installation Services Proposal and Agreement</div>
  <div style="text-align:right;font-size:9px;margin-bottom:6px;">Page 2 of 5 &nbsp; <strong>British Columbia</strong></div>
  <div class="terms-h">Electronic Records Authorization</div>
  <p class="terms-p">You are entitled to a paper copy of this Agreement if You choose. If You consent to an e-mailed copy, Your consent applies to this Agreement and all subsequent documents. By contacting Your Service Provider, You may update your email address, withdraw Your consent, or obtain a paper copy at no charge.</p>
  <p class="terms-p">By initialing this paragraph, I consent to receive only electronic records related to this Agreement. &nbsp; <strong>INITIAL: ___</strong></p>
  <div class="terms-h">Privacy Notice</div>
  <p class="terms-p">Home Depot and/or the Service Provider will collect, use, and disclose Your personal information as set out in Home Depot's privacy policy, accessible at homedepot.ca/privacy.</p>
  <div class="terms-h">Customer-Initiated Appointment Confirmation</div>
  <p class="terms-p">I confirm that I requested and invited Home Depot and/or the Service Provider to attend at the Address to discuss and/or provide a quote for the project requested by me. I further confirm that neither Home Depot, the Service Provider, nor any representative thereof, solicited me for the purposes of this project.</p>
  <p class="terms-p">By initialing this paragraph, You acknowledge and agree to the above. &nbsp; <strong>INITIAL: ___</strong></p>
  <div class="terms-h">Scope of Work — Description of Services to be Performed</div>
  <table style="width:100%;border-collapse:collapse;margin-top:4px;">
    <tr style="background:#222;color:#fff;"><th style="border:1px solid #999;padding:5px 6px;font-size:10px;">DESCRIPTION</th><th style="border:1px solid #999;padding:5px 6px;font-size:10px;width:100px;text-align:right;">AMOUNT $</th></tr>
    ${validServices.map(s => `<tr><td style="border:1px solid #999;padding:4px 6px;font-size:10px;">${s.line_item_name}${(s.description||'') && s.description !== s.line_item_name ? '<br/>'+s.description : ''}</td><td style="border:1px solid #999;padding:4px 6px;text-align:right;font-size:10px;">${formatCurrency(s.total_price || (s.unit_price||0)*(s.quantity||1))}</td></tr>`).join('') || '<tr><td colspan="2" style="border:1px solid #999;padding:8px;text-align:center;color:#888;">No services listed.</td></tr>'}
    <tr><td style="border:1px solid #999;padding:5px 6px;font-weight:800;text-align:right;">SUBTOTAL $</td><td style="border:1px solid #999;padding:5px 6px;text-align:right;font-weight:800;">${formatCurrency(subtotal)}</td></tr>
  </table>
  ${quote.notes ? `<div style="margin-top:8px;font-size:10px;"><strong>Additional Information:</strong><br/>${quote.notes.replace(/\n/g,'<br/>')}</div>` : ''}
</div>
<div class="page">
  <div style="text-align:center;font-size:14px;font-weight:800;">Home Depot of Canada Inc. — Installation Services Proposal and Agreement</div>
  <div style="text-align:right;font-size:9px;margin-bottom:6px;">Page 3 of 5 &nbsp; <strong>British Columbia</strong></div>
  <div style="font-weight:700;font-size:11px;margin-bottom:4px;">List of Purchased Products (including SKU and description)</div>
  <table style="width:100%;border-collapse:collapse;">
    <tr style="background:#222;color:#fff;"><th style="border:1px solid #999;padding:5px 6px;font-size:10px;width:120px;">SKU</th><th style="border:1px solid #999;padding:5px 6px;font-size:10px;">DESCRIPTION</th><th style="border:1px solid #999;padding:5px 6px;font-size:10px;width:100px;text-align:right;">AMOUNT $</th></tr>
    ${materialRowsHtml || '<tr><td colspan="3" style="border:1px solid #999;padding:8px;text-align:center;color:#888;">No purchased products listed.</td></tr>'}
  </table>
</div>
<div class="page">
  <div style="text-align:center;font-size:14px;font-weight:800;">Home Depot of Canada Inc. — Installation Services Proposal and Agreement</div>
  <div style="text-align:right;font-size:9px;margin-bottom:6px;">Page 4 of 5 &nbsp; <strong>British Columbia</strong></div>
  <div style="text-align:center;font-weight:800;font-size:12px;margin:6px 0 8px 0;">TERMS AND CONDITIONS</div>
  <div class="terms-h">Authorization</div>
  <p class="terms-p">You authorize Home Depot or its agents: (1) to arrange for an independent contractor (the "Service Provider") to provide the installation specified in this Agreement; (2) to inspect the Installation; and (3) to pay the balance due, if any, to the Service Provider when the Installation is complete.</p>
  <div class="terms-h">Installation Information</div>
  <p class="terms-p">Home Depot will arrange for the Installation to be performed by the Service Provider. The Installation is limited to the description of work in this Agreement.</p>
  <div class="terms-h">Responsibilities of Service Provider</div>
  <p class="terms-p">The Service Provider will complete the Installation in a workmanlike manner and in accordance with all applicable laws, codes and ordinances.</p>
  <div class="terms-h">Your Responsibilities</div>
  <p class="terms-p">You agree to pay Home Depot for the Installation according to the terms of the order and to give the Service Provider access to work areas during working hours.</p>
  <div class="terms-h">Warranty and Handling</div>
  <p class="terms-p">Home Depot warrants the workmanship of the Installation for one year from its completion date. Products and materials are covered exclusively by the manufacturer's warranty, if any.</p>
  <div class="terms-h">Payment</div>
  <p class="terms-p">You are responsible for compliance with all of Home Depot's payment procedures. The Service Provider is not obligated to commence the Installation until this Agreement has been signed by both parties.</p>
  <div class="terms-h">Costs and Expenses</div>
  <p class="terms-p">If Home Depot incurs any costs or expenses to enforce its rights or collect any amounts due, You agree to reimburse Home Depot for all such costs and expenses, including legal fees on a substantial indemnity basis.</p>
  <div class="terms-h">Taxes</div>
  <p class="terms-p">The Goods and Services tax and Provincial Sales tax rates charged herein are based on information You provided to Home Depot. Should such information change, You shall reimburse Home Depot for any additional taxes due.</p>
  <div class="terms-h">Returns</div>
  <p class="terms-p">Special order returns are subject to a 15% restocking charge. Custom made products are non-returnable. A copy of this Proposal and Agreement must be presented to Home Depot at the time of any and all returns.</p>
  <div class="terms-h">Mediation</div>
  <p class="terms-p">If Your transaction is valued over $10,000.00, You agree before taking legal action to participate in non-binding mediation. Home Depot will pay for the service.</p>
  <div class="terms-h">Entire Agreement and Governing Law</div>
  <p class="terms-p">This Agreement constitutes the entire Agreement for the purchase of the goods and services listed and shall be governed by the law of the province where the Installation is to take place.</p>
</div>
<div class="page">
  <div style="text-align:center;font-size:14px;font-weight:800;">Home Depot of Canada Inc. — Installation Services Proposal and Agreement</div>
  <div style="text-align:right;font-size:9px;margin-bottom:6px;">Page 5 of 5 &nbsp; <strong>British Columbia</strong></div>
  <div style="text-align:center;font-weight:800;font-size:12px;margin:6px 0 10px 0;">BRITISH COLUMBIA — CONSUMER'S RIGHT TO CANCEL</div>
  <div style="border:2px solid #000;padding:12px 14px;">
    <p class="terms-p" style="font-size:11px;"><strong>This is a contract to which the Business Practices and Consumer Protection Act applies.</strong></p>
    <p class="terms-p" style="font-size:11px;">You may cancel this contract from the day you enter the contract until <strong>10 days</strong> after you receive a copy of this contract. You do not need a reason to cancel.</p>
    <p class="terms-p" style="font-size:11px;">If you do not receive the goods or services within 30 days of the date stated in the contract, you may cancel this contract within one year of the contract date. You lose that right if you accept delivery after the 30 days. There are other grounds for extended cancellation.</p>
    <p class="terms-p" style="font-size:11px;">If you cancel this contract, the seller has 15 days to refund your money and any trade-in, or the cash value of the trade-in. You must then return the goods.</p>
    <p class="terms-p" style="font-size:11px;">To cancel, you must give notice of cancellation at the address in this contract by a method that will allow you to prove that you gave notice, including registered mail, electronic mail, facsimile or personal delivery.</p>
    <p class="terms-p" style="font-size:11px;">If you send the notice of cancellation by mail, facsimile or electronic mail, it doesn't matter if the seller receives the notice within the required period as long as you sent it within the required period.</p>
    <p class="terms-p" style="font-size:11px;"><strong>Address for notice:</strong> See the header on page 1 of this Agreement.</p>
  </div>
</div>
</body>
</html>` : isAlberta ? `<!DOCTYPE html>
<html>
<head>
<meta charset='utf-8'>
<title>Alberta — Home Services Proposal and Agreement</title>
<style>
  @page { size: letter; margin: 0.4in; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 10px; margin: 0; background: #fff; color: #111; }
  .page { width: 100%; background: #fff; border: 1px solid #000; padding: 14px 18px; box-sizing: border-box; page-break-after: always; }
  table { border-collapse: collapse; }
  .fg td { border: 1px solid #999; padding: 4px 6px; vertical-align: top; font-size: 10px; }
  .fg td.lbl { background: #f0f0f0; font-weight: 700; font-size: 9px; width: 110px; }
  .desc-box { border: 1px solid #999; min-height: 80px; padding: 6px; font-size: 10px; }
  .totals-row { display: flex; justify-content: space-between; padding: 3px 0; border-bottom: 1px solid #eee; font-size: 10px; }
  .terms-h { font-weight: 800; font-size: 10px; margin: 8px 0 3px 0; }
  .terms-p { font-size: 9px; line-height: 1.5; margin: 3px 0; text-align: justify; }
</style>
</head>
<body>
<div class="page">
  <div style="text-align:center; font-size:14px; font-weight:800; margin-bottom:4px;">Home Depot of Canada Inc.</div>
  <div style="text-align:center; font-size:9px; color:#555; margin-bottom:8px;">400-1 Concorde Gate | Toronto, Ontario M3C 4H9 | Phone: 1-800-628-0525</div>
  <div style="text-align:center; font-size:13px; font-weight:800; text-transform:uppercase; margin-bottom:10px;">Proposal and Agreement for Home Services</div>
  <div style="text-align:right; font-size:9px; margin-bottom:6px;">Page 1 of 4 &nbsp; <strong>Alberta Prepaid Contractor's License #351990</strong></div>
  <table class="fg" style="width:100%;margin-bottom:6px;">
    <tr><td class="lbl">CUSTOMER NAME</td><td colspan="3">${quote.customer_name||''}</td><td class="lbl">INSTALLATION ADDRESS</td><td colspan="3">${address}</td></tr>
    <tr><td class="lbl">DAY PHONE</td><td>${quote.customer_phone||''}</td><td class="lbl">EMAIL</td><td colspan="5">${quote.customer_email||''}</td></tr>
    <tr><td class="lbl">SERVICE PROVIDER REP</td><td>${quote.sales_rep_name||''}</td><td class="lbl">COMPANY</td><td colspan="2">Tri Coast Renovations</td><td class="lbl">PHONE</td><td colspan="2">1-888-510-7366</td></tr>
    <tr><td class="lbl">STORE</td><td colspan="7">${quote.store_name||''}${quote.store_number?' #'+quote.store_number:''}</td></tr>${bobMoultonDate ? `<tr><td class="lbl">CONTRACT DATE</td><td colspan="7">${bobMoultonDate}</td></tr>` : ''}
  </table>
  <div style="font-weight:700;font-size:10px;margin-bottom:4px;">DETAILED DESCRIPTION OF PRODUCTS PURCHASED AND SERVICES TO BE PERFORMED</div>
  <div class="desc-box">${serviceDescHtml}</div>
  <table style="width:100%;margin-top:8px;border-collapse:collapse;">
    <tr>
      <td style="width:45%;border:1px solid #999;padding:8px;font-size:9px;">Price quoted will be valid for a period of <strong>30 days</strong> from the proposal date of this contract.<br/><br/><em>Note: The Commencement Date and Completion Date are estimates only.</em></td>
      <td style="width:25%;border:1px solid #999;padding:6px;">
        <div style="font-weight:700;font-size:9px;border-bottom:1px solid #ccc;margin-bottom:6px;">COMMENCEMENT DATE</div>
        <div style="margin-bottom:14px;">${bobMoultonCommencement || '&nbsp;'}</div>
        <div style="font-weight:700;font-size:9px;border-bottom:1px solid #ccc;margin-bottom:6px;">COMPLETION DATE</div>
        <div>&nbsp;</div>
      </td>
      <td style="width:30%;border:1px solid #999;padding:6px;">
        <div class="totals-row"><span>PRODUCTS AND SERVICES</span><span>${formatCurrency(subtotal)}</span></div>
        <div class="totals-row"><span>SUBTOTAL</span><span>${formatCurrency(subtotal)}</span></div>
        <div class="totals-row"><span>GST/TPS (5%)</span><span>${formatCurrency(gstAmount)}</span></div>
        <div class="totals-row"><span>PST/TVQ</span><span>—</span></div>
        <div class="totals-row"><span>HST</span><span>—</span></div>
        <div class="totals-row" style="font-weight:800;font-size:11px;border-top:2px solid #000;margin-top:4px;padding-top:4px;"><span>TOTAL PAYABLE</span><span>${formatCurrency(total)}</span></div>
      </td>
    </tr>
  </table>
  <table style="width:100%;border-collapse:collapse;margin-top:6px;">
    <tr>
      <td style="border:1px solid #999;padding:5px;width:33%;"><div style="font-size:9px;font-weight:700;margin-bottom:3px;">Deposit (At Contract Date)</div><strong>${formatCurrency(payment1)}</strong></td>
      <td style="border:1px solid #999;padding:5px;width:33%;border-left:none;"><div style="font-size:9px;font-weight:700;margin-bottom:3px;">Payment #1 (At Start Date)</div><strong>${formatCurrency(payment2)}</strong></td>
      <td style="border:1px solid #999;padding:5px;width:34%;border-left:none;"><div style="font-size:9px;font-weight:700;margin-bottom:3px;">Payment #2 (At Completion)</div><strong>${formatCurrency(payment3)}</strong></td>
    </tr>
  </table>
  <div style="text-align:center;font-weight:800;font-size:11px;border:2px solid #000;padding:5px;margin-top:6px;">SEE REVERSE OF CONTRACT FOR YOUR RIGHT TO CANCEL</div>
  <table class="fg" style="width:100%;margin-top:8px;">
    <tr><td class="lbl">BUYERS SIGNATURE</td><td style="width:40%;">${quote.customer_signature?`<img src='${quote.customer_signature}' style='max-height:30px;display:inline-block;background:white;border-bottom:1px solid #000;'/>`:'&nbsp;'}</td><td class="lbl">DATE SIGNED</td><td>${quote.customer_signature_date||''}</td></tr>
    <tr><td class="lbl">SERVICE PROVIDER'S AUTHORIZED SIGNATURE</td><td>${quote.rep_signature?`<img src='${quote.rep_signature}' style='max-height:30px;display:inline-block;background:white;border-bottom:1px solid #000;'/>`:'&nbsp;'}</td><td class="lbl">DATE SIGNED</td><td>${quote.rep_signature_date||''}</td></tr>
  </table>
</div>
<div class="page">
  <div style="text-align:center; font-size:14px; font-weight:800; margin-bottom:4px;">Home Depot of Canada Inc.</div>
  <div style="text-align:center; font-size:13px; font-weight:800; text-transform:uppercase; margin-bottom:8px;">Proposal and Agreement for Home Services</div>
  <div style="text-align:right; font-size:9px; margin-bottom:8px;">Page 2 of 4 &nbsp; <strong>Alberta Prepaid Contractor's License #351990</strong></div>
  <div style="font-size:9px;text-align:center;font-style:italic;margin-bottom:8px;">This contract is not considered to be valid without the signature of a SERVICE PROVIDER'S representative.</div>
  <div style="text-align:center;font-weight:800;font-size:12px;margin:8px 0;">TERMS AND CONDITIONS</div>
  <div class="terms-h">Buyer's Right to Cancel</div>
  <p class="terms-p" style="font-size:11px;">You may cancel this contract from the day You enter into the contract until <strong>10 days</strong> after you receive a copy of the contract. You do not need a reason to cancel.</p>
  <p class="terms-p">If you do not receive the goods or services within 30 days of the date stated in the contract, you may cancel this contract within one year of the contract date. You lose that right if you accept delivery after the 30 days.</p>
  <p class="terms-p">If you cancel this contract, the seller has 15 days to refund your money and any trade-in, or the cash value of the trade-in. You must then return the goods.</p>
  <p class="terms-p">To cancel, you must give notice of cancellation at the address in this contract by a method that will allow you to prove that you gave notice, including registered mail, fax or by personal delivery.</p>
  <p class="terms-p">You may cancel this contract by sending an email to "<strong>customercare_canada@homedepot.com</strong>" and including your full name, the contact phone # used to initiate this contract as well as your address as identified on this contract.</p>
  <div class="terms-h">Returns</div>
  <p class="terms-p">Special order returns are subject to a 15% restocking charge. Custom made products such as cabinetry, countertops, flooring, roofing, windows, doors and window treatments are non-returnable and their purchase price cannot be refunded.</p>
  <div class="terms-h">Mediation</div>
  <p class="terms-p">If Your transaction is valued over $10,000.00, You agree before taking legal action to participate in non-binding mediation using a professional mediation service acceptable to You and Home Depot. Home Depot will pay for the service.</p>
  <div class="terms-h">Entire Agreement and Governing Law</div>
  <p class="terms-p">Once signed by you, this Agreement constitutes the entire agreement for the purchase of the goods and services listed therein. Once You and Home Depot have signed the Agreement, no changes or modifications shall be valid or binding on either party unless made in conformity with this Agreement.</p>
</div>
<div class="page">
  <div style="text-align:center; font-size:14px; font-weight:800; margin-bottom:4px;">Home Depot of Canada Inc.</div>
  <div style="text-align:center; font-size:13px; font-weight:800; text-transform:uppercase; margin-bottom:8px;">Proposal and Agreement for Home Services</div>
  <div style="text-align:right; font-size:9px; margin-bottom:8px;">Page 3 of 4 &nbsp; <strong>Alberta Prepaid Contractor's License #351990</strong></div>
  <div style="font-weight:700;font-size:10px;margin-bottom:6px;">DETAILED DESCRIPTION OF PRODUCTS AND SERVICES TO BE PROVIDED:</div>
  <table style="width:100%;border-collapse:collapse;margin-bottom:10px;">
    <tr style="background:#222;color:#fff;"><th style="border:1px solid #999;padding:4px 6px;font-size:9px;width:45px;">QTY</th><th style="border:1px solid #999;padding:4px 6px;font-size:9px;width:90px;">SKU / MODEL #</th><th style="border:1px solid #999;padding:4px 6px;font-size:9px;">DESCRIPTION</th><th style="border:1px solid #999;padding:4px 6px;font-size:9px;width:90px;text-align:right;">AMOUNT $</th></tr>
    ${materialRowsHtml||'<tr><td colspan="4" style="text-align:center;color:#888;padding:8px;">No materials listed.</td></tr>'}
  </table>
</div>
<div class="page">
  <div style="text-align:center; font-size:14px; font-weight:800; margin-bottom:4px;">Home Depot of Canada Inc.</div>
  <div style="text-align:center; font-size:13px; font-weight:800; text-transform:uppercase; margin-bottom:8px;">Proposal and Agreement for Home Services</div>
  <div style="text-align:right; font-size:9px; margin-bottom:8px;">Page 4 of 4 &nbsp; <strong>Alberta Prepaid Contractor's License #351990</strong></div>
  <div class="terms-h">Installation Information</div>
  <p class="terms-p">You acknowledge that Home Depot will not install the goods listed in this Agreement, but will arrange for the Installation to be performed by the Service Provider. The Installation is limited to the description of work in this Agreement.</p>
  <div class="terms-h">Your Responsibilities</div>
  <p class="terms-p">You agree to pay Home Depot for the Installation according to the terms of the order. You agree to give the Service Provider access to work areas during working hours and to make drinking water and sanitary facilities available. Pets must be kept under control and away from work areas. You agree not to allow unattended minors or any persons under eighteen years of age on Your property while the Service Provider is present.</p>
  <div class="terms-h">Responsibilities of Service Provider</div>
  <p class="terms-p">The Service Provider will complete the Installation in a workmanlike manner and in accordance with all applicable laws, codes and ordinances. Home Depot has no responsibility for any injuries or damages caused to You, directly or indirectly by the Service Provider or the Installation.</p>
  <div class="terms-h">Warranty and Handling</div>
  <p class="terms-p">Home Depot warrants the workmanship of the Installation for one year from its completion date. Home Depot will repair at no charge to You, any defects due to faulty workmanship. Products and materials are covered exclusively by the manufacturer's warranty, if any.</p>
  <div class="terms-h">Finance Charges</div>
  <p class="terms-p">*Payment is for labour and services rendered. Please do not pay cash to service provider's representative; payments can be made in store once contract is created. Cheques are accepted and should be made payable to Home Depot.</p>
  <div class="terms-h">Costs and Expenses</div>
  <p class="terms-p">If Home Depot incurs any costs or expenses to enforce any of its rights under this Agreement or to collect any amounts due, You agree to reimburse Home Depot for all such costs and expenses, including legal fees on a substantial indemnity basis.</p>
  <div class="terms-h">Taxes</div>
  <p class="terms-p">The Goods and Services tax rate charged herein is based on information You provided to Home Depot. Should such information change, You shall reimburse Home Depot for any additional taxes due.</p>
  <div style="text-align:center;font-weight:800;font-size:10px;margin-top:16px;">Alberta Prepaid Contractor's License #351990</div>
</div>
</body>
</html>` : `<!DOCTYPE html>
<html>
<head>
<meta charset='utf-8'>
<title>Home Services Proposal and Agreement</title>
<style>
  @page { size: letter; margin: 0.4in; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; margin: 0; }
  .page { width: 100%; background: #ffffff; border: 1px solid #000; padding: 8px 14px; box-sizing: border-box; page-break-after: always; }
  .logo { height: 44px; max-width: 120px; object-fit: contain; }
  .header-row { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px; }
  .logo-box { border: 1px solid #000; padding: 4px 5px; font-weight: bold; font-size: 13px; text-align: center; }
  .title-block { text-align: center; flex: 1; font-weight: bold; font-size: 14px; }
  .title-block small { display: block; font-weight: normal; font-size: 10px; margin-top: 4px; }
  .top-right-box { border: 1px solid #000; padding: 2px 4px; font-size: 8px; min-width: 190px; }
  table.form-grid { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
  table.form-grid td { border: 1px solid #000; padding: 3px 4px; vertical-align: top; }
  table.form-grid td.label { width: 22%; background: #f5f5f5; font-weight: bold; }
  .section-title { font-weight: bold; margin: 10px 0 4px 0; font-size: 11px; }
  .description-box { border: 1px solid #000; min-height: 60px; padding: 4px; }
  .payment-row { display: flex; margin-top: 6px; }
  .payment-block { flex: 1; border: 1px solid #000; padding: 4px; font-size: 10px; }
  .payment-block + .payment-block { border-left: none; }
  .payment-label { font-weight: bold; display: block; margin-bottom: 3px; }
  .totals-table { width: 100%; border-collapse: collapse; margin-top: 4px; margin-bottom: 4px; }
  .totals-table th, .totals-table td { border: 1px solid #000; padding: 3px 4px; font-size: 10px; }
  .totals-table th { background: #f5f5f5; text-align: left; }
  .sig-row { display: flex; justify-content: space-between; margin-top: 12px; font-size: 10px; }
  .sig-block { width: 48%; }
  .line { border-bottom: 1px solid #000; height: 20px; margin-bottom: 4px; }
  .products-table { width: 100%; border-collapse: collapse; margin-top: 12px; margin-bottom: 12px; }
  .products-table th, .products-table td { border: 1px solid #000; padding: 3px 4px; font-size: 10px; }
  .products-table th { background: #f5f5f5; }
  .terms-box { background: #fff8d0; padding: 10px 12px; font-size: 9px; line-height: 1.4; }
  .terms-box h4 { margin: 6px 0 3px 0; font-size: 10px; text-transform: uppercase; }
  .terms-box p { margin: 3px 0; }
</style>
</head>
<body>

<!-- PAGE 1 -->
<div class='page'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 1 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'><img class='logo' src='${logoUrl}' alt='Logo' /></div>
    <div class='title-block'>PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS<small>SOLD, FURNISHED AND INSTALLED BY AN AUTHORIZED CONTRACTOR OF<br>HOME DEPOT OF CANADA INC. ('HOME DEPOT').</small></div>
    <div class='top-right-box'><div><strong>HD STORE No.</strong> ___________________</div><div><strong>CONTRACT No.</strong> __________________</div></div>
  </div>
  <table class='form-grid'>
    <tr><td class='label'>CUSTOMER NAME</td><td colspan='3'>${quote.customer_name || ''}</td></tr>
    <tr><td class='label'>INSTALLATION ADDRESS</td><td colspan='3'>${address}</td></tr>
    <tr><td class='label'>PHONE</td><td>${quote.customer_phone || ''}</td><td class='label'>EMAIL</td><td>${quote.customer_email || ''}</td></tr>
    <tr><td class='label'>CONSULTANT/CONTRACTOR NAME</td><td>${quote.sales_rep_name || ''}</td><td class='label'>COMPANY NAME</td><td>Tricoast Renovations Ltd.</td></tr>
    <tr><td class='label'>PHONE No.</td><td>O:905-669-7298 C:416-886-7447</td><td class='label'>STORE</td><td>${quote.store_name || ''}${quote.store_number ? ' #' + quote.store_number : ''}</td></tr>
  </table>
  <div class='section-title'>DESCRIPTION OF MATERIALS AND WORK TO BE PERFORMED</div>
  <div class='description-box'>${serviceDescHtml}</div>
  <div class='payment-row'>
    <div class='payment-block'><span class='payment-label'>Price valid for 30 days</span>COMMENCEMENT DATE</div>
    <div class='payment-block'>
      <span class='payment-label'>PRODUCTS AND SERVICES</span>
      SUB TOTAL ${formatCurrency(subtotal)}<br>GST / HST ${formatCurrency(taxAmount)}<br><br><strong>TOTAL ${formatCurrency(total)}</strong>
    </div>
  </div>
  <table class='totals-table'>
    <tr><th>Due upon Signing (40%)</th><th>Due Upon Delivery (40%)</th><th>Due upon Completion (20%)</th><th>TOTAL PAYABLE</th></tr>
    <tr><td>${formatCurrency(payment1)}</td><td>${formatCurrency(payment2)}</td><td>${formatCurrency(payment3)}</td><td>${formatCurrency(total)}</td></tr>
  </table>
  <div class='sig-row'>
    <div class='sig-block'>CUSTOMER SIGNATURE<br><div class='line'></div>DATE SIGNED<br><div class='line'></div></div>
    <div class='sig-block'>SERVICE PROVIDER SIGNATURE<br><div class='line'></div>DATE SIGNED<br><div class='line'></div></div>
  </div>
</div>

<!-- PAGE 2 -->
<div class='page'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 2 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'><img class='logo' src='${logoUrl}' alt='Logo' /></div>
    <div class='title-block'>PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS</div>
  </div>
  <div class='section-title'>DESCRIPTION OF PRODUCTS AND SERVICES TO BE PROVIDED:</div>
  <table class='products-table'>
    <tr><th style='width:60px;'>QTY.</th><th style='width:130px;'>SKU / MODEL #</th><th>DESCRIPTION</th><th style='width:130px;'>ALLOWANCE</th></tr>
    ${materialRowsHtml || '<tr><td colspan="4" style="text-align:center;color:#888;">No materials listed.</td></tr>'}
  </table>
</div>

<!-- PAGE 3 -->
<div class='page'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 3 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'><img class='logo' src='${logoUrl}' alt='Logo' /></div>
    <div class='title-block'>PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS<small>TERMS AND CONDITIONS</small></div>
  </div>
  <div class='terms-box'>
    <h4>Authorization.</h4>
    <p>You authorize Home Depot or its agents: (1) to arrange for an independent contractor (the "Service Provider") to provide the installation of goods and services specified in this Agreement (the "Installation"); (2) to inspect the Installation; and (3) to pay the balance due, if any, to the Service Provider when the Installation is complete.</p>
    <h4>Installation Information.</h4>
    <p>You acknowledge that Home Depot will not install the goods listed in this Agreement, but will arrange for the Installation to be performed by the Service Provider. The Installation is limited to the description of work in this Agreement. It does not include any changes to Your electrical, gas, or plumbing systems unless specifically noted.</p>
    <h4>Responsibilities of Service Provider.</h4>
    <p>The Service Provider will complete the Installation in a workmanlike manner and in accordance with all applicable laws, codes and ordinances. The Service Provider may, at Your request, perform additional work to comply with applicable laws, codes or ordinances, subject to prior written approval and for an additional fee.</p>
    <h4>Your Responsibilities.</h4>
    <p>You agree to pay Home Depot for the Installation according to the terms of the order. You agree to give the Service Provider access to work areas during working hours and to make drinking water and sanitary facilities available. Pets must be kept under control and away from work areas.</p>
    <h4>Construction or Mechanic's Liens.</h4>
    <p>If You make all payments as required under this Agreement, no lien or other security interest will be placed against Your property by Home Depot.</p>
    <h4>Changes.</h4>
    <p>Any changes to the Installation's original scope will require You, Home Depot and the Service Provider to first sign a Change Order that will become part of this Agreement.</p>
    <h4>Warranty and Handling.</h4>
    <p>Home Depot warrants the workmanship of the Installation for one year from its completion date. Home Depot will repair, at no charge to You, any defects due to faulty workmanship appearing during the one year period. Products and materials are covered exclusively by the manufacturer's warranty, if any.</p>
    <h4>Payment.</h4>
    <p>You are responsible for compliance with all of Home Depot's payment procedures. The Service Provider is not obligated to commence the Installation until this Agreement has been signed by both parties.</p>
    <h4>Costs and Expenses.</h4>
    <p>If Home Depot incurs any costs or expenses to enforce any of its rights under this Agreement or to collect any amounts due, You agree to reimburse Home Depot for all such costs and expenses, including legal fees.</p>
    <h4>Taxes.</h4>
    <p>The Harmonized Sales / Goods and Services tax rate charged herein is based on information You provided to Home Depot. Should such information change, You shall reimburse Home Depot for any additional taxes due.</p>
  </div>
</div>

<!-- PAGE 4 -->
<div class='page'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 4 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'><img class='logo' src='${logoUrl}' alt='Logo' /></div>
    <div class='title-block'>PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS<small>YOUR RIGHTS UNDER THE CONSUMER PROTECTION ACT, 2002</small></div>
  </div>
  <div class='terms-box' style='background:#fff; border:1px solid #000; padding:10px 12px; font-size:9px; line-height:1.4;'>
    <p>You may cancel this agreement at any time during the period that ends <strong>ten (10) days</strong> after the day You receive a written copy of the agreement. You do not need to give the supplier a reason for canceling during this 10-day period.</p>
    <p>If the supplier does not make delivery within 30 days after the delivery date specified in this agreement, You may cancel this agreement at any time before delivery or commencement of performance. You lose the right to cancel if, after the 30-day period has expired, You agree to accept delivery or authorize commencement of performance.</p>
    <p>In addition, there are other grounds that allow You to cancel this agreement. You may also have other rights, duties and remedies at law. For more information, You may contact the Ministry of Consumer and Business Services.</p>
    <p>To cancel this agreement, You must give notice of cancellation to the supplier, at the address set out in the agreement, by means that allows You to prove the date on which You gave notice.</p>
    <h4>Returns.</h4>
    <p>Special order returns are subject to a 25% restocking charge. Custom made products such as cabinetry, countertops, flooring, roofing, windows, doors and window treatments are non-returnable and their purchase price cannot be refunded.</p>
    <h4>Mediation.</h4>
    <p>If Your transaction is valued over $10,000.00, You agree before taking legal action to participate in non-binding mediation using a professional mediation service acceptable to You and Home Depot. Home Depot will pay for the service.</p>
    <h4>Entire Agreement and Governing Law.</h4>
    <p>This Agreement constitutes the entire Agreement for the purchase of the goods and services listed. This Agreement shall be governed by the law of the province where the Installation is to take place.</p>
  </div>
  <div class='sig-row'>
    <div class='sig-block'>CUSTOMER SIGNATURE<br><div class='line'></div>DATE SIGNED<br><div class='line'></div></div>
    <div class='sig-block'>SERVICE PROVIDER SIGNATURE<br><div class='line'></div>DATE SIGNED<br><div class='line'></div></div>
  </div>
</div>

</body>
</html>`;

    // Convert to PDF using DocRaptor
    const docraptorRes = await fetch('https://docraptor.com/docs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_credentials: DOCRAPTOR_API_KEY,
        doc: {
          document_content: contractHtml,
          type: 'pdf',
          test: false,
          prince_options: { media: 'print' },
        },
      }),
    });

    if (!docraptorRes.ok) {
      const errText = await docraptorRes.text();
      return Response.json({ error: 'PDF generation failed', details: errText }, { status: 500 });
    }

    const pdfBuffer = await docraptorRes.arrayBuffer();

    // Fully signed but no frozen copy yet — freeze now: upload the generated PDF
    // and persist its URL as the canonical signed contract. Future views return
    // this stored URL (see the early-return above) and never regenerate it.
    if (fullySigned && !quote.signed_contract_url) {
      try {
        const pdfBlob = new Blob([pdfBuffer], { type: 'application/pdf' });
        const freezeFileName = `signed-contract-${quote.quote_number || quote_id}.pdf`;
        const pdfFile = new File([pdfBlob], freezeFileName, { type: 'application/pdf' });
        const uploadResult = await base44.asServiceRole.integrations.Core.UploadFile({ file: pdfFile });
        if (uploadResult?.file_url) {
          await base44.asServiceRole.entities.Quote.update(quote.id, {
            signed_contract_url: uploadResult.file_url,
          });
          return Response.json({ file_url: uploadResult.file_url });
        }
      } catch (freezeErr) {
        console.error('Freeze signed contract failed:', freezeErr);
        // Fall through to return base64 so this view still works; next view retries the freeze.
      }
    }

    const uint8 = new Uint8Array(pdfBuffer);
    let binary = '';
    const chunkSize = 8192;
    for (let i = 0; i < uint8.length; i += chunkSize) {
      binary += String.fromCharCode(...uint8.subarray(i, i + chunkSize));
    }
    const base64 = btoa(binary);
    const fileName = `contract-${quote.quote_number || quote_id}.pdf`;
    return Response.json({ pdf_base64: base64, file_name: fileName });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});