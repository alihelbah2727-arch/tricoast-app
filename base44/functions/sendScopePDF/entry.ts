import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const LOGO_URL = 'https://tricoastrenovations.com/wp-content/uploads/2023/01/Tri-Coast-Renovations-Logo.png';

function fmt(val) {
  return '$' + Number(val || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function escapeHtml(str) {
  return (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function lineBreaks(str) {
  return escapeHtml(str || '').replace(/\r\n/g, '<br>').replace(/\n/g, '<br>');
}

function getScopeDesc(s, trade) {
  if (s.scope_description) {
    try {
      const parsed = typeof s.scope_description === 'string' ? JSON.parse(s.scope_description) : s.scope_description;
      if (parsed[trade]) return parsed[trade];
    } catch {}
  }
  if (trade === 'Plumbing' && s.plumbing_description) return s.plumbing_description;
  if (trade === 'Electrical' && s.electrical_description) return s.electrical_description;
  if (trade === 'HVAC' && s.hvac_description) return s.hvac_description;
  if (trade === 'Labour' && s.labour_description) return s.labour_description;
  return s.description || s.line_item_name || '';
}

function getTradePrice(s, trade) {
  return Number(s.scope_labour_prices?.[trade] || 0);
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { quoteId, trade, toEmail, showPrices, showMgmtFee, attachQuotePdf = false, photoAttachments = [] } = await req.json();

    if (!quoteId || !trade || !toEmail) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const quotes = await base44.entities.Quote.filter({ id: quoteId });
    const quote = quotes[0];
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    const allServices = await base44.entities.ServiceLineItem.filter({ quote_id: quoteId });

    const tradeServices = allServices.filter(s => {
      if (!s.line_item_name) return false;
      if (s.assigned_scopes?.length > 0) return s.assigned_scopes.includes(trade);
      if (s.scope_labour_prices?.[trade] > 0) return true;
      if (trade === 'Labour') return !['Plumbing', 'Electrical', 'HVAC'].includes(s.service_type || s.category);
      return (s.service_type || s.category) === trade;
    });

    const tradeTitle = trade === 'Plumbing' ? 'Plumbing Scope'
      : trade === 'Electrical' ? 'Electrical Scope'
      : trade === 'HVAC' ? 'HVAC Scope'
      : 'Scope of Work';

    const mgmtApplies = showMgmtFee && quote.management_fee_enabled;

    const itemRows = tradeServices.map(s => {
      const desc = getScopeDesc(s, trade);
      const qty = s.quantity || 1;
      const basePrice = getTradePrice(s, trade) * qty;
      const itemMgmt = mgmtApplies && s.include_management_fee ? basePrice * 0.25 : 0;
      const lineTotal = basePrice + itemMgmt;

      return `
        <tr>
          <td style='border:1px solid #000; padding:8px;'>
            ${lineBreaks(desc) || escapeHtml(s.line_item_name)}
            ${qty > 1 ? `<div style='font-size:11px; color:#666; margin-top:2px;'>Qty: ${qty}</div>` : ''}
            ${itemMgmt > 0 ? `<div style='font-size:11px; color:#666; margin-top:2px;'>MGMT Fee (25%): ${fmt(itemMgmt)}</div>` : ''}
          </td>
          ${showPrices ? `<td style='border:1px solid #000; padding:8px; text-align:right; vertical-align:top;'>
            ${fmt(lineTotal)}
            ${itemMgmt > 0 ? `<div style='font-size:11px; color:#888;'>Base: ${fmt(basePrice)}</div>` : ''}
          </td>` : ''}
        </tr>`;
    }).join('');

    const baseTotal = tradeServices.reduce((sum, s) => sum + getTradePrice(s, trade) * (s.quantity || 1), 0);
    const mgmtFeeTotal = mgmtApplies
      ? tradeServices.reduce((sum, s) => sum + getTradePrice(s, trade) * (s.quantity || 1) * 0.25, 0)
      : 0;
    const grandTotal = baseTotal + mgmtFeeTotal;

    const totalsHtml = showPrices ? `
      <div style='text-align:right; margin-top:20px;'>
        <table style='width:30%; margin-left:auto; border-collapse:collapse;'>
          <tr>
            <td style='padding:6px 10px; font-weight:bold;'>Subtotal:</td>
            <td style='padding:6px 10px; text-align:right;'>${fmt(baseTotal)}</td>
          </tr>
          ${mgmtFeeTotal > 0 ? `
          <tr>
            <td style='padding:6px 10px; font-weight:bold;'>MGMT Fee (25%):</td>
            <td style='padding:6px 10px; text-align:right;'>${fmt(mgmtFeeTotal)}</td>
          </tr>` : ''}
          <tr>
            <td style='padding:6px 10px; font-weight:bold; border-top:1px solid #000;'>Total:</td>
            <td style='padding:6px 10px; text-align:right; font-weight:bold; border-top:1px solid #000;'>${fmt(grandTotal)}</td>
          </tr>
        </table>
      </div>` : '';

    const notesHtml = quote.notes
      ? `<div style='margin-bottom:15px;'><strong>Notes:</strong><br>${lineBreaks(quote.notes)}</div>`
      : '';

    const htmlContent = `<!DOCTYPE html>
<html lang='en'>
<head>
  <meta charset='UTF-8'>
  <title>${escapeHtml(tradeTitle)} – ${escapeHtml(quote.quote_number || '')}</title>
</head>
<body style='font-family: Arial, sans-serif; margin: 40px;'>
  <div style='text-align:center; margin-bottom:20px;'>
    <h2 style='margin:0;'>The Home Depot's<br>Trusted National Renovator</h2>
    <p>+1 (888) 510-RENO (7366)</p>
    <img src='${LOGO_URL}' style='height:50px; margin:8px 0;' onerror="this.style.display='none'" />
    <h3 style='margin:8px 0 0;'>${escapeHtml(tradeTitle)}</h3>
  </div>
  ${notesHtml}
  <br>
  <table style='width:50%; border-collapse:collapse;'>
    <tr><td style='font-weight:bold; padding:4px 10px 4px 0;'>Customer:</td><td>${escapeHtml(quote.customer_name || '')}</td></tr>
    <tr><td style='font-weight:bold; padding:4px 10px 4px 0;'>Area:</td><td>${escapeHtml(quote.renovation_type || '')}</td></tr>
    <tr><td style='font-weight:bold; padding:4px 10px 4px 0;'>Address:</td><td>${escapeHtml(quote.customer_address || '')}</td></tr>
    <tr><td style='font-weight:bold; padding:4px 10px 4px 0;'>Sales Rep:</td><td>${escapeHtml(quote.sales_rep_name || '')}</td></tr>
  </table>
  <br>
  <table style='width:100%; border-collapse:collapse; border:1px solid #000;'>
    <tr>
      <td style='background:#ddd; border:1px solid #000; padding:8px; font-weight:bold;'>Quote</td>
      ${showPrices ? "<td style='background:#ddd; border:1px solid #000; padding:8px; text-align:right; font-weight:bold; width:130px;'>Amount</td>" : ''}
    </tr>
    ${itemRows}
  </table>
  ${totalsHtml}
  <div style='margin-top:60px; display:table; width:100%;'>
    <div style='display:table-cell; width:50%; padding-right:40px;'>
      <div style='border-bottom:1px solid #000; height:40px;'></div>
      <div style='font-size:10px; color:#888; margin-top:4px;'>Contractor Signature</div>
    </div>
    <div style='display:table-cell; width:50%;'>
      <div style='border-bottom:1px solid #000; height:40px;'></div>
      <div style='font-size:10px; color:#888; margin-top:4px;'>Date</div>
    </div>
  </div>
  <div style='margin-top:40px; padding-top:16px; border-top:2px solid #eee; font-size:10px; color:#999; display:table; width:100%;'>
    <span style='display:table-cell;'>Tri Coast Renovations • Home Depot Authorized Contractor</span>
    <span style='display:table-cell; text-align:right;'>Quote ${escapeHtml(quote.quote_number || '')} • ${escapeHtml(trade)} Scope</span>
  </div>
</body>
</html>`;

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('outlook');

    const encoder = new TextEncoder();
    const htmlBytes = encoder.encode(htmlContent);
    const base64Html = btoa(String.fromCharCode(...htmlBytes));

    // Fetch and encode any selected photo/drawing attachments
    const photoEmailAttachments = [];
    for (const photo of photoAttachments) {
      try {
        const res = await fetch(photo.url);
        if (res.ok) {
          const buffer = await res.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          const base64 = btoa(String.fromCharCode(...bytes));
          photoEmailAttachments.push({
            '@odata.type': '#microsoft.graph.fileAttachment',
            name: photo.name,
            contentType: photo.type || 'image/jpeg',
            contentBytes: base64,
          });
        }
      } catch {}
    }

    // Optionally generate Quote PDF without totals
    let quotePdfAttachment = null;
    if (attachQuotePdf) {
      const allMaterials = await base44.entities.MaterialLineItem.filter({ quote_id: quoteId });
      const validServices = allServices.filter(s => s.service_type && s.line_item_name && !s.is_optional);
      const formattedDate = quote.quote_date
        ? new Date(quote.quote_date).toLocaleDateString('en-CA', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()
        : '';

      // Group services by type
      const groupedServices = {};
      validServices.forEach(s => {
        const key = s.service_type || s.category;
        if (!groupedServices[key]) groupedServices[key] = [];
        groupedServices[key].push(s);
      });

      const CONSTRUCTION_ORDER = ['Labour', 'Plumbing', 'Electrical', 'HVAC', 'Custom'];
      const scopeGroupsHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(groupedServices)])]
        .filter(key => groupedServices[key])
        .map(key => {
          const items = groupedServices[key];
          const bullets = items.map(s => {
            const d = s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || '';
            const desc = d ? ` – <span style="color:#555;font-weight:400">${escapeHtml(d)}</span>` : '';
            const qty = s.quantity > 1 ? ` (×${s.quantity})` : '';
            return `<li><strong>${escapeHtml(s.line_item_name)}${qty}</strong>${desc}</li>`;
          }).join('');
          return `<div class="scope-group"><div class="scope-heading">${escapeHtml(key)}</div><ul class="scope-list">${bullets}</ul></div>`;
        }).join('');

      const validMaterials = allMaterials.filter(m => m.material && (m.unit_price > 0 || m.material_allowance > 0));
      const materialsHtml = validMaterials.length > 0 ? `
        <div class="section-title">Material Allowances</div>
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
          <thead><tr>
            <th style="background:#1B2A4A;color:white;text-align:left;padding:7px 10px;font-size:10px;">Material</th>
            <th style="background:#1B2A4A;color:white;text-align:left;padding:7px 10px;font-size:10px;">Description</th>
            <th style="background:#1B2A4A;color:white;text-align:right;padding:7px 10px;font-size:10px;">Price / Allowance</th>
          </tr></thead>
          <tbody>${validMaterials.map((m, i) => `
            <tr style="background:${i % 2 === 0 ? 'white' : '#f8f9fa'}">
              <td style="padding:7px 10px;border-bottom:1px solid #eee;">${escapeHtml(m.material)}</td>
              <td style="padding:7px 10px;border-bottom:1px solid #eee;color:#666;font-size:11px;">${escapeHtml(m.description || '')}</td>
              <td style="padding:7px 10px;border-bottom:1px solid #eee;text-align:right;">${m.unit_price > 0 ? `$${Number(m.unit_price).toFixed(2)}` : `$${Number(m.material_allowance).toFixed(2)}`}</td>
            </tr>`).join('')}</tbody>
        </table>` : '';

      const quotePdfHtml = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>Quote – ${escapeHtml(quote.quote_number || '')}</title>
<style>
  * { margin:0;padding:0;box-sizing:border-box; }
  body { font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#1a1a1a;padding:36px 44px;background:white; }
  .logo-section { text-align:center;margin-bottom:18px; }
  .logo-img { max-width:280px;height:auto;display:inline-block; }
  .header { display:flex;align-items:flex-start;justify-content:space-between;border-bottom:3px solid #F47920;padding-bottom:14px;margin-bottom:18px; }
  .brand { font-size:20px;font-weight:900;color:#1B2A4A; }
  .brand span { color:#F47920; }
  .tagline { font-size:10px;color:#555;margin-top:4px; }
  .hd-badge { background:#F47920;color:white;font-weight:900;font-size:18px;padding:6px 10px;border-radius:4px; }
  .meta-grid { display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px; }
  .meta-box { background:#f6f7f8;border:1px solid #e5e7eb;border-radius:6px;padding:12px 14px; }
  .meta-box h4 { font-size:9px;text-transform:uppercase;letter-spacing:0.6px;color:#999;font-weight:700;margin-bottom:6px; }
  .meta-box p { font-size:11px;margin-bottom:2px;color:#333; }
  .meta-box .name { font-weight:700;font-size:12px;color:#1B2A4A; }
  .scope-title { font-size:13px;font-weight:800;color:#1B2A4A;text-transform:uppercase;margin-bottom:14px;padding-bottom:6px;border-bottom:1px solid #e5e7eb; }
  .scope-group { margin-bottom:16px; }
  .scope-heading { display:inline-block;background:#1B2A4A;color:white;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:3px 10px;border-radius:20px;margin-bottom:8px; }
  .scope-list { list-style:none;padding:0;display:flex;flex-direction:column;gap:5px; }
  .scope-list li { padding:8px 12px 8px 14px;font-size:11px;line-height:1.5;position:relative;background:#fff;border-radius:6px;border:1px solid #eef0f3; }
  .scope-list li::before { content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:#F47920;border-radius:6px 0 0 6px; }
  .section-title { font-size:12px;font-weight:700;color:#1B2A4A;margin-bottom:8px;margin-top:16px; }
  .footer { margin-top:32px;padding-top:12px;border-top:1px solid #e5e7eb;text-align:center;font-size:10px;color:#999; }
</style>
</head><body>
  <div class="logo-section"><img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="TriCoast Renovations Logo" class="logo-img"/></div>
  <div class="header">
    <div><div class="brand"><span>TriCoast</span> Renovations</div><div class="tagline">The Home Depot's Trusted National Renovator</div><div class="tagline">1-888-510-RENO (7366)</div></div>
    <div class="hd-badge">HD</div>
  </div>
  <div class="meta-grid">
    <div class="meta-box"><h4>Customer</h4><p class="name">${escapeHtml(quote.customer_name || '')}</p>${quote.customer_address ? `<p>${escapeHtml(quote.customer_address)}</p>` : ''}${quote.customer_email ? `<p>${escapeHtml(quote.customer_email)}</p>` : ''}</div>
    <div class="meta-box"><h4>Consultant</h4><p class="name">${escapeHtml(quote.sales_rep_name || '')}</p>${quote.sales_rep_email ? `<p>${escapeHtml(quote.sales_rep_email)}</p>` : ''}${quote.sales_rep_phone ? `<p>${escapeHtml(quote.sales_rep_phone)}</p>` : ''}</div>
  </div>
  <div class="scope-title">SCOPE OF WORK – ${escapeHtml(quote.renovation_type || '')} – ${escapeHtml(formattedDate)}</div>
  ${scopeGroupsHtml}
  ${materialsHtml}
  <div class="footer">Prices valid for 30 days • Home Services</div>
</body></html>`;

      const quotePdfBytes = encoder.encode(quotePdfHtml);
      const quotePdfBase64 = btoa(String.fromCharCode(...quotePdfBytes));
      quotePdfAttachment = {
        '@odata.type': '#microsoft.graph.fileAttachment',
        name: `quote-${quote.quote_number}.html`,
        contentType: 'text/html',
        contentBytes: quotePdfBase64,
      };
    }

    const message = {
      subject: `${tradeTitle} – ${quote.quote_number}`,
      body: { contentType: 'HTML', content: `Please find the ${tradeTitle} for quote ${quote.quote_number} attached.` },
      toRecipients: [{ emailAddress: { address: toEmail } }],
      attachments: [
        {
          '@odata.type': '#microsoft.graph.fileAttachment',
          name: `scope-${trade}-${quote.quote_number}.html`,
          contentType: 'text/html',
          contentBytes: base64Html,
        },
        ...(quotePdfAttachment ? [quotePdfAttachment] : []),
        ...photoEmailAttachments,
      ],
    };

    const sendRes = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    });

    if (!sendRes.ok) {
      const error = await sendRes.text();
      return Response.json({ error: 'Failed to send email', details: error }, { status: 500 });
    }

    return Response.json({ success: true, message: `Scope sent to ${toEmail}` });
  } catch (error) {
    console.error('Error sending scope PDF:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});