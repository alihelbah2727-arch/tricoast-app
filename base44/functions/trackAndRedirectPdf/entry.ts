import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const DOCRAPTOR_API_KEY = Deno.env.get('DOCRAPTOR_API_KEY');

const CONSTRUCTION_ORDER = [
  'Demolition (3PC)', 'Demolition',
  'Framing / drywall', 'Structural / Door Install',
  'Tub / Shower Area',
  'Flooring and Wall Install', 'Floor and Wall Install',
  'Plumbing', 'Plummbing - Existing',
  'Electrical', 'HVAC',
  'Drywall / Tape', 'Painting',
  'Disposal ', 'Powder Room', 'Flooring / Trim / Doors',
  'Kitchen Installation ', 'Backsplash', 'Stairs', 'Appliances', 'Laundry room', 'Flooring',
  'Add ons / custom finishes', 'Add ons / Custom Finishes', 'Shower Glass Options',
  'Custom', 'Tub-To-Shower',
];

const getTaxLabel = (region) => region === 'British Columbia' ? 'GST' : 'HST';
const getDesc = (s) => s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name || '';

async function generateQuotePdf(base44, quote_id) {
  const [quotes, services, materials] = await Promise.all([
    base44.asServiceRole.entities.Quote.filter({ id: quote_id }),
    base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id }),
    base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id }),
  ]);

  const quote = quotes[0];
  if (!quote) throw new Error('Quote not found');

  const mergedFromIds = quote.merged_from_quote_ids || [];
  const sourceQuotes = mergedFromIds.length > 0
    ? (await Promise.all(mergedFromIds.map(qid => base44.asServiceRole.entities.Quote.filter({ id: qid }).then(r => r[0])))).filter(Boolean)
    : [];

  const validServices = services
    .filter(s => s.category && s.line_item_name && !s.is_optional)
    .sort((a, b) => {
      const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
      const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
      return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
    });

  const validMaterials = materials.filter(m => m.material);
  const optionalServices = services.filter(s => s.is_optional && s.line_item_name);

  const subtotal = quote.subtotal || 0;
  const total = quote.total || 0;
  const condoCharge = quote.condo_charge || 0;
  const monthly = total > 0 ? total * 0.00899 : 0;
  const taxLabel = getTaxLabel(quote.region);

  const quoteDate = quote.quote_date
    ? new Date(quote.quote_date).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })
    : '';

  const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png';
  const hdLogoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/1ee799ab9_image.png';

  const isMergedQuote = sourceQuotes.length > 0;
  let serviceGroupsHtml = '';

  if (isMergedQuote) {
    const renoTypes = [...new Set(validServices.map(s => s.source_renovation_type || quote.renovation_type || ''))];
    serviceGroupsHtml = renoTypes.map(renoType => {
      const renoServices = validServices.filter(s => (s.source_renovation_type || quote.renovation_type || '') === renoType);
      const renoGrouped = {};
      renoServices.forEach(s => {
        const key = s.service_type || s.category;
        if (!renoGrouped[key]) renoGrouped[key] = [];
        renoGrouped[key].push(s);
      });
      const innerHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(renoGrouped)])]
        .filter(key => renoGrouped[key])
        .map(key => {
          const listItems = renoGrouped[key].map(s => `<li>${getDesc(s)}</li>`).join('');
          return `<div style="font-weight:700;margin:10px 0 4px 0;">${key}</div><ul style="margin:0 0 8px 18px;padding:0;">${listItems}</ul>`;
        }).join('');
      return `<div style="font-weight:800;font-size:13px;margin:16px 0 6px 0;padding:4px 8px;background:#f0f0f0;border-left:3px solid #F26522;">${renoType}</div>${innerHtml}`;
    }).join('');
  } else {
    const grouped = {};
    validServices.forEach(s => {
      const key = s.service_type || s.category;
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(s);
    });
    serviceGroupsHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(grouped)])]
      .filter(key => grouped[key])
      .map(key => {
        const listItems = grouped[key].map(s => `<li>${getDesc(s)}</li>`).join('');
        return `<div style="font-weight:700;margin:12px 0 6px 0;">${key}</div><ul style="margin:0 0 10px 18px;padding:0;">${listItems}</ul>`;
      }).join('');
  }

  const allowancesHtml = validMaterials.length > 0 ? `
    <div style="font-weight:700;margin:12px 0 6px 0;">Allowances</div>
    <ul style="margin:0 0 10px 18px;padding:0;">
      ${validMaterials.map(m => {
        const effectivePrice = (m.unit_price || 0) > 0 ? m.unit_price : (m.material_allowance || 0);
        const rowTotal = effectivePrice * (m.quantity || 1);
        const label = effectivePrice > 0 ? ` (${(m.unit_price || 0) > 0 ? 'unit price' : 'allowance'} ${rowTotal.toFixed(2)})` : '';
        return `<li>${m.material}${m.description ? ' – ' + m.description : ''}${label}</li>`;
      }).join('')}
    </ul>` : '';

  const mergedBreakdownHtml = sourceQuotes.length > 0 ? `
    <div style="margin-top:16px;border:1px solid #e5e7eb;border-radius:8px;padding:12px;background:#f8f9fa;">
      <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#888;letter-spacing:0.5px;margin-bottom:8px;">Merged From</div>
      ${sourceQuotes.map(sq => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid #eee;font-size:12px;">
          <div>
            <span style="font-family:monospace;color:#F26522;font-weight:600;">${sq.quote_number}</span>
            ${sq.renovation_type ? `<span style="color:#6b7280;margin-left:6px;">· ${sq.renovation_type}</span>` : ''}
          </div>
          <span style="font-weight:600;">${(sq.total || 0).toFixed(2)}</span>
        </div>`).join('')}
    </div>` : '';

  const optionalHtml = (optionalServices.length > 0 || quote.optional_line_items) ? `
    <div style="margin:20px 0;padding:12px;border:1px solid #a0c8f0;background:#f0f8ff;font-size:12px;border-radius:6px;">
      <strong>Optional Line Items</strong>
      ${optionalServices.map(s => `<div style="display:flex;justify-content:space-between;padding:5px 8px;background:white;border-radius:4px;border:1px solid #d9eeff;margin-top:4px;font-size:11px;">
        <span style="color:#555;">${s.description || s.line_item_name}</span>
        ${s.unit_price > 0 ? `<span style="font-weight:700;margin-left:12px;white-space:nowrap;">${s.unit_price.toFixed(2)}</span>` : ''}
      </div>`).join('')}
      ${quote.optional_line_items ? `<div style="margin-top:6px;font-size:11px;white-space:pre-wrap;">${quote.optional_line_items}</div>` : ''}
    </div>` : '';

  const notesHtml = quote.notes ? `
    <div style="margin:20px 0;padding:12px;border:1px solid #ddd;background:#f9f9f9;font-size:12px;">
      <strong>Notes:</strong><br>${quote.notes.replace(/\n/g, '<br>')}
    </div>` : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>Quote ${quote.quote_number}</title>
<style>
  @media print { @page { size: portrait; margin: 0.5in; } body { margin: 0 !important; } }
  body { font-family: Arial, sans-serif; margin: 0; padding: 32px 40px; color: #111; font-size: 12px; line-height: 1.4; max-width: 720px; margin-left: auto; margin-right: auto; }
  ul { line-height: 1.6; }
  li { margin-bottom: 2px; }
</style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;padding-bottom:14px;border-bottom:3px solid #F26522;">
    <div style="display:flex;align-items:center;gap:16px;">
      <img src="${logoUrl}" alt="TriCoast Logo" style="height:60px;width:auto;"/>
      <img src="${hdLogoUrl}" alt="Home Depot Home Services" style="height:54px;object-fit:contain;"/>
    </div>
    <div style="text-align:right;">
      <div style="font-size:16px;font-weight:800;color:#1B2A4A;">QUOTATION</div>
      <div style="font-size:12px;color:#555;margin-top:2px;">${quote.quote_number || ''}</div>
      <div style="font-size:11px;color:#888;">${quoteDate}</div>
    </div>
  </div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px;">
    <div style="background:#f6f7f8;border-radius:6px;padding:12px;">
      <div style="font-size:9px;text-transform:uppercase;color:#999;font-weight:700;margin-bottom:4px;">Customer</div>
      <div style="font-weight:700;font-size:12px;">${quote.customer_name || ''}</div>
      ${quote.customer_address ? `<div style="font-size:11px;color:#555;margin-top:2px;">${quote.customer_address}</div>` : ''}
      ${quote.customer_email ? `<div style="font-size:11px;color:#555;">${quote.customer_email}</div>` : ''}
      ${quote.customer_phone ? `<div style="font-size:11px;color:#555;">${quote.customer_phone}</div>` : ''}
    </div>
    <div style="background:#f6f7f8;border-radius:6px;padding:12px;">
      <div style="font-size:9px;text-transform:uppercase;color:#999;font-weight:700;margin-bottom:4px;">Consultant</div>
      <div style="font-weight:700;font-size:12px;">${quote.sales_rep_name || ''}</div>
      ${quote.sales_rep_email ? `<div style="font-size:11px;color:#555;margin-top:2px;">${quote.sales_rep_email}</div>` : ''}
      ${quote.sales_rep_phone ? `<div style="font-size:11px;color:#555;">${quote.sales_rep_phone}</div>` : ''}
      ${quote.store_name ? `<div style="font-size:11px;color:#555;">Store: ${quote.store_name}${quote.store_number ? ' (' + quote.store_number + ')' : ''}</div>` : ''}
    </div>
  </div>
  <div style="text-align:center;font-weight:700;font-size:13px;margin:14px 0;padding:8px 0;border-top:1px solid #d9d9d9;border-bottom:1px solid #d9d9d9;color:#1B2A4A;">
    SCOPE OF WORK – ${quote.renovation_type || ''} – ${quoteDate}
  </div>
  ${serviceGroupsHtml}
  ${allowancesHtml}
  ${mergedBreakdownHtml}
  <div style="margin-top:16px;border-top:1px solid #d9d9d9;padding-top:12px;max-width:280px;margin-left:auto;">
    <table style="width:100%;border-collapse:collapse;font-size:12px;">
      ${condoCharge > 0 ? `<tr><td style="color:#666;padding:3px 0;">Condo Surcharge (10%):</td><td style="text-align:right;font-weight:600;">${condoCharge.toFixed(2)}</td></tr>` : ''}
      <tr>
        <td style="color:#666;padding:3px 0;">Subtotal:</td>
        <td style="text-align:right;font-weight:600;">${subtotal.toFixed(2)} <span style="font-weight:400;color:#888;">(+${taxLabel})</span></td>
      </tr>
    </table>
  </div>
  ${monthly > 0 ? `<div style="color:#666;font-size:11px;margin-top:8px;text-align:right;">Low monthly cost on The Home Depot Project Loan: <strong>$${monthly.toFixed(2)} per month for 60 months at 8.99% APR</strong> — <a href="https://www.financeit.ca/s/2XdDYg" style="color:#F26522;">Apply here</a></div>` : ''}
  ${notesHtml}
  ${optionalHtml}
  <div style="margin-top:24px;padding-top:10px;border-top:1px solid #d9d9d9;font-size:10px;color:#999;text-align:center;">
    Prices valid for 30 days • Home Services
  </div>
</body>
</html>`;

  const docraptorRes = await fetch('https://docraptor.com/docs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_credentials: DOCRAPTOR_API_KEY,
      doc: {
        document_content: html,
        type: 'pdf',
        test: false,
        prince_options: { media: 'print' },
      },
    }),
  });

  if (!docraptorRes.ok) {
    const errText = await docraptorRes.text();
    throw new Error('PDF generation failed: ' + errText);
  }

  const pdfBuffer = await docraptorRes.arrayBuffer();
  const pdfBlob = new Blob([pdfBuffer], { type: 'application/pdf' });
  const pdfFile = new File([pdfBlob], `quote-${quote.quote_number || quote_id}.pdf`, { type: 'application/pdf' });

  const uploadResult = await base44.asServiceRole.integrations.Core.UploadFile({ file: pdfFile });
  return uploadResult.file_url;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const quote_id = url.searchParams.get('quote_id');
  const customer_email = url.searchParams.get('customer_email');
  const quote_number = url.searchParams.get('quote_number') || '';
  let pdf_url = url.searchParams.get('pdf_url');

  if (!quote_id && !pdf_url) {
    return new Response('Missing quote_id', { status: 400 });
  }

  // Legacy: direct pdf_url with no quote_id — just redirect
  if (!quote_id) {
    return Response.redirect(pdf_url, 302);
  }

  try {
    const base44 = createClientFromRequest(req);

    // Generate fresh PDF directly using asServiceRole — no nested function calls
    if (!pdf_url) {
      pdf_url = await generateQuotePdf(base44, quote_id);
    }

    if (!pdf_url) {
      return new Response('Could not generate PDF', { status: 500 });
    }

    // Track the view (best-effort)
    try {
      await base44.asServiceRole.entities.QuoteView.create({
        quote_id,
        quote_number,
        viewer_email: customer_email || 'unknown',
        viewer_name: customer_email || 'Customer',
        session_id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        view_start: new Date().toISOString(),
        view_end: new Date().toISOString(),
        duration_seconds: 0,
      });
    } catch (_trackErr) {
      // Ignore tracking errors — always redirect
    }
  } catch (err) {
    if (pdf_url) return Response.redirect(pdf_url, 302);
    return new Response('Error generating PDF: ' + err.message, { status: 500 });
  }

  return Response.redirect(pdf_url, 302);
});