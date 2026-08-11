import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const REGION_TO_SITE = {
  'Ontario': 'TriCoastOntario',
  'British Columbia': 'TriCoastBritishColumbia',
  'Calgary': 'TriCoastCalgary',
  'Edmonton': 'TriCoastEdmonton',
};

const CONSTRUCTION_ORDER = [
  'Demolition', 'Rough Plumbing', 'Rough Electrical', 'Rough HVAC',
  'Insulation', 'Drywall', 'Flooring', 'Tile', 'Painting',
  'Cabinetry', 'Countertops', 'Finish Plumbing', 'Finish Electrical',
  'Finish HVAC', 'Fixtures', 'Trim', 'Labour', 'Plumbing', 'Electrical', 'HVAC', 'Custom'
];

function formatCurrency(val) {
  return '$' + Number(val || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ── HTML Generators ──────────────────────────────────────────────────────────

function buildScopeHtml(quote, services, materials) {
  const validServices = services
    .filter(s => s.line_item_name)
    .sort((a, b) => {
      const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
      const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
      return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
    });

  const grouped = {};
  validServices.forEach(s => {
    const key = s.service_type || s.category || 'Other';
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(s);
  });

  const validMaterials = materials.filter(m => m.material && (m.unit_price > 0 || m.material_allowance > 0));
  const subtotal = quote.subtotal || 0;
  const taxAmount = quote.tax_amount || 0;
  const total = quote.total || 0;
  const taxRate = quote.tax_rate || 13;
  const monthlyPayment = total * 0.0233;
  const quoteDate = quote.quote_date ? new Date(quote.quote_date).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' }).toUpperCase() : '';

  const scopeGroupsHtml = CONSTRUCTION_ORDER
    .filter(key => grouped[key])
    .map(key => {
      const items = grouped[key];
      const bullets = items.map(s => {
        const desc = s.description ? ` – <span style="color:#555;font-weight:400">${s.description}</span>` : '';
        const qty = s.quantity > 1 ? ` (×${s.quantity})` : '';
        return `<li><strong>${s.line_item_name}${qty}</strong>${desc}</li>`;
      }).join('');
      return `<div class="scope-group"><div class="scope-heading">${key}</div><ul class="scope-list">${bullets}</ul></div>`;
    }).join('');

  const materialsHtml = validMaterials.length > 0 ? `
    <div class="section-title">Material Allowances</div>
    <table><thead><tr><th>Material</th><th>Description</th><th style="text-align:right">Price / Allowance</th></tr></thead>
    <tbody>${validMaterials.map((m, i) => `
      <tr style="background:${i % 2 === 0 ? 'white' : '#f8f9fa'}">
        <td>${m.material}</td>
        <td style="color:#666;font-size:11px">${m.description || ''}</td>
        <td style="text-align:right">${m.unit_price > 0 ? `unit price $${Number(m.unit_price).toFixed(2)}` : `allowance $${Number(m.material_allowance).toFixed(2)}`}</td>
      </tr>`).join('')}
    </tbody></table>` : '';

  const notesHtml = quote.notes ? `<div class="notes-box"><strong>Notes:</strong><p>${quote.notes.replace(/\n/g, '<br/>')}</p></div>` : '';
  const optionalHtml = quote.optional_line_items ? `<div class="notes-box optional-box"><strong>Optional Line Items:</strong><p>${quote.optional_line_items.replace(/\n/g, '<br/>')}</p></div>` : '';

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
  <style>
    *{margin:0;padding:0;box-sizing:border-box}
    body{font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#1a1a1a;padding:36px 44px;background:white}
    .logo-section{text-align:center;margin-bottom:18px}
    .logo-img{max-width:280px;height:auto;display:inline-block}
    .header{display:flex;align-items:flex-start;justify-content:space-between;border-bottom:3px solid #F47920;padding-bottom:14px;margin-bottom:18px}
    .brand{font-size:20px;font-weight:900;color:#1B2A4A}
    .brand span{color:#F47920}
    .tagline{font-size:10px;color:#555;margin-top:4px}
    .hd-badge{background:#F47920;color:white;font-weight:900;font-size:18px;padding:6px 10px;border-radius:4px}
    .meta-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px}
    .meta-box{background:#f6f7f8;border:1px solid #e5e7eb;border-radius:6px;padding:12px 14px}
    .meta-box h4{font-size:9px;text-transform:uppercase;letter-spacing:0.6px;color:#999;font-weight:700;margin-bottom:6px}
    .meta-box p{font-size:11px;margin-bottom:2px;color:#333}
    .meta-box .name{font-weight:700;font-size:12px;color:#1B2A4A}
    .scope-title{font-size:13px;font-weight:800;color:#1B2A4A;text-transform:uppercase;margin-bottom:14px;padding-bottom:6px;border-bottom:1px solid #e5e7eb}
    .scope-group{margin-bottom:14px}
    .scope-heading{background:#1B2A4A;color:white;font-size:10px;font-weight:700;text-transform:uppercase;padding:5px 12px;border-radius:4px 4px 0 0}
    .scope-list{list-style:none;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 4px 4px;padding:0}
    .scope-list li{padding:6px 12px 6px 20px;border-bottom:1px solid #f0f0f0;font-size:11px;line-height:1.4;position:relative}
    .scope-list li:last-child{border-bottom:none}
    .scope-list li::before{content:'•';position:absolute;left:8px;color:#F47920;font-weight:700}
    .section-title{font-size:12px;font-weight:700;color:#1B2A4A;margin-bottom:8px;margin-top:16px}
    table{width:100%;border-collapse:collapse;margin-bottom:16px}
    th{background:#1B2A4A;color:white;text-align:left;padding:7px 10px;font-size:10px;font-weight:700}
    td{padding:7px 10px;border-bottom:1px solid #eee;font-size:11px;vertical-align:top}
    .totals-block{max-width:300px;margin-left:auto;margin-top:16px}
    .total-row-line{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #f0f0f0;font-size:11px}
    .total-final{background:#F47920;color:white;padding:10px 14px;border-radius:6px;margin-top:8px;display:flex;justify-content:space-between;font-size:14px;font-weight:800}
    .financing{margin-top:14px;background:#f0f7ff;border:1px solid #b3d4f5;border-radius:6px;padding:10px 14px;font-size:11px;color:#1B2A4A}
    .notes-box{border:1px solid #e5c84a;background:#fffdf0;border-radius:6px;padding:12px 14px;margin-top:14px;font-size:11px;color:#444}
    .notes-box p{margin-top:4px;white-space:pre-wrap;line-height:1.5}
    .optional-box{border-color:#a0c8f0;background:#f0f8ff}
    .footer{margin-top:32px;padding-top:12px;border-top:1px solid #e5e7eb;text-align:center;font-size:10px;color:#999}
  </style></head>
  <body>
    <div class="logo-section"><img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="TriCoast Renovations Logo" class="logo-img"/></div>
    <div class="header">
      <div><div class="brand"><span>TriCoast</span> Renovations</div><div class="tagline">The Home Depot's Trusted National Renovator</div><div class="tagline">1-888-510-RENO (7366)</div></div>
      <div class="hd-badge">HD</div>
    </div>
    <div class="meta-grid">
      <div class="meta-box"><h4>Customer</h4><p class="name">${quote.customer_name || ''}</p>${quote.customer_address ? `<p>${quote.customer_address}</p>` : ''}${quote.customer_email ? `<p>${quote.customer_email}</p>` : ''}</div>
      <div class="meta-box"><h4>Consultant</h4><p class="name">${quote.sales_rep_name || ''}</p>${quote.sales_rep_email ? `<p>${quote.sales_rep_email}</p>` : ''}${quote.sales_rep_phone ? `<p>${quote.sales_rep_phone}</p>` : ''}</div>
    </div>
    <div class="scope-title">SCOPE OF WORK – ${quote.renovation_type || ''} – ${quoteDate}</div>
    ${scopeGroupsHtml}
    ${materialsHtml}
    <div class="totals-block">
      <div class="total-row-line"><span>Subtotal</span><span>${formatCurrency(subtotal)}</span></div>
      <div class="total-row-line"><span>HST (${taxRate}%)</span><span>${formatCurrency(taxAmount)}</span></div>
      <div class="total-final"><span>TOTAL</span><span>${formatCurrency(total)}</span></div>
    </div>
    <div class="financing">Low monthly cost on The Home Depot Project Loan: <strong>$${monthlyPayment.toFixed(2)} /month</strong></div>
    ${notesHtml}
    ${optionalHtml}
    <div class="footer">Prices valid for 30 days • Home Services</div>
  </body></html>`;
}

function buildContractHtml(quote, services, materials) {
  const validMaterials = materials.filter(m => m.material);
  const validServices = services.filter(s => s.line_item_name);
  const subtotal = quote.subtotal || 0;
  const taxAmount = quote.tax_amount || 0;
  const total = quote.total || 0;
  const taxRate = quote.tax_rate || 13;
  const payment1 = total * 0.40;
  const payment2 = total * 0.40;
  const payment3 = total * 0.20;
  const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png';
  const address = quote.customer_address || '';

  const serviceDescHtml = validServices.map(s => `${s.line_item_name}${s.description ? ' – ' + s.description : ''}<br>`).join('');
  const materialRowsHtml = validMaterials.map((m) => {
    const qty = m.quantity || 1;
    const unitPrice = m.unit_price || 0;
    const allowance = m.material_allowance || 0;
    const priceValue = unitPrice > 0 ? formatCurrency(unitPrice * qty) + ' (Unit Price)' : formatCurrency(allowance * qty) + ' (Allowance)';
    return `<tr><td>${qty}</td><td>${m.sku || ''}</td><td><strong>${m.material || ''}</strong></td><td>${priceValue}</td></tr>`;
  }).join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8">
  <style>
    body{font-family:Arial,Helvetica,sans-serif;font-size:11px;margin:0}
    .page{width:100%;background:#fff;border:1px solid #000;padding:8px 14px;box-sizing:border-box;page-break-after:always}
    .logo{height:40px;max-width:85px;object-fit:contain}
    .header-row{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px}
    .logo-box{border:1px solid #000;padding:4px 5px;font-weight:bold;font-size:13px;text-align:center}
    .title-block{text-align:center;flex:1;font-weight:bold;font-size:14px}
    .title-block small{display:block;font-weight:normal;font-size:10px;margin-top:4px}
    .top-right-box{border:1px solid #000;padding:2px 4px;font-size:8px;min-width:190px}
    .top-right-box div{margin-bottom:2px}
    table.form-grid{width:100%;border-collapse:collapse;margin-bottom:6px}
    table.form-grid td{border:1px solid #000;padding:3px 4px;vertical-align:top}
    table.form-grid td.label{width:22%;background:#f5f5f5;font-weight:bold}
    .section-title{font-weight:bold;margin:10px 0 4px 0;font-size:11px}
    .description-box{border:1px solid #000;min-height:60px;padding:4px;overflow:visible}
    .payment-row{display:flex;margin-top:6px}
    .payment-block{flex:1;border:1px solid #000;padding:4px;font-size:10px}
    .payment-block+.payment-block{border-left:none}
    .payment-label{font-weight:bold;display:block;margin-bottom:3px}
    .totals-table{width:100%;border-collapse:collapse;margin:4px 0}
    .totals-table th,.totals-table td{border:1px solid #000;padding:3px 4px;font-size:10px}
    .totals-table th{background:#f5f5f5;text-align:left}
    .right{text-align:right}
    .note{font-size:9px}
    .signature-area{margin-top:8px;font-size:10px}
    .sig-row{display:flex;justify-content:space-between;margin-top:4px}
    .sig-block{width:48%}
    .line{border-bottom:1px solid #000;height:6px;margin-top:1px;margin-bottom:2px}
    .products-table{width:100%;border-collapse:collapse;margin:12px 0}
    .products-table th,.products-table td{border:1px solid #000;padding:3px 4px;font-size:10px}
    .products-table th{background:#f5f5f5}
    .initials-row{display:flex;justify-content:flex-end;margin-top:18px;font-size:10px}
    .initials-cell{text-align:center;width:130px}
    .terms-box{background:#fff8d0;padding:10px 12px;font-size:9px;line-height:1.3}
    .terms-box h4{margin:6px 0 3px 0;font-size:10px;text-transform:uppercase}
    .terms-box p{margin:3px 0}
    .footer{font-size:8px;margin-top:16px;text-align:center}
  </style></head><body>

  <div class="page">
    <div style="text-align:right;font-size:10px;margin-bottom:4px;">PAGE 1 OF 4</div>
    <div class="header-row">
      <div class="logo-box"><img class="logo" src="${logoUrl}" alt="Logo"/></div>
      <div class="title-block">PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS<small>SOLD, FURNISHED AND INSTALLED BY AN AUTHORIZED CONTRACTOR OF<br>HOME DEPOT OF CANADA INC. ('HOME DEPOT').</small></div>
      <div class="top-right-box"><div><strong>HD STORE No.</strong> ${quote.store_number || '___________________'}</div><div><strong>CONTRACT No.</strong> ${quote.quote_number || '__________________'}</div></div>
    </div>
    <table class="form-grid">
      <tr><td class="label">CUSTOMER NAME</td><td colspan="3">${quote.customer_name || ''}</td></tr>
      <tr><td class="label">INSTALLATION ADDRESS</td><td colspan="3">${address}</td></tr>
      <tr><td class="label">PHONE</td><td>${quote.customer_phone || ''}</td><td class="label">EMAIL</td><td>${quote.customer_email || ''}</td></tr>
      <tr><td class="label">CONSULTANT/CONTRACTOR NAME</td><td>${quote.sales_rep_name || ''}</td><td class="label">COMPANY NAME</td><td>Tricoast Renovations Ltd.</td></tr>
      <tr><td class="label">PHONE No.</td><td>O:905-669-7298 C:416-886-7447</td><td class="label">STORE</td><td>${quote.store_name || ''}${quote.store_number ? ' #' + quote.store_number : ''}</td></tr>
    </table>
    <div class="section-title">DESCRIPTION OF MATERIALS AND WORK TO BE PERFORMED</div>
    <div class="description-box">${serviceDescHtml}</div>
    <div class="payment-row">
      <div class="payment-block"><span class="payment-label">Price quoted will be valid for 30 days</span>COMMENCEMENT DATE<br><span class="note">Note: Subject to receipt of all necessary permits.</span></div>
      <div class="payment-block"><span class="payment-label">PRODUCTS AND SERVICES</span><br>SUB TOTAL ${formatCurrency(subtotal)}<br>GST / HST ${formatCurrency(taxAmount)}<br><br><strong>TOTAL ${formatCurrency(total)}</strong></div>
    </div>
    <table class="totals-table">
      <tr><th>PAID ON SIGNING<br>Payment #1 – 40%</th><th>PAID ON JOB START<br>Payment #2 – 40%</th><th>PAID ON COMPLETION<br>Payment #3 – 20%</th><th class="right">TOTAL PAYABLE</th></tr>
      <tr><td>${formatCurrency(payment1)}</td><td>${formatCurrency(payment2)}</td><td>${formatCurrency(payment3)}</td><td>${formatCurrency(total)}</td></tr>
    </table>
    <div class="signature-area">
      <p class="note">By signing this contract, you agree to allow Home Depot to charge the Total Payable to your account per the terms above.</p>
      <div class="sig-row">
        <div class="sig-block">CUSTOMER SIGNATURE<br><div class="line"></div>DATE SIGNED<br><div class="line"></div></div>
        <div class="sig-block">SERVICE PROVIDER SIGNATURE<br><div class="line"></div>DATE SIGNED<br><div class="line"></div></div>
      </div>
    </div>
  </div>

  <div class="page">
    <div style="text-align:right;font-size:10px;margin-bottom:4px;">PAGE 2 OF 4</div>
    <div class="header-row">
      <div class="logo-box"><img class="logo" src="${logoUrl}" alt="Logo"/></div>
      <div class="title-block">PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS<small>SOLD, FURNISHED AND INSTALLED BY AN AUTHORIZED CONTRACTOR OF<br>HOME DEPOT OF CANADA INC. ('HOME DEPOT').</small></div>
      <div class="top-right-box"><div><strong>HD STORE No.</strong> ${quote.store_number || '___________________'}</div><div><strong>CONTRACT No.</strong> ${quote.quote_number || '__________________'}</div></div>
    </div>
    <div style="display:flex;justify-content:space-between;width:100%;padding-bottom:8px;">
      <div style="width:48%;border:1px solid #000;padding:8px;"><strong>CUSTOMER NAME</strong><br>${quote.customer_name || ''}</div>
      <div style="width:48%;border:1px solid #000;padding:8px;"><strong>INSTALLATION ADDRESS</strong><br>${address}</div>
    </div>
    <div class="section-title">DESCRIPTION OF PRODUCTS AND SERVICES TO BE PROVIDED:</div>
    <table class="products-table">
      <tr><th style="width:70px;">QTY.</th><th style="width:150px;">SKU / MODEL #</th><th>DESCRIPTION</th><th style="width:140px;">ALLOWANCE</th></tr>
      ${materialRowsHtml || '<tr><td colspan="4" style="text-align:center;color:#888;">No materials listed.</td></tr>'}
    </table>
    <div class="section-title">ADDITIONAL INFORMATION</div>
    <div style="border:1px solid #000;height:200px;"></div>
    <div class="note" style="margin-top:10px;">Customer Initials: By initialing, you agree that you have read and accepted all Terms and Conditions.</div>
    <div class="initials-row">
      <div class="initials-cell">INITIALS/DATE<br>______________________</div>
      <div class="initials-cell">INITIALS/DATE<br>______________________</div>
    </div>
  </div>

  <div class="page">
    <div style="text-align:right;font-size:10px;margin-bottom:4px;">PAGE 3 OF 4</div>
    <div class="header-row">
      <div class="logo-box"><img class="logo" src="${logoUrl}" alt="Logo"/></div>
      <div class="title-block">PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS<small>TERMS AND CONDITIONS</small></div>
      <div style="font-size:10px;min-width:180px;"><br><br>SIGNATURE: __________________<br><br>DATE: __________________</div>
    </div>
    <div class="terms-box">
      <h4>Authorization.</h4><p>You authorize Home Depot or its agents to arrange for an independent contractor to provide the installation of goods and services specified in this Agreement.</p>
      <h4>Installation Information.</h4><p>Home Depot will not install the goods listed in this Agreement, but will arrange for the Installation to be performed by the Service Provider. The Installation is limited to the description of work in this Agreement.</p>
      <h4>Responsibilities of Service Provider.</h4><p>The Service Provider will complete the Installation in a workmanlike manner and in accordance with all applicable laws, codes and ordinances.</p>
      <h4>Your Responsibilities.</h4><p>You agree to pay Home Depot for the Installation according to the terms of the order. You agree to give the Service Provider access to work areas during working hours.</p>
      <h4>Warranty and Handling.</h4><p>Home Depot warrants the workmanship of the Installation for one year from its completion date. Home Depot will repair, at no charge to You, any defects due to faulty workmanship appearing during the one year period.</p>
      <h4>Payment.</h4><p>You are responsible for compliance with all of Home Depot's payment procedures. The Service Provider is not obligated to commence the Installation until this Agreement has been signed by both parties.</p>
      <h4>Changes.</h4><p>Any changes to the Installation's original scope will require You, Home Depot and the Service Provider to first sign a Change Order that will become part of this Agreement.</p>
      <h4>Taxes.</h4><p>The Harmonized Sales / Goods and Services tax rate charged herein is based on information You provided to Home Depot.</p>
    </div>
  </div>

  <div class="page" style="page-break-after:unset">
    <div style="text-align:right;font-size:10px;margin-bottom:4px;">PAGE 4 OF 4</div>
    <div class="header-row">
      <div class="logo-box"><img class="logo" src="${logoUrl}" alt="Logo"/></div>
      <div class="title-block">PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS<small>YOUR RIGHTS UNDER THE CONSUMER PROTECTION ACT, 2002</small></div>
      <div class="top-right-box"><div><strong>HD STORE No.</strong> ${quote.store_number || '___________________'}</div><div><strong>CONTRACT No.</strong> ${quote.quote_number || '__________________'}</div></div>
    </div>
    <div class="terms-box" style="background:#fff;border:1px solid #000;padding:10px 12px;font-size:9px;line-height:1.4;">
      <p>You may cancel this agreement at any time during the period that ends <strong>ten (10) days</strong> after the day You receive a written copy of the agreement.</p>
      <h4>Returns.</h4><p>Special order returns are subject to a 25% restocking charge. Custom made products are non-returnable.</p>
      <h4>Mediation.</h4><p>If Your transaction is valued over $10,000.00, You agree before taking legal action to participate in non-binding mediation.</p>
      <h4>Entire Agreement and Governing Law.</h4><p>This Agreement shall be governed by the law of the province where the Installation is to take place.</p>
    </div>
    <div class="sig-row" style="margin-top:24px;">
      <div class="sig-block">CUSTOMER SIGNATURE<br><div class="line"></div>DATE SIGNED<br><div class="line"></div></div>
      <div class="sig-block">SERVICE PROVIDER SIGNATURE<br><div class="line"></div>DATE SIGNED<br><div class="line"></div></div>
    </div>
    <div class="footer">WHITE – HOME DEPOT&nbsp;&nbsp;&nbsp;&nbsp;YELLOW – CUSTOMER ACCEPTANCE</div>
  </div>

  </body></html>`;
}

function buildFinishedMaterialsPOHtml(quote, materials) {
  const validMaterials = materials.filter(m => m.material);
  const totalAllowance = validMaterials.reduce((s, m) => s + (m.total_allowance || 0), 0);
  const quoteDate = quote.quote_date ? new Date(quote.quote_date).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' }) : '';

  const rows = validMaterials.map((m, i) => `
    <tr style="background:${i % 2 === 0 ? 'white' : '#f8f9fa'}">
      <td style="padding:8px 12px;font-size:12px;border-bottom:1px solid #eee;font-weight:500">${m.material}</td>
      <td style="padding:8px 12px;font-size:11px;border-bottom:1px solid #eee;font-family:monospace;color:#555">${m.sku || '—'}</td>
      <td style="padding:8px 12px;font-size:11px;border-bottom:1px solid #eee;color:#555">${m.store || '—'}</td>
      <td style="padding:8px 12px;font-size:11px;color:#666;border-bottom:1px solid #eee">${m.description || ''}</td>
      <td style="padding:8px 12px;font-size:12px;text-align:center;border-bottom:1px solid #eee">${m.quantity}</td>
      <td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee">${formatCurrency(m.unit_price)}</td>
      <td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee">${formatCurrency(m.material_allowance)}</td>
      <td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee;font-weight:600">${formatCurrency(m.total_allowance)}</td>
    </tr>`).join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8">
  <style>
    *{margin:0;padding:0;box-sizing:border-box}
    body{font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#1a1a2e;padding:40px}
    h1{font-size:22px;font-weight:800;color:#1B2A4A}
    h1 span{color:#F26522}
    table{width:100%;border-collapse:collapse;margin-bottom:24px}
    th{background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px;font-weight:600}
  </style></head><body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;border-bottom:3px solid #F26522;padding-bottom:16px;">
    <div>
      <h1><span>Tri Coast</span> Renovations</h1>
      <p style="font-size:11px;color:#888;margin-top:4px;">Finished Materials PO</p>
    </div>
    <div style="text-align:right;">
      <p style="font-size:12px;font-weight:600">${quote.quote_number || ''}</p>
      <p style="font-size:11px;color:#666">${quote.customer_name || ''}</p>
      ${quote.customer_address ? `<p style="font-size:11px;color:#666">${quote.customer_address}</p>` : ''}
      <p style="font-size:11px;color:#888">${quoteDate}</p>
      ${quote.store_number ? `<p style="font-size:11px;color:#888">Store #: ${quote.store_number}</p>` : ''}
    </div>
  </div>
  ${validMaterials.length === 0 ? '<p style="text-align:center;color:#888;padding:40px">No materials on this quote</p>' : `
  <table>
    <thead>
      <tr>
        <th>Material</th><th>SKU</th><th>Store</th><th>Description</th>
        <th style="text-align:center">Qty</th><th style="text-align:right">Unit Price</th>
        <th style="text-align:right">Allowance</th><th style="text-align:right">Total Allow.</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
    <tfoot>
      <tr>
        <td colspan="7" style="padding:10px 12px;font-weight:700;background:#1B2A4A;color:white;font-size:12px">Total Allowance</td>
        <td style="padding:10px 12px;text-align:right;font-weight:700;background:#1B2A4A;color:white;font-size:12px">${formatCurrency(totalAllowance)}</td>
      </tr>
    </tfoot>
  </table>`}
  </body></html>`;
}

function buildSummaryHtml(quote, customer) {
  const quoteDate = quote.quote_date ? new Date(quote.quote_date).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  const soldDate = new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });

  return `<!DOCTYPE html><html><head><meta charset="utf-8">
  <style>
    *{margin:0;padding:0;box-sizing:border-box}
    body{font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#1a1a2e;padding:40px;background:white}
    h1{font-size:22px;font-weight:800;color:#1B2A4A}
    h1 span{color:#F26522}
    .section{margin:20px 0;padding:16px;border:1px solid #e5e7eb;border-radius:8px}
    .section h2{font-size:13px;font-weight:700;color:#1B2A4A;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid #eee}
    .row{display:flex;justify-content:space-between;padding:4px 0;font-size:11px;border-bottom:1px solid #f5f5f5}
    .row .label{color:#666}
    .row .value{font-weight:600}
    .total-box{background:#F26522;color:white;padding:12px 16px;border-radius:8px;display:flex;justify-content:space-between;font-size:16px;font-weight:800;margin-top:12px}
  </style></head><body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;border-bottom:3px solid #F26522;padding-bottom:16px;">
    <div>
      <h1><span>Tri Coast</span> Renovations</h1>
      <p style="font-size:11px;color:#888;margin-top:4px;">Quote Summary – SOLD</p>
    </div>
    <div style="text-align:right;">
      <p style="font-size:14px;font-weight:700;color:#1B2A4A">${quote.quote_number || ''}</p>
      <p style="font-size:11px;color:#888">Sold: ${soldDate}</p>
    </div>
  </div>

  <div class="section">
    <h2>Customer Information</h2>
    <div class="row"><span class="label">Name</span><span class="value">${quote.customer_name || ''}</span></div>
    ${quote.customer_email ? `<div class="row"><span class="label">Email</span><span class="value">${quote.customer_email}</span></div>` : ''}
    ${quote.customer_phone ? `<div class="row"><span class="label">Phone</span><span class="value">${quote.customer_phone}</span></div>` : ''}
    ${quote.customer_address ? `<div class="row"><span class="label">Address</span><span class="value">${quote.customer_address}</span></div>` : ''}
    ${customer?.region ? `<div class="row"><span class="label">Region</span><span class="value">${customer.region}</span></div>` : ''}
  </div>

  <div class="section">
    <h2>Quote Details</h2>
    <div class="row"><span class="label">Quote Number</span><span class="value">${quote.quote_number || ''}</span></div>
    <div class="row"><span class="label">Renovation Type</span><span class="value">${quote.renovation_type || ''}</span></div>
    <div class="row"><span class="label">Quote Date</span><span class="value">${quoteDate}</span></div>
    ${quote.store_name ? `<div class="row"><span class="label">Store</span><span class="value">${quote.store_name}${quote.store_number ? ' #' + quote.store_number : ''}</span></div>` : ''}
    <div class="row"><span class="label">Sales Rep</span><span class="value">${quote.sales_rep_name || ''}</span></div>
    ${quote.sales_rep_email ? `<div class="row"><span class="label">Sales Rep Email</span><span class="value">${quote.sales_rep_email}</span></div>` : ''}
  </div>

  <div class="section">
    <h2>Financial Summary</h2>
    <div class="row"><span class="label">Services Total</span><span class="value">${formatCurrency(quote.service_total)}</span></div>
    <div class="row"><span class="label">Materials Total</span><span class="value">${formatCurrency(quote.material_total)}</span></div>
    ${quote.management_fee > 0 ? `<div class="row"><span class="label">Management Fee</span><span class="value">${formatCurrency(quote.management_fee)}</span></div>` : ''}
    <div class="row"><span class="label">Subtotal</span><span class="value">${formatCurrency(quote.subtotal)}</span></div>
    <div class="row"><span class="label">HST (${quote.tax_rate || 13}%)</span><span class="value">${formatCurrency(quote.tax_amount)}</span></div>
    <div class="total-box"><span>TOTAL</span><span>${formatCurrency(quote.total)}</span></div>
  </div>
  </body></html>`;
}

// ── DocRaptor PDF Conversion ─────────────────────────────────────────────────

async function htmlToPdf(html, filename) {
  const apiKey = Deno.env.get('DOCRAPTOR_API_KEY');
  const response = await fetch('https://docraptor.com/docs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_credentials: apiKey,
      doc: {
        document_content: html,
        name: filename,
        document_type: 'pdf',
        test: false,
      },
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`DocRaptor error: ${response.status} – ${err}`);
  }

  return await response.arrayBuffer();
}

// ── SharePoint Upload ────────────────────────────────────────────────────────

async function getSharePointDrive(accessToken, region) {
  const REGION_TO_SITE = {
    'Ontario': 'TriCoastOntario',
    'British Columbia': 'TriCoastBritishColumbia',
    'Calgary': 'TriCoastCalgary',
    'Edmonton': 'TriCoastEdmonton',
  };

  const siteName = REGION_TO_SITE[region];
  if (!siteName) throw new Error(`No SharePoint site mapped for region: ${region}`);

  const rootRes = await fetch('https://graph.microsoft.com/v1.0/sites/root', { headers: { Authorization: `Bearer ${accessToken}` } });
  const rootData = await rootRes.json();
  const tenant = rootData.siteCollection?.hostname;
  if (!tenant) throw new Error('Could not resolve SharePoint tenant');

  const siteRes = await fetch(`https://graph.microsoft.com/v1.0/sites/${tenant}:/sites/${siteName}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  const siteData = await siteRes.json();
  if (!siteData.id) throw new Error(`Could not find site: ${siteName}`);

  const drivesRes = await fetch(`https://graph.microsoft.com/v1.0/sites/${siteData.id}/drives`, { headers: { Authorization: `Bearer ${accessToken}` } });
  const drivesData = await drivesRes.json();
  const drive = (drivesData.value || []).find(d => d.name === 'Pricing Program');
  if (!drive) throw new Error(`Could not find "Pricing Program" library in site: ${siteName}`);

  return drive.id;
}

async function uploadFileToSharePoint(accessToken, driveId, folderPath, fileName, fileBuffer, mimeType) {
  const encodedPath = encodeURIComponent(folderPath);
  const uploadRes = await fetch(
    `https://graph.microsoft.com/v1.0/drives/${driveId}/root:/${encodedPath}/${encodeURIComponent(fileName)}:/content`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': mimeType,
      },
      body: fileBuffer,
    }
  );
  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    // Idempotent re-runs: if the file already exists (nameAlreadyExists), treat as success
    if (uploadRes.status === 409 || errText.includes('nameAlreadyExists')) {
      console.warn(`File already exists, skipping: ${fileName}`);
      return { id: null, name: fileName, skipped: true };
    }
    throw new Error(`Failed to upload ${fileName}: ${errText}`);
  }
  return await uploadRes.json();
}

// ── Main Handler ─────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    const body = await req.json();
    const quoteId = body.quote_id || body.data?.id || body.event?.entity_id;
    const quoteStatus = body.data?.status;

    if (!quoteId) {
      return Response.json({ error: 'Missing quote_id' }, { status: 400 });
    }

    // Only proceed if quote is sold (when triggered by automation)
    if (quoteStatus && quoteStatus !== 'Sold' && quoteStatus !== 'Sold Paid in Full') {
      return Response.json({ skipped: true, reason: `Quote status is "${quoteStatus}", not Sold` });
    }

    // Fetch all required data in parallel
    const [quotes, services, materials, attachments] = await Promise.all([
      base44.asServiceRole.entities.Quote.filter({ id: quoteId }),
      base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quoteId }),
      base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quoteId }),
      base44.asServiceRole.entities.QuoteAttachment.filter({ quote_id: quoteId }),
    ]);

    const quote = quotes[0];
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    // Only process sold quotes
    if (quote.status !== 'Sold' && quote.status !== 'Sold Paid in Full') {
      return Response.json({ skipped: true, reason: `Quote status is "${quote.status}", not Sold` });
    }

    // Fetch customer for region info
    let customer = null;
    if (quote.customer_id) {
      const customers = await base44.asServiceRole.entities.Customer.filter({ id: quote.customer_id });
      customer = customers[0];
    }

    const region = customer?.region || quote.region;
    if (!region) return Response.json({ error: 'Quote/customer has no region set' }, { status: 400 });

    // Get SharePoint access token and drive
    console.log(`Connecting to SharePoint for region: ${region}`);
    const { accessToken } = await base44.asServiceRole.connectors.getConnection('share_point');
    const driveId = await getSharePointDrive(accessToken, region);

    const folderPath = (quote.customer_name || '')
      .replace(/["*<>?\\/|#:~%&{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!folderPath) return Response.json({ error: 'Missing customer_name for folder path' }, { status: 400 });
    const quoteNum = quote.quote_number || quoteId;

    console.log(`Generating PDFs for quote: ${quoteNum}`);
    // Generate all PDFs in parallel
    const [summaryPdf, quotePdf, contractPdf, finishedMaterialsPdf] = await Promise.all([
      htmlToPdf(buildSummaryHtml(quote, customer), `${quoteNum}-summary.pdf`),
      htmlToPdf(buildScopeHtml(quote, services, materials), `${quoteNum}-quote.pdf`),
      htmlToPdf(buildContractHtml(quote, services, materials), `${quoteNum}-contract.pdf`),
      htmlToPdf(buildFinishedMaterialsPOHtml(quote, materials), `${quoteNum}-finished-materials-po.pdf`),
    ]);

    console.log(`Uploading PDFs to SharePoint folder: ${folderPath}`);
    // Upload generated PDFs in parallel
    await Promise.all([
      uploadFileToSharePoint(accessToken, driveId, folderPath, `${quoteNum}-summary.pdf`, summaryPdf, 'application/pdf'),
      uploadFileToSharePoint(accessToken, driveId, folderPath, `${quoteNum}-quote.pdf`, quotePdf, 'application/pdf'),
      uploadFileToSharePoint(accessToken, driveId, folderPath, `${quoteNum}-contract.pdf`, contractPdf, 'application/pdf'),
      uploadFileToSharePoint(accessToken, driveId, folderPath, `${quoteNum}-finished-materials-po.pdf`, finishedMaterialsPdf, 'application/pdf'),
    ]);

    // Upload existing attachments
    for (const att of attachments) {
      if (!att.file_url) continue;
      const attRes = await fetch(att.file_url);
      if (attRes.ok) {
        const attBuffer = await attRes.arrayBuffer();
        const mimeType = att.file_type || 'application/octet-stream';
        await uploadFileToSharePoint(accessToken, driveId, folderPath, att.file_name, attBuffer, mimeType);
      } else {
        console.warn(`Could not fetch attachment: ${att.file_name}`);
      }
    }

    console.log(`Successfully uploaded ${4 + attachments.length} files for quote ${quoteNum}`);
    return Response.json({
      success: true,
      files_uploaded: 4 + attachments.length,
      folder: folderPath,
      region,
    });
  } catch (error) {
    console.error('uploadQuoteDocumentsToSharePoint error:', error.message, error.stack);
    return Response.json({ error: error.message }, { status: 500 });
  }
});