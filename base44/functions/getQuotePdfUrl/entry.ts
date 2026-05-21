import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const DOCRAPTOR_API_KEY = Deno.env.get('DOCRAPTOR_API_KEY');

const CONSTRUCTION_ORDER = ['Labour', 'Plumbing', 'Electrical', 'HVAC', 'Custom'];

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

    const formatCurrency = (n) => {
      const num = parseFloat(n) || 0;
      return new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(num);
    };

    const getDesc = (s) => s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || '';

    const validServices = services
      .filter(s => s.line_item_name && !s.is_optional)
      .sort((a, b) => {
        const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
        const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
        return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
      });

    const groupedServices = {};
    validServices.forEach(s => {
      const key = s.service_type || s.category;
      if (!groupedServices[key]) groupedServices[key] = [];
      groupedServices[key].push(s);
    });

    const validMaterials = materials.filter(m => m.material);

    const quoteDate = quote.quote_date
      ? new Date(quote.quote_date).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })
      : '';

    const scopeGroupsHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(groupedServices)])]
      .filter(key => groupedServices[key])
      .map(key => {
        const items = groupedServices[key];
        const bullets = items.map(s => {
          const desc = getDesc(s);
          return `<li><strong>${s.line_item_name}</strong>${desc ? ' – ' + desc : ''}</li>`;
        }).join('');
        return `<div style="margin-bottom:14px;">
          <div style="background:#1B2A4A;color:white;font-size:10px;font-weight:700;text-transform:uppercase;padding:5px 12px;border-radius:4px 4px 0 0;">${key}</div>
          <ul style="list-style:none;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 4px 4px;padding:0;margin:0;">${bullets}</ul>
        </div>`;
      }).join('');

    const materialsRowsHtml = validMaterials.map((m, i) => {
      const price = (m.unit_price || 0) > 0 ? m.unit_price : (m.material_allowance || 0);
      const total = price * (m.quantity || 1);
      return `<tr style="background:${i % 2 === 0 ? 'white' : '#f8f9fa'};">
        <td style="padding:6px 10px;border-bottom:1px solid #eee;">${m.material}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #eee;color:#666;font-size:10px;">${m.description || ''}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #eee;text-align:center;">${m.quantity || 1}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #eee;text-align:right;font-weight:600;">${price > 0 ? formatCurrency(total) : '—'}</td>
      </tr>`;
    }).join('');

    const subtotal = quote.subtotal || 0;
    const taxAmount = quote.tax_amount || 0;
    const total = quote.total || 0;
    const taxRate = quote.tax_rate || 13;
    const monthly = total * 0.0233;

    const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png';
    const hdLogoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/1ee799ab9_image.png';

    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<title>Quote ${quote.quote_number}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #1a1a1a; padding: 36px 44px; background: white; margin: 0; }
  li { padding: 6px 12px 6px 20px; border-bottom: 1px solid #f0f0f0; font-size: 11px; line-height: 1.4; }
</style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #F26522;padding-bottom:14px;margin-bottom:18px;">
    <div style="display:flex;align-items:center;gap:16px;">
      <img src="${logoUrl}" alt="TriCoast" style="height:60px;width:auto;"/>
      <img src="${hdLogoUrl}" alt="Home Depot" style="height:48px;object-fit:contain;"/>
    </div>
    <div style="text-align:right;">
      <div style="font-size:16px;font-weight:800;color:#1B2A4A;">QUOTATION</div>
      <div style="font-size:12px;color:#666;">${quote.quote_number || ''}</div>
      <div style="font-size:11px;color:#888;">${quoteDate}</div>
    </div>
  </div>

  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:18px;">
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
      ${quote.sales_rep_email ? `<div style="font-size:11px;color:#555;">${quote.sales_rep_email}</div>` : ''}
      ${quote.sales_rep_phone ? `<div style="font-size:11px;color:#555;">${quote.sales_rep_phone}</div>` : ''}
      ${quote.store_name ? `<div style="font-size:11px;color:#555;">Store: ${quote.store_name}</div>` : ''}
    </div>
  </div>

  <div style="text-align:center;font-weight:700;font-size:13px;margin:14px 0;padding:8px 0;border-top:1px solid #d9d9d9;border-bottom:1px solid #d9d9d9;color:#1B2A4A;">
    SCOPE OF WORK – ${quote.renovation_type || ''} – ${quoteDate}
  </div>

  ${scopeGroupsHtml}

  ${validMaterials.length > 0 ? `
  <div style="font-size:12px;font-weight:700;color:#1B2A4A;margin:16px 0 8px 0;">Material Allowances</div>
  <table style="width:100%;border-collapse:collapse;">
    <thead>
      <tr>
        <th style="background:#1B2A4A;color:white;text-align:left;padding:7px 10px;font-size:10px;">Material</th>
        <th style="background:#1B2A4A;color:white;text-align:left;padding:7px 10px;font-size:10px;">Description</th>
        <th style="background:#1B2A4A;color:white;text-align:center;padding:7px 10px;font-size:10px;">Qty</th>
        <th style="background:#1B2A4A;color:white;text-align:right;padding:7px 10px;font-size:10px;">Total</th>
      </tr>
    </thead>
    <tbody>${materialsRowsHtml}</tbody>
  </table>` : ''}

  <div style="max-width:300px;margin-left:auto;margin-top:16px;">
    <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #f0f0f0;font-size:11px;"><span>Subtotal</span><span style="font-weight:600;">${formatCurrency(subtotal)}</span></div>
    <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #f0f0f0;font-size:11px;"><span>HST (${taxRate}%)</span><span style="font-weight:600;">${formatCurrency(taxAmount)}</span></div>
    <div style="background:#F26522;color:white;padding:10px 14px;border-radius:6px;margin-top:8px;display:flex;justify-content:space-between;font-size:14px;font-weight:800;">
      <span>TOTAL</span><span>${formatCurrency(total)}</span>
    </div>
  </div>

  ${monthly > 0 ? `<div style="margin-top:12px;padding:10px 14px;background:#f0f7ff;border:1px solid #b3d4f5;border-radius:6px;font-size:11px;color:#1B2A4A;">💳 Home Depot Project Loan: <strong>$${monthly.toFixed(2)}/month for 60 months at 8.99% APR</strong></div>` : ''}

  ${quote.notes ? `<div style="border:1px solid #e5c84a;background:#fffdf0;border-radius:6px;padding:12px 14px;margin-top:14px;font-size:11px;"><strong>Notes:</strong><p style="margin-top:4px;white-space:pre-wrap;">${quote.notes}</p></div>` : ''}

  <div style="margin-top:32px;padding-top:12px;border-top:1px solid #e5e7eb;text-align:center;font-size:10px;color:#999;">Prices valid for 30 days • Home Services</div>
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

    const formData = new FormData();
    formData.append('file', new Blob([pdfBuffer], { type: 'application/pdf' }), `quote-${quote.quote_number || quote_id}.pdf`);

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