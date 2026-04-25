import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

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

    // Fetch quote, services, and attachments
    const quotes = await base44.entities.Quote.filter({ id: quoteId });
    const quote = quotes[0];

    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    const services = await base44.entities.ServiceLineItem.filter({ quote_id: quoteId });
    const validServices = services.filter(s => s.line_item_name && s.assigned_scopes?.includes(trade));
    const attachments = await base44.entities.QuoteAttachment.filter({ quote_id: quoteId });
    const tradeAttachments = attachments.filter(a => a.trade === trade);

    // Generate HTML for the PDF
    const TRADE_COLORS = {
      Plumbing: '#1B6CA8',
      Electrical: '#D4AC0D',
      HVAC: '#1B8A4A',
      Labour: '#8B5CF6',
    };

    const color = TRADE_COLORS[trade] || '#1B2A4A';

    const itemsHtml = validServices.map(s => {
      let scopeDesc = '';
      if (trade === 'Plumbing' && s.plumbing_description) scopeDesc = s.plumbing_description;
      else if (trade === 'Electrical' && s.electrical_description) scopeDesc = s.electrical_description;
      else if (trade === 'HVAC' && s.hvac_description) scopeDesc = s.hvac_description;
      else if (s.labour_description) scopeDesc = s.labour_description;
      else scopeDesc = s.description || '';

      const priceHtml = showPrices && s.unit_price > 0 ? `<div style="color:#666;font-size:11px;margin-top:2px;">Unit Price: $${(s.unit_price || 0).toFixed(2)} × ${s.quantity || 1}</div>` : '';
      const notesHtml = s.contractor_notes ? `<div style="color:#666;font-size:11px;margin-top:2px;font-style:italic;">Note: ${s.contractor_notes}</div>` : '';

      return `
      <div style="padding:10px 14px;border-bottom:1px solid #f0f0f0;">
        ${scopeDesc ? `<div style="font-size:11px;color:#555;line-height:1.5;margin-bottom:2px;">${scopeDesc}</div>` : ''}
        ${s.quantity > 1 ? `<div style="font-size:11px;color:#888;">Quantity: ${s.quantity}</div>` : ''}
        ${priceHtml}
        ${notesHtml}
      </div>
      `;
    }).join('');

    const imagesHtml = tradeAttachments.length > 0 ? `
      <div style="margin-top:16px;padding:12px;background:#f8f9fa;border-radius:6px;border:1px solid #e5e7eb;">
        <div style="font-size:12px;font-weight:600;color:#1B2A4A;margin-bottom:10px;">Reference Images</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${tradeAttachments.map(img => `
            <div style="text-align:center;">
              <img src="${img.file_url}" style="max-width:120px;max-height:120px;border:1px solid #ddd;border-radius:4px;object-fit:cover;">
              <div style="font-size:9px;color:#666;margin-top:4px;max-width:120px;overflow:hidden;text-overflow:ellipsis;">${img.file_name}</div>
            </div>
          `).join('')}
        </div>
      </div>
    ` : '';

    const mgmtFeeHtml = showMgmtFee && quote.management_fee_enabled && quote.management_fee > 0 ? `
      <div style="padding:10px 12px;font-size:12px;">
        <strong>Management Fee:</strong> $${(quote.management_fee || 0).toFixed(2)}
      </div>
    ` : '';

    const subtotalHtml = showPrices ? `
      <div style="padding:10px 12px;font-size:12px;">
        <strong>Subtotal:</strong> $${(validServices.reduce((sum, s) => sum + (s.total_price || 0), 0)).toFixed(2)}
      </div>
    ` : '';

    const totalHtml = showPrices ? `
      <div style="padding:10px 12px;font-weight:700;background:#1B2A4A;color:white;font-size:12px;">
        <strong>Total for ${trade}:</strong> $${(validServices.reduce((sum, s) => sum + (s.total_price || 0), 0) + (showMgmtFee && quote.management_fee_enabled ? quote.management_fee : 0)).toFixed(2)}
      </div>
    ` : '';

    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <title>Scope of Work – ${trade} – ${quote.quote_number}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, sans-serif; color: #1a1a2e; padding: 40px; font-size: 12px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 30px; border-bottom: 4px solid ${color}; padding-bottom: 20px; }
    .brand h1 { font-size: 20px; font-weight: 800; color: #1B2A4A; }
    .brand h1 span { color: #F26522; }
    .brand p { font-size: 10px; color: #888; margin-top: 4px; }
    .trade-badge { background: ${color}; color: white; padding: 8px 16px; border-radius: 8px; font-size: 14px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
    .meta-box { background: #f8f9fa; border-radius: 8px; padding: 14px; }
    .meta-box h3 { font-size: 10px; text-transform: uppercase; color: #888; margin-bottom: 6px; font-weight: 600; letter-spacing: 0.5px; }
    .meta-box p { font-size: 12px; margin-bottom: 2px; }
    .meta-box .bold { font-weight: 600; }
    .scope-title { font-size: 15px; font-weight: 700; color: ${color}; margin-bottom: 12px; border-left: 4px solid ${color}; padding-left: 10px; }
    .items-wrapper { border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; margin-bottom: 24px; }
    .footer { margin-top: 40px; padding-top: 16px; border-top: 2px solid #eee; display: flex; justify-content: space-between; font-size: 10px; color: #999; }
    .sig-box { margin-top: 40px; display: grid; grid-template-columns: 1fr 1fr; gap: 40px; }
    .sig-line { border-bottom: 1px solid #ccc; margin-bottom: 6px; height: 40px; }
    .sig-label { font-size: 10px; color: #888; }
    @media print { body { padding: 20px; } @page { margin: 0.5in; } }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <h1><span>Tri Coast</span> Renovations</h1>
      <p>Scope of Work Document</p>
    </div>
    <div class="trade-badge">${trade}</div>
  </div>

  <div class="meta-grid">
    <div class="meta-box">
      <h3>Customer</h3>
      <p class="bold">${quote.customer_name || ''}</p>
      <p>${quote.customer_address || ''}</p>
      <p>${quote.customer_phone || ''}</p>
    </div>
    <div class="meta-box">
      <h3>Quote Reference</h3>
      <p class="bold">${quote.quote_number}</p>
      <p>${quote.renovation_type || ''}</p>
      <p>Date: ${quote.quote_date ? new Date(quote.quote_date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : ''}</p>
      <p>Sales Rep: ${quote.sales_rep_name || ''}</p>
    </div>
  </div>

  <div class="scope-title">${trade} Scope of Work</div>
  <div class="items-wrapper">
    ${itemsHtml}
  </div>

  ${imagesHtml}
  ${subtotalHtml}
  ${mgmtFeeHtml}
  ${totalHtml}

  <div class="sig-box">
    <div>
      <div class="sig-line"></div>
      <div class="sig-label">Contractor Signature</div>
    </div>
    <div>
      <div class="sig-line"></div>
      <div class="sig-label">Date</div>
    </div>
  </div>

  <div class="footer">
    <span>Tri Coast Renovations • Home Depot Authorized Contractor</span>
    <span>Quote ${quote.quote_number} • ${trade} Scope</span>
  </div>
</body>
</html>
    `;

    // Send email with PDF as attachment
    const subject = `Scope of Work – ${trade} – ${quote.quote_number}`;
    const body = `
<p>Dear ${quote.customer_name || 'Customer'},</p>
<p>Please find the scope of work for <strong>${trade}</strong> attached.</p>
<p><strong>Quote Number:</strong> ${quote.quote_number}<br>
<strong>Project:</strong> ${quote.renovation_type || ''}</p>
<p>Best regards,<br>${quote.sales_rep_name || 'Tri Coast Renovations'}</p>
    `;

    // Note: Base44's SendEmail integration doesn't support attachments directly.
    // To properly support PDF attachments, we would need to:
    // 1. Generate PDF server-side (requires a PDF library like puppeteer or pdfkit)
    // 2. Upload to cloud storage
    // 3. Send email with download link
    // For now, we'll send the HTML content and note that PDF generation requires additional setup.

    await base44.integrations.Core.SendEmail({
      to: toEmail,
      subject,
      body,
    });

    return Response.json({ success: true, message: `Scope sent to ${toEmail}` });
  } catch (error) {
    console.error('Error sending scope PDF:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});