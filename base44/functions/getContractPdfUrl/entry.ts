import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const DOCRAPTOR_API_KEY = Deno.env.get('DOCRAPTOR_API_KEY');

Deno.serve(async (req) => {
  try {
    const { quote_id } = await req.json();

    if (!quote_id) {
      return Response.json({ error: 'Missing quote_id' }, { status: 400 });
    }

    const base44 = createClientFromRequest(req);

    // Fetch quote and line items as service role (public page — no user auth required)
    const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quote_id });
    const quote = quotes[0];
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    const services = await base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id });
    const materials = await base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id });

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

    const validServices = services.filter(s => s.line_item_name);
    const validMaterials = materials.filter(m => m.material);

    const serviceDescHtml = validServices.map(s => {
      const d = getDesc(s);
      return `${s.line_item_name}${d !== s.line_item_name ? ' – ' + d : ''}<br>`;
    }).join('');

    const materialRowsHtml = validMaterials.map(m => {
      const qty = m.quantity || 1;
      const allowance = m.material_allowance || 0;
      return `<tr><td>${qty}</td><td>${m.sku || ''}</td><td><strong>${m.material}</strong></td><td>${formatCurrency(allowance * qty)}</td></tr>`;
    }).join('');

    const contractHtml = `<!DOCTYPE html>
<html>
<head>
<meta charset='utf-8'>
<title>Home Services Proposal and Agreement</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; margin: 0; }
  .page { width: 850px; margin: 0 auto; background: #ffffff; border: 1px solid #000; padding: 8px 14px; box-sizing: border-box; page-break-after: always; }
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
    <tr><th>PAID ON SIGNING (40%)</th><th>PAID ON JOB START (40%)</th><th>PAID ON COMPLETION (20%)</th><th>TOTAL PAYABLE</th></tr>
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

    const formData = new FormData();
    formData.append('file', new Blob([pdfBuffer], { type: 'application/pdf' }), `contract-${quote.quote_number || quote_id}.pdf`);

    const appId = Deno.env.get('BASE44_APP_ID');
    const uploadRes = await fetch(`https://api.base44.com/api/apps/${appId}/integrations/Core/UploadFile`, {
      method: 'POST',
      body: formData,
    });

    if (!uploadRes.ok) {
      const errText = await uploadRes.text();
      return Response.json({ error: 'Upload failed', details: errText }, { status: 500 });
    }

    const uploadResult = await uploadRes.json();
    return Response.json({ file_url: uploadResult.file_url });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});