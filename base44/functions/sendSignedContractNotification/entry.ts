import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Inline contract HTML builder (mirrors lib/contractUtils.js, but usable server-side)
function formatCurrency(val) {
  return '$' + (val || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function buildContractHTML(quote, services, materials) {
  const validMaterials = materials.filter(m => m.material);
  const validServices = services.filter(s => s.line_item_name);
  const total = quote.total || 0;
  const subtotal = quote.subtotal || 0;
  const taxAmount = quote.tax_amount || 0;
  const payment1 = total * 0.40;
  const payment2 = total * 0.40;
  const payment3 = total * 0.20;
  const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png';
  const address = quote.customer_address || '';

  const serviceDescHtml = validServices
    .map(s => `${s.line_item_name}${s.description ? ' – ' + s.description : ''}<br>`)
    .join('');

  const materialRowsHtml = validMaterials.map((m) => {
    const qty = m.quantity || 1;
    const unitPrice = m.unit_price || 0;
    const allowance = m.material_allowance || 0;
    const priceValue = unitPrice > 0 ? formatCurrency(unitPrice * qty) + ' (Unit Price)' : formatCurrency(allowance * qty) + ' (Allowance)';
    return `<tr><td>${qty}</td><td>${m.sku || ''}</td><td><strong>${m.material}</strong></td><td>${priceValue}</td></tr>`;
  }).join('');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset='utf-8'>
<title>Signed Contract – ${quote.quote_number}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; margin: 0; }
  .page { width: 850px; margin: 0px; background: #ffffff; border: 1px solid #000; padding: 8px 14px; box-sizing: border-box; }
  .page1 { min-height: 1050px; height: auto; overflow: visible; position: relative; padding-bottom: 12px; }
  .page2 { min-height: auto; height: auto; page-break-after: always; page-break-before: always; }
  .page3 { min-height: 1050px; height: auto; page-break-before: always; position: relative; }
  .logo { height: 40px; max-width: 85px; object-fit: contain; }
  .header-row { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px; }
  .logo-box { border: 1px solid #000; padding: 4px 5px; font-weight: bold; font-size: 13px; text-align: center; }
  .title-block { text-align: center; flex: 1; font-weight: bold; font-size: 14px; }
  .title-block small { display: block; font-weight: normal; font-size: 10px; margin-top: 4px; }
  .top-right-box { border: 1px solid #000; padding: 2px 4px; font-size: 8px; min-width: 190px; }
  .top-right-box div { margin-bottom: 2px; }
  table.form-grid { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
  table.form-grid td { border: 1px solid #000; padding: 3px 4px; vertical-align: top; }
  table.form-grid td.label { width: 22%; background: #f5f5f5; font-weight: bold; }
  .section-title { font-weight: bold; margin: 10px 0 4px 0; font-size: 11px; }
  .description-box { border: 1px solid #000; min-height: 60px; height: auto; padding: 4px; white-space: normal; word-wrap: break-word; overflow-wrap: break-word; overflow: visible; }
  .payment-row { display: flex; margin-top: 6px; }
  .payment-block { flex: 1; border: 1px solid #000; padding: 4px; font-size: 10px; }
  .payment-block + .payment-block { border-left: none; }
  .payment-label { font-weight: bold; display: block; margin-bottom: 3px; }
  .totals-table { width: 100%; border-collapse: collapse; margin-top: 4px; margin-bottom: 4px; }
  .totals-table th, .totals-table td { border: 1px solid #000; padding: 3px 4px; font-size: 10px; }
  .totals-table th { background: #f5f5f5; text-align: left; }
  .right { text-align: right; }
  .note { font-size: 9px; }
  .signature-area { margin-top: 8px; font-size: 10px; }
  .sig-row { display: flex; justify-content: space-between; margin-top: 4px; }
  .sig-block { width: 48%; }
  .line { border-bottom: 1px solid #000; height: 6px; margin-top: 1px; margin-bottom: 2px; }
  .footer { font-size: 8px; margin-top: 16px; text-align: center; }
  .products-table { width: 100%; border-collapse: collapse; margin-top: 12px; margin-bottom: 12px; }
  .products-table th, .products-table td { border: 1px solid #000; padding: 3px 4px; font-size: 10px; }
  .products-table th { background: #f5f5f5; }
  .initials-row { display: flex; justify-content: flex-end; margin-top: 18px; font-size: 10px; }
  .initials-cell { text-align: center; width: 130px; }
  .page3-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px; position: relative; }
  .page3-title { text-align: center; flex: 1; font-weight: bold; font-size: 14px; }
  .page3-title small { display: block; font-weight: normal; font-size: 10px; }
  .page3-sig { position: absolute; right: 0; top: 0; font-size: 10px; min-width: 180px; }
  .terms-box { background: #fff8d0; padding: 10px 12px; font-size: 9px; line-height: 1.3; }
  .terms-box h4 { margin: 6px 0 3px 0; font-size: 10px; text-transform: uppercase; }
  .terms-box p { margin: 3px 0; }
</style>
</head>
<body>
<div class='page page1'>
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
    <div class='payment-block'><span class='payment-label'>Price quoted will be valid for 30 days</span>COMMENCEMENT DATE<br><span class='note'>Note: Subject to receipt of all necessary permits.</span></div>
    <div class='payment-block'><span class='payment-label'>PRODUCTS AND SERVICES</span><br>SUB TOTAL ${formatCurrency(subtotal)}<br>GST / HST ${formatCurrency(taxAmount)}<br><br><strong>TOTAL ${formatCurrency(total)}</strong></div>
  </div>
  <table class='totals-table'>
    <tr><th>PAID ON SIGNING<br>Payment #1 – 40%</th><th>PAID ON JOB START<br>Payment #2 – 40%</th><th>PAID ON COMPLETION<br>Payment #3 – 20%</th><th class='right'>TOTAL PAYABLE</th></tr>
    <tr><td>${formatCurrency(payment1)}</td><td>${formatCurrency(payment2)}</td><td>${formatCurrency(payment3)}</td><td>${formatCurrency(total)}</td></tr>
  </table>
  <div class='signature-area'>
    <p class='note'>By signing this contract, you agree to allow Home Depot to charge the Total Payable to your account per the terms above.</p>
    <div class='sig-row'>
      <div class='sig-block'>CUSTOMER SIGNATURE<br>
        ${quote.customer_signature ? `<img src='${quote.customer_signature}' style='max-height:50px;max-width:220px;display:block;background:white;border:1px solid #ccc;border-radius:4px;padding:2px;' alt='Customer Signature'/>` : "<div class='line'></div>"}
        DATE SIGNED<br><div style='font-size:10px;padding-top:2px;'>${quote.customer_signature_date || ''}</div>
      </div>
      <div class='sig-block'>SERVICE PROVIDER SIGNATURE<br>
        ${quote.rep_signature ? `<img src='${quote.rep_signature}' style='max-height:50px;max-width:220px;display:block;background:white;border:1px solid #ccc;border-radius:4px;padding:2px;' alt='Rep Signature'/>` : "<div class='line'></div>"}
        DATE SIGNED<br><div style='font-size:10px;padding-top:2px;'>${quote.rep_signature_date || ''}</div>
      </div>
    </div>
  </div>
</div>
<div class='page page2'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 2 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'><img class='logo' src='${logoUrl}' alt='Logo' /></div>
    <div class='title-block'>PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS<small>SOLD, FURNISHED AND INSTALLED BY AN AUTHORIZED CONTRACTOR OF<br>HOME DEPOT OF CANADA INC. ('HOME DEPOT').</small></div>
    <div class='top-right-box'><div><strong>HD STORE No.</strong> ___________________</div><div><strong>CONTRACT No.</strong> __________________</div></div>
  </div>
  <div style='display: flex; justify-content: space-between; width: 100%; padding-bottom: 8px;'>
    <div style='width: 48%; border: 1px solid #000; padding: 8px;'><strong>CUSTOMER NAME</strong><br>${quote.customer_name || ''}</div>
    <div style='width: 48%; border: 1px solid #000; padding: 8px;'><strong>INSTALLATION ADDRESS</strong><br>${address}</div>
  </div>
  <div class='section-title'>DESCRIPTION OF PRODUCTS AND SERVICES TO BE PROVIDED:</div>
  <table class='products-table'>
    <tr><th style='width:70px;'>QTY.</th><th style='width:150px;'>SKU / MODEL #</th><th>DESCRIPTION</th><th style='width:140px;'>ALLOWANCE</th></tr>
    ${materialRowsHtml || '<tr><td colspan="4" style="text-align:center;color:#888;">No materials listed.</td></tr>'}
  </table>
  <div class='section-title'>ADDITIONAL INFORMATION</div>
  <div style='border:1px solid #000;height:200px;'></div>
  <div class='note' style='margin-top:10px;'>Customer Initials: By initialing, you agree that you have read and accepted all Terms and Conditions.</div>
  <div class='initials-row' style='margin-top:16px;'>
    <div class='sig-block'>CUSTOMER INITIALS/DATE<br>
      ${quote.customer_signature ? `<img src='${quote.customer_signature}' style='max-height:40px;max-width:130px;display:block;background:white;border:1px solid #ccc;border-radius:4px;padding:2px;' alt='Customer Signature'/>` : "<div class='line'></div>"}
      <div style='font-size:9px;padding-top:4px;'>${quote.customer_signature_date || ''}</div>
    </div>
    <div class='sig-block'>SERVICE PROVIDER INITIALS/DATE<br>
      ${quote.rep_signature ? `<img src='${quote.rep_signature}' style='max-height:40px;max-width:130px;display:block;background:white;border:1px solid #ccc;border-radius:4px;padding:2px;' alt='Rep Signature'/>` : "<div class='line'></div>"}
      <div style='font-size:9px;padding-top:4px;'>${quote.rep_signature_date || ''}</div>
    </div>
  </div>
</div>
<div class='page page3'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 3 OF 4</div>
  <div class='page3-header'>
    <div class='logo-box'><img class='logo' src='${logoUrl}' alt='Logo' /></div>
    <div class='page3-title'>PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS<small>TERMS AND CONDITIONS</small></div>
    <div class='page3-sig'><br><br>SIGNATURE: __________________<br><br>DATE: __________________</div>
  </div>
  <div class='terms-box'>
    <h4>Authorization.</h4><p>"You" means the customer set forth on this Proposal and Agreement for Installation and any attached or incorporated documents (collectively, the "Agreement"). You authorize Home Depot or its agents: (1) to arrange for an independent contractor, licenced where required by law (the "Service Provider") to provide the installation of goods and services specified in this Agreement (the "Installation"); (2) to inspect the Installation; and (3) to pay the balance due, if any, to the Service Provider when the Installation is complete, from monies paid by You to Home Depot.</p>
    <h4>Warranty and Handling.</h4><p>Home Depot warrants the workmanship of the Installation for one year from its completion date. Home Depot will repair, at no charge to You, any defects due to faulty workmanship appearing during the one year period.</p>
    <h4>Payment.</h4><p>You are responsible for compliance with all of Home Depot's payment procedures. The Service Provider is not obligated to commence the Installation until this Agreement has been signed by both parties.</p>
  </div>
</div>
<div class='page page3'>
  <div style='text-align:right; font-size:10px; margin-bottom:4px;'>PAGE 4 OF 4</div>
  <div class='header-row'>
    <div class='logo-box'><img class='logo' src='${logoUrl}' alt='Logo' /></div>
    <div class='title-block'>PROPOSAL AND AGREEMENT FOR<br>INTERIOR RENOVATIONS<small>YOUR RIGHTS UNDER THE CONSUMER PROTECTION ACT, 2002</small></div>
    <div class='top-right-box'><div><strong>HD STORE No.</strong> ___________________</div><div><strong>CONTRACT No.</strong> __________________</div></div>
  </div>
  <div class='terms-box' style='background:#fff; border:1px solid #000; padding:10px 12px; font-size:9px; line-height:1.4;'>
    <p>You may cancel this agreement at any time during the period that ends <strong>ten (10) days</strong> after the day You receive a written copy of the agreement.</p>
  </div>
  <div class='sig-row' style='margin-top:24px;'>
    <div class='sig-block'>CUSTOMER SIGNATURE<br>
      ${quote.customer_signature ? `<img src='${quote.customer_signature}' style='max-height:50px;max-width:220px;display:block;background:white;border:1px solid #ccc;border-radius:4px;padding:2px;' alt='Customer Signature'/>` : "<div class='line'></div>"}
      DATE SIGNED<br><div style='font-size:10px;padding-top:2px;'>${quote.customer_signature_date || ''}</div>
    </div>
    <div class='sig-block'>SERVICE PROVIDER SIGNATURE<br>
      ${quote.rep_signature ? `<img src='${quote.rep_signature}' style='max-height:50px;max-width:220px;display:block;background:white;border:1px solid #ccc;border-radius:4px;padding:2px;' alt='Rep Signature'/>` : "<div class='line'></div>"}
      DATE SIGNED<br><div style='font-size:10px;padding-top:2px;'>${quote.rep_signature_date || ''}</div>
    </div>
  </div>
  <div class='footer' style='position:absolute; bottom:10px; width:95%;'>WHITE – HOME DEPOT&nbsp;&nbsp;&nbsp;&nbsp;YELLOW – CUSTOMER ACCEPTANCE</div>
</div>
</body>
</html>`;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const quoteId = body?.event?.entity_id || body?.quote_id;

    if (!quoteId) {
      return Response.json({ error: 'Missing quote_id' }, { status: 400 });
    }

    // Fetch all data concurrently
    const [quotes, services, materials] = await Promise.all([
      base44.asServiceRole.entities.Quote.filter({ id: quoteId }),
      base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quoteId }),
      base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quoteId }),
    ]);

    const quote = quotes[0];
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    // Only send if customer has signed
    if (!quote.customer_signature) {
      return Response.json({ skipped: true, reason: 'No customer signature yet' });
    }

    const contractHtml = buildContractHTML(quote, services, materials);
    const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png';
    const contractAttachment = {
      filename: `signed-contract-${quote.quote_number}.html`,
      content: btoa(unescape(encodeURIComponent(contractHtml))),
    };

    // --- 1. Alert the sales rep immediately ---
    if (quote.sales_rep_email) {
      const repEmailBody = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
          <div style="text-align:center;margin-bottom:20px;">
            <img src="${logoUrl}" alt="Tri Coast Renovations" style="max-width:200px;height:auto;" />
          </div>
          <div style="background:#e8f5e9;border-left:4px solid #2e7d32;padding:16px 20px;border-radius:4px;margin-bottom:20px;">
            <p style="margin:0;font-size:18px;font-weight:bold;color:#2e7d32;">🎉 Deal Signed! Contract Approved</p>
          </div>
          <p>Hi ${quote.sales_rep_name || 'there'},</p>
          <p><strong>${quote.customer_name}</strong> has officially signed their contract for a <strong>${quote.renovation_type}</strong>.</p>
          <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;">
            <tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;width:40%;">Quote #</td><td style="padding:8px;border:1px solid #e0e0e0;">${quote.quote_number}</td></tr>
            <tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;">Customer</td><td style="padding:8px;border:1px solid #e0e0e0;">${quote.customer_name}</td></tr>
            <tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;">Renovation Type</td><td style="padding:8px;border:1px solid #e0e0e0;">${quote.renovation_type}</td></tr>
            <tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;">Contract Total</td><td style="padding:8px;border:1px solid #e0e0e0;font-weight:bold;color:#2e7d32;">$${(quote.total || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}</td></tr>
            <tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;">Date Signed</td><td style="padding:8px;border:1px solid #e0e0e0;">${quote.customer_signature_date || 'Today'}</td></tr>
            ${quote.customer_address ? `<tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;">Address</td><td style="padding:8px;border:1px solid #e0e0e0;">${quote.customer_address}</td></tr>` : ''}
          </table>
          <p>The signed contract is attached. Please follow up with the customer and begin scheduling next steps.</p>
          <br/>
          <p style="color:#666;font-size:12px;">Tri Coast Renovations · Home Depot Authorized Contractor</p>
        </div>
      `;

      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'Tri Coast Renovations <noreply@tricoastrenovations.com>',
          to: [quote.sales_rep_email],
          subject: `🎉 Contract Signed – ${quote.customer_name} – ${quote.quote_number}`,
          html: repEmailBody,
          attachments: [contractAttachment],
        }),
      });
    }

    // --- 2. Send contract copy to the customer ---
    const customerRecipients = [quote.customer_email].filter(Boolean);
    if (customerRecipients.length === 0) {
      return Response.json({ success: true, note: 'Rep notified; no customer email on file.' });
    }

    const customerEmailBody = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
        <div style="text-align:center;margin-bottom:20px;">
          <img src="${logoUrl}" alt="Tri Coast Renovations" style="max-width:200px;height:auto;" />
        </div>
        <p>Hi ${quote.customer_name || 'there'},</p>
        <p>Thank you for signing your contract with Tri Coast Renovations! Please find your signed contract attached for your records.</p>
        <p>Your consultant <strong>${quote.sales_rep_name || 'your sales representative'}</strong> will be in touch shortly to discuss next steps.</p>
        <br/>
        <p>Thank you,<br/>Tri Coast Renovations</p>
        <p style="color:#666;font-size:12px;">1-888-510-RENO (7366) · Home Depot Authorized Contractor</p>
      </div>
    `;

    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Tri Coast Renovations <noreply@tricoastrenovations.com>',
        to: customerRecipients,
        subject: `Your Signed Contract – ${quote.renovation_type} – ${quote.quote_number}`,
        html: customerEmailBody,
        attachments: [contractAttachment],
      }),
    });

    if (!resendRes.ok) {
      const err = await resendRes.text();
      return Response.json({ error: 'Failed to send customer email', details: err }, { status: 500 });
    }

    return Response.json({ success: true, repNotified: quote.sales_rep_email, customerNotified: quote.customer_email });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});