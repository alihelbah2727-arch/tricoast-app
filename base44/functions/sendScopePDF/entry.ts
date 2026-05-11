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

    const { quoteId, trade, toEmail, showPrices, showMgmtFee, photoAttachments = [] } = await req.json();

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