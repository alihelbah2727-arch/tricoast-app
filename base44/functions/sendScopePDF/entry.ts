import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const LOGO_URL = 'https://tricoastrenovations.com/wp-content/uploads/2023/01/Tri-Coast-Renovations-Logo.png';

function fmt(val) {
  return Number(val || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function escapeHtml(str) {
  return (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function lineBreaks(str) {
  return escapeHtml(str || '').replace(/\r\n/g, '<br>').replace(/\n/g, '<br>');
}

function getScopeDesc(s, trade) {
  // Check scope_description JSON first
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

    const { quoteId, trade, toEmail, showPrices, showMgmtFee } = await req.json();

    if (!quoteId || !trade || !toEmail) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Fetch data
    const quotes = await base44.entities.Quote.filter({ id: quoteId });
    const quote = quotes[0];
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    const allServices = await base44.entities.ServiceLineItem.filter({ quote_id: quoteId });

    // Standard services for this trade (not custom, or custom assigned to this trade)
    const tradeServices = allServices.filter(s => {
      if (!s.line_item_name) return false;
      if (s.is_custom) return s.assigned_scopes?.includes(trade);
      if (trade === 'Labour') return !['Plumbing', 'Electrical', 'HVAC'].includes(s.service_type || s.category);
      return (s.service_type || s.category) === trade;
    });

    // Title
    const tradeTitle = trade === 'Plumbing' ? 'Plumbing Scope'
      : trade === 'Electrical' ? 'Electrical Scope'
      : trade === 'HVAC' ? 'HVAC Scope'
      : 'Scope of Work';

    // Build standard rows
    const standardRows = tradeServices.filter(s => !s.is_custom).map(s => {
      const desc = getScopeDesc(s, trade);
      const price = getTradePrice(s, trade) * (s.quantity || 1);
      return `
        <tr>
          <td style='border:1px solid #000; padding:8px;'>${lineBreaks(desc) || escapeHtml(s.line_item_name)}</td>
          ${showPrices ? `<td style='border:1px solid #000; padding:8px; text-align:right;'>${fmt(price)}</td>` : ''}
        </tr>`;
    }).join('');

    // Build custom rows
    const customRows = tradeServices.filter(s => s.is_custom).map(s => {
      const desc = getScopeDesc(s, trade);
      const price = getTradePrice(s, trade);
      const noMgmt = !s.include_management_fee;
      return `
        <tr>
          <td style='border:1px solid #000; padding:8px;'>
            ${lineBreaks(desc) || escapeHtml(s.line_item_name)}
            ${noMgmt ? " <span style='font-style:italic; color:#666;'>(No MGMT)</span>" : ''}
          </td>
          ${showPrices ? `<td style='border:1px solid #000; padding:8px; text-align:right;'>${fmt(price)}</td>` : ''}
        </tr>`;
    }).join('');

    // Financial totals
    const standardSubtotal = tradeServices.filter(s => !s.is_custom)
      .reduce((sum, s) => sum + getTradePrice(s, trade) * (s.quantity || 1), 0);

    const customWithMgmt = tradeServices.filter(s => s.is_custom && s.include_management_fee)
      .reduce((sum, s) => sum + getTradePrice(s, trade), 0);

    const customNoMgmt = tradeServices.filter(s => s.is_custom && !s.include_management_fee)
      .reduce((sum, s) => sum + getTradePrice(s, trade), 0);

    const subtotal = standardSubtotal + customWithMgmt + customNoMgmt;
    const mgmtFee = showMgmtFee && quote.management_fee_enabled
      ? (standardSubtotal + customWithMgmt) * 0.25
      : 0;
    const total = subtotal + mgmtFee;

    const totalsHtml = showPrices ? `
      <div style='text-align:right; margin-top:20px;'>
        <table style='width:30%; margin-left:auto; border-collapse:collapse;'>
          <tr>
            <td style='padding:6px 10px; font-weight:bold;'>Subtotal:</td>
            <td style='padding:6px 10px; text-align:right;'>${fmt(subtotal)}</td>
          </tr>
          ${mgmtFee > 0 ? `
          <tr>
            <td style='padding:6px 10px; font-weight:bold;'>MGMT Fee:</td>
            <td style='padding:6px 10px; text-align:right;'>${fmt(mgmtFee)}</td>
          </tr>` : ''}
          <tr>
            <td style='padding:6px 10px; font-weight:bold; border-top:1px solid #000;'>Total:</td>
            <td style='padding:6px 10px; text-align:right; border-top:1px solid #000;'>${fmt(total)}</td>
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
    <tr>
      <td style='font-weight:bold; padding:4px 10px 4px 0;'>Customer:</td>
      <td>${escapeHtml(quote.customer_name || '')}</td>
    </tr>
    <tr>
      <td style='font-weight:bold; padding:4px 10px 4px 0;'>Area:</td>
      <td>${escapeHtml(quote.renovation_type || '')}</td>
    </tr>
    <tr>
      <td style='font-weight:bold; padding:4px 10px 4px 0;'>Address:</td>
      <td>${escapeHtml(quote.customer_address || '')}</td>
    </tr>
    <tr>
      <td style='font-weight:bold; padding:4px 10px 4px 0;'>Sales Rep:</td>
      <td>${escapeHtml(quote.sales_rep_name || '')}</td>
    </tr>
  </table>

  <br>

  <table style='width:100%; border-collapse:collapse; border:1px solid #000;'>
    <tr>
      <td style='background:#ddd; border:1px solid #000; padding:8px; font-weight:bold;'>Quote</td>
      ${showPrices ? "<td style='background:#ddd; border:1px solid #000; padding:8px; text-align:right; font-weight:bold;'>Amount</td>" : ''}
    </tr>
    ${standardRows}
    ${customRows}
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

    // Generate PDF via DocRaptor
    const docraptorKey = Deno.env.get('DOCRAPTOR_API_KEY');
    const pdfRes = await fetch('https://docraptor.com/docs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_credentials: docraptorKey,
        doc: {
          document_content: htmlContent,
          type: 'pdf',
          test: false,
          prince_options: { media: 'print' },
        },
      }),
    });

    if (!pdfRes.ok) {
      const err = await pdfRes.text();
      throw new Error(`DocRaptor error: ${err}`);
    }

    const pdfBuffer = await pdfRes.arrayBuffer();
    const pdfBase64 = btoa(String.fromCharCode(...new Uint8Array(pdfBuffer)));

    // Send email with PDF attachment via Resend
    const resendKey = Deno.env.get('RESEND_API_KEY');
    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${resendKey}`,
      },
      body: JSON.stringify({
        from: 'Tri Coast Renovations <noreply@tricoastrenovations.com>',
        to: [toEmail],
        subject: `${tradeTitle} – ${quote.quote_number}`,
        html: `<p>Please find the <strong>${tradeTitle}</strong> attached for quote <strong>${quote.quote_number}</strong>.</p><p>Customer: ${quote.customer_name || ''}<br>Project: ${quote.renovation_type || ''}</p><p>Best regards,<br>${quote.sales_rep_name || 'Tri Coast Renovations'}</p>`,
        attachments: [
          {
            filename: `${quote.quote_number}-${trade}-scope.pdf`,
            content: pdfBase64,
          },
        ],
      }),
    });

    if (!emailRes.ok) {
      const err = await emailRes.text();
      throw new Error(`Resend error: ${err}`);
    }

    return Response.json({ success: true, message: `Scope sent to ${toEmail}` });
  } catch (error) {
    console.error('Error sending scope PDF:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});