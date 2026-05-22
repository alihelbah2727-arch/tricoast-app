import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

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

const formatCurrency = (n) => {
  const num = parseFloat(n) || 0;
  return new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(num);
};

const getTaxLabel = (region) => region === 'British Columbia' ? 'GST' : 'HST';

const getDesc = (s) => s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name || '';

Deno.serve(async (req) => {
  try {
    const { quote_id } = await req.json();

    if (!quote_id) {
      return Response.json({ error: 'Missing quote_id' }, { status: 400 });
    }

    const base44 = createClientFromRequest(req);

    const [quotes, services, materials] = await Promise.all([
      base44.asServiceRole.entities.Quote.filter({ id: quote_id }),
      base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id }),
      base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id }),
    ]);

    const quote = quotes[0];
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    // Fetch source quotes if merged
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
    const taxAmount = quote.tax_amount || 0;
    const total = quote.total || 0;
    const taxRate = quote.tax_rate || 13;
    const monthly = total * 0.00899;
    const condoCharge = quote.condo_charge || 0;
    const taxLabel = getTaxLabel(quote.region);

    const quoteDate = quote.quote_date
      ? new Date(quote.quote_date).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })
      : '';

    const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png';
    const hdLogoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/1ee799ab9_image.png';

    // Build service groups HTML — same logic as buildScopeHTML in QuotePreview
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
            const items = renoGrouped[key];
            const rows = items.map((s, i) => `<div style="padding:8px 12px;border-bottom:${i < items.length - 1 ? '1px solid #f0f0f0' : 'none'};background:${i % 2 === 0 ? 'white' : '#f8f9fa'};font-size:11px;color:#555;line-height:1.5;">${getDesc(s)}</div>`).join('');
            return `<div style="margin-bottom:12px;">
              <div style="background:#1B2A4A;color:white;padding:6px 12px;border-radius:4px 4px 0 0;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.3px;">${key}</div>
              <div style="border:1px solid #e5e7eb;border-top:none;border-radius:0 0 4px 4px;overflow:hidden;">${rows}</div>
            </div>`;
          }).join('');
        return `<div style="margin-bottom:20px;">
          <div style="background:#F26522;color:white;padding:6px 14px;border-radius:6px;font-size:13px;font-weight:800;margin-bottom:10px;">${renoType}</div>
          ${innerHtml}
        </div>`;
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
          const items = grouped[key];
          const rows = items.map((s, i) => `<div style="padding:8px 12px;border-bottom:${i < items.length - 1 ? '1px solid #f0f0f0' : 'none'};background:${i % 2 === 0 ? 'white' : '#f8f9fa'};font-size:11px;color:#555;line-height:1.5;">${getDesc(s)}</div>`).join('');
          return `<div style="margin-bottom:16px;">
            <div style="background:#1B2A4A;color:white;padding:6px 12px;border-radius:4px 4px 0 0;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.3px;">${key}</div>
            <div style="border:1px solid #e5e7eb;border-top:none;border-radius:0 0 4px 4px;overflow:hidden;">${rows}</div>
          </div>`;
        }).join('');
    }

    // Materials table HTML
    const materialsTableHtml = validMaterials.length > 0 ? `
      <div style="font-size:13px;font-weight:700;color:#1B2A4A;margin:16px 0 8px 0;">Material Allowances</div>
      <table style="width:100%;border-collapse:collapse;">
        <thead>
          <tr>
            <th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px;">Material</th>
            <th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px;">Description</th>
            <th style="background:#1B2A4A;color:white;text-align:center;padding:8px 12px;font-size:11px;">Qty</th>
            <th style="background:#1B2A4A;color:white;text-align:right;padding:8px 12px;font-size:11px;">Price / Allowance</th>
            <th style="background:#1B2A4A;color:white;text-align:right;padding:8px 12px;font-size:11px;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${validMaterials.map((m, i) => {
            const unitPrice = (m.unit_price || 0) > 0 ? m.unit_price : (m.material_allowance || 0);
            const rowTotal = unitPrice * (m.quantity || 1);
            return `<tr style="background:${i % 2 === 0 ? 'white' : '#f8f9fa'};">
              <td style="padding:8px 12px;font-size:12px;border-bottom:1px solid #eee;">${m.material}</td>
              <td style="padding:8px 12px;font-size:11px;color:#666;border-bottom:1px solid #eee;">${m.description || ''}</td>
              <td style="padding:8px 12px;font-size:12px;text-align:center;border-bottom:1px solid #eee;">${m.quantity || 1}</td>
              <td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee;">${unitPrice > 0 ? formatCurrency(unitPrice) : '—'}</td>
              <td style="padding:8px 12px;font-size:12px;text-align:right;font-weight:600;border-bottom:1px solid #eee;">${formatCurrency(rowTotal)}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>` : '';

    // Merged from banner
    const mergedBannerHtml = sourceQuotes.length > 0 ? `
      <div style="background:#f8f9fa;border:1px solid #e5e7eb;border-radius:8px;padding:10px 16px;margin-bottom:20px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
        <span style="font-size:10px;font-weight:700;color:#888;text-transform:uppercase;letter-spacing:0.5px;">Merged from:</span>
        ${sourceQuotes.map(sq => `<span style="display:inline-flex;align-items:center;gap:6px;background:white;border:1px solid #e5e7eb;border-radius:999px;padding:3px 10px;font-size:11px;font-weight:500;color:#374151;">
          <span style="color:#F26522;font-family:monospace;">${sq.quote_number}</span>
          ${sq.renovation_type ? `<span style="color:#9ca3af;">·</span><span>${sq.renovation_type}</span>` : ''}
        </span>`).join('')}
      </div>` : '';

    // Optional items HTML
    const optionalHtml = (optionalServices.length > 0 || quote.optional_line_items) ? `
      <div style="background:#f0f8ff;border:1px solid #b3d9ff;border-radius:8px;padding:16px;margin-top:16px;">
        <div style="font-size:13px;font-weight:700;margin-bottom:10px;color:#1B2A4A;">Optional Line Items</div>
        ${optionalServices.map((s, i) => `<div style="display:flex;justify-content:space-between;padding:6px 10px;border-bottom:${i < optionalServices.length - 1 ? '1px solid #d9eeff' : 'none'};font-size:11px;">
          <span style="color:#555;">${s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name}</span>
          ${s.unit_price > 0 ? `<span style="font-weight:600;color:#1B2A4A;margin-left:12px;white-space:nowrap;">${s.unit_price.toFixed(2)}</span>` : ''}
        </div>`).join('')}
        ${quote.optional_line_items ? `<p style="font-size:11px;color:#555;white-space:pre-wrap;margin-top:8px;">${quote.optional_line_items}</p>` : ''}
      </div>` : '';

    // Notes HTML
    const notesHtml = quote.notes ? `
      <div style="background:#fffbf0;border:1px solid #ffd89b;border-radius:8px;padding:16px;margin-top:16px;">
        <div style="font-size:12px;font-weight:600;margin-bottom:6px;color:#1B2A4A;">Notes</div>
        <p style="font-size:11px;color:#555;white-space:pre-wrap;margin:0;">${quote.notes}</p>
      </div>` : '';

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Quote ${quote.quote_number}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #1a1a1a; padding: 36px 44px; background: white; margin: 0; }
</style>
</head>
<body>
  <!-- Header -->
  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #F26522;padding-bottom:16px;margin-bottom:18px;">
    <div style="display:flex;align-items:center;gap:16px;">
      <img src="${logoUrl}" alt="TriCoast" style="height:60px;width:auto;"/>
      <div style="border-left:1px solid #e5e7eb;padding-left:12px;">
        <img src="${hdLogoUrl}" alt="Home Depot" style="height:48px;object-fit:contain;"/>
      </div>
    </div>
    <div style="text-align:right;">
      <div style="font-size:16px;font-weight:800;color:#1B2A4A;">QUOTATION</div>
      <div style="font-size:12px;color:#555;margin-top:2px;">${quote.quote_number || ''}</div>
      <div style="font-size:11px;color:#888;">${quoteDate}</div>
    </div>
  </div>

  ${mergedBannerHtml}

  <!-- Customer & Consultant -->
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:24px;">
    <div style="background:#f6f7f8;border-radius:8px;padding:14px;">
      <div style="font-size:10px;text-transform:uppercase;color:#999;font-weight:700;margin-bottom:6px;">Customer</div>
      <div style="font-weight:700;font-size:13px;">${quote.customer_name || ''}</div>
      ${quote.customer_address ? `<div style="font-size:11px;color:#555;margin-top:2px;">${quote.customer_address}</div>` : ''}
      ${quote.customer_email ? `<div style="font-size:11px;color:#555;">${quote.customer_email}</div>` : ''}
      ${quote.customer_phone ? `<div style="font-size:11px;color:#555;">${quote.customer_phone}</div>` : ''}
    </div>
    <div style="background:#f6f7f8;border-radius:8px;padding:14px;">
      <div style="font-size:10px;text-transform:uppercase;color:#999;font-weight:700;margin-bottom:6px;">Consultant</div>
      <div style="font-weight:700;font-size:13px;">${quote.sales_rep_name || ''}</div>
      ${quote.sales_rep_email ? `<div style="font-size:11px;color:#555;margin-top:2px;">${quote.sales_rep_email}</div>` : ''}
      ${quote.sales_rep_phone ? `<div style="font-size:11px;color:#555;">${quote.sales_rep_phone}</div>` : ''}
      ${quote.store_name ? `<div style="font-size:11px;color:#555;">Store: ${quote.store_name}${quote.store_number ? ' (' + quote.store_number + ')' : ''}</div>` : ''}
      ${quote.district ? `<div style="font-size:11px;color:#555;">District: ${quote.district}</div>` : ''}
    </div>
  </div>

  <!-- Scope Title -->
  <div style="text-align:center;font-weight:700;font-size:13px;margin:14px 0;padding:8px 0;border-top:1px solid #d9d9d9;border-bottom:1px solid #d9d9d9;color:#1B2A4A;">
    SCOPE OF WORK – ${quote.renovation_type || ''} – ${quoteDate}
  </div>

  ${serviceGroupsHtml}
  ${materialsTableHtml}

  <!-- Totals -->
  <div style="max-width:320px;margin-left:auto;margin-top:16px;border-top:1px solid #d9d9d9;padding-top:12px;">
    ${condoCharge > 0 ? `<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #f0f0f0;font-size:12px;"><span style="color:#666;">Condo Surcharge (10%):</span><span style="font-weight:600;">${formatCurrency(condoCharge)}</span></div>` : ''}
    <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #f0f0f0;font-size:12px;">
      <span style="color:#666;">Subtotal:</span>
      <span style="font-weight:600;">${formatCurrency(subtotal)} <span style="font-weight:400;color:#888;">(+${taxLabel})</span></span>
    </div>
    <div style="background:#F26522;color:white;padding:12px 16px;border-radius:8px;margin-top:8px;display:flex;justify-content:space-between;font-size:16px;font-weight:700;">
      <span>TOTAL</span><span>${formatCurrency(total)}</span>
    </div>
  </div>

  ${monthly > 0 ? `<div style="margin-top:12px;padding:10px 14px;background:#f0f7ff;border:1px solid #b3d4f5;border-radius:6px;font-size:11px;color:#1B2A4A;">💳 Home Depot Project Loan: <strong>$${monthly.toFixed(2)}/month for 60 months at 8.99% APR</strong></div>` : ''}

  ${optionalHtml}
  ${notesHtml}

  <div style="margin-top:32px;padding-top:14px;border-top:2px solid #eee;text-align:center;font-size:10px;color:#999;">
    Prices valid for 30 days from the quote date · Tri Coast Renovations · Home Depot Authorized Contractor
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
      return Response.json({ error: 'PDF generation failed', details: errText }, { status: 500 });
    }

    const pdfBuffer = await docraptorRes.arrayBuffer();
    const pdfBlob = new Blob([pdfBuffer], { type: 'application/pdf' });
    const pdfFile = new File([pdfBlob], `quote-${quote.quote_number || quote_id}.pdf`, { type: 'application/pdf' });

    const uploadResult = await base44.asServiceRole.integrations.Core.UploadFile({ file: pdfFile });
    return Response.json({ file_url: uploadResult.file_url });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});