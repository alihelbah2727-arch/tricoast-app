import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { escapeHtml, toBase64, htmlToPdfBase64 } from '../../shared/pdfEmail.ts';
import { buildSenderCc } from '../../shared/ccHelpers.ts';
import { getUserSignatureHtml } from '../../shared/userSignature.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { quoteId, trade, toEmail, toEmails, attachQuotePdf = false, photoAttachments = [], htmlContent, versionLabel, message = '', ccEmails = '' } = await req.json();

    // Build the recipient list. `toEmails` (array) takes precedence and lets a
    // single call fan out to every contact on a subcontractor's profile (used by
    // the scheduling auto-send-on-assign flow). The single `toEmail` string is
    // kept for backward compatibility with the existing SendScopeDialog flow.
    const recipients = Array.isArray(toEmails) && toEmails.length > 0
      ? [...new Set(toEmails.map(e => String(e || '').trim()).filter(e => e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)))]
      : [String(toEmail || '').trim()].filter(e => e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));

    if (!quoteId || !trade || recipients.length === 0 || !htmlContent) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Parse optional user-supplied CC list (comma- or semicolon-separated),
    // trimmed and filtered for valid addresses. Merged with the sender CC by
    // buildSenderCc below, de-duped against the "to" recipient.
    const ccList = String(ccEmails || '')
      .split(/[,;]/)
      .map(e => e.trim())
      .filter(e => e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));

    // Stamp the actual send date on the scope document (relabels "Issued:" → "Sent:")
    const sentDateStr = new Date().toLocaleDateString('en-CA', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
    const sentHtmlContent = htmlContent.replace(/<div class="meta-value">Issued:\s*[^<]*<\/div>/,
      `<div class="meta-value">Sent: ${sentDateStr}</div>`);

    const quotes = await base44.entities.Quote.filter({ id: quoteId });
    const quote = quotes[0];
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    const signatureHtml = await getUserSignatureHtml(base44, user.email, message);
    const tradeTitle = trade === 'Plumbing' ? 'Plumbing Scope'
      : trade === 'Electrical' ? 'Electrical Scope'
      : trade === 'HVAC' ? 'HVAC Scope'
      : trade === 'Hidden Items' ? 'Hidden Line Items Scope'
      : 'Labour Scope of Work';

    // Build attachments list for Resend (generated once, reused per recipient)
    const attachments = [];

    // Main scope PDF attachment via DocRaptor
    const scopePdfBase64 = await htmlToPdfBase64(sentHtmlContent);
    attachments.push({
      filename: `scope-${trade}-${quote.quote_number || quoteId}.pdf`,
      content: scopePdfBase64,
    });

    // Optional photo/drawing attachments — use Resend's URL `path` so the file
    // is fetched directly by Resend. The previous fetch + base64 approach
    // inflated each file ~33%, pushing attachments past Resend's per-file limit
    // and causing the entire send to fail whenever any photo was selected.
    for (const photo of photoAttachments) {
      if (!photo.url) continue;
      attachments.push({
        filename: photo.name || 'attachment',
        path: photo.url,
      });
    }

    // Optional quote PDF attachment
    if (attachQuotePdf) {
      const allServices = await base44.entities.ServiceLineItem.filter({ quote_id: quoteId });
      const allMaterials = await base44.entities.MaterialLineItem.filter({ quote_id: quoteId });
      const validServices = allServices.filter(s => s.service_type && s.line_item_name && !s.is_optional && !s.is_hidden_from_subcontractor);
      const formattedDate = quote.quote_date
        ? new Date(quote.quote_date).toLocaleDateString('en-CA', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()
        : '';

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

      const quotePdfHtml = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Quote – ${escapeHtml(quote.quote_number || '')}</title>
<style>* { margin:0;padding:0;box-sizing:border-box; } body { font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#1a1a1a;padding:36px 44px; }
.header { display:flex;align-items:flex-start;justify-content:space-between;border-bottom:3px solid #F47920;padding-bottom:14px;margin-bottom:18px; }
.brand { font-size:20px;font-weight:900;color:#1B2A4A; } .brand span { color:#F47920; }
.meta-grid { display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px; }
.meta-box { background:#f6f7f8;border:1px solid #e5e7eb;border-radius:6px;padding:12px 14px; }
.scope-group { margin-bottom:16px; }
.scope-heading { display:inline-block;background:#1B2A4A;color:white;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:3px 10px;border-radius:20px;margin-bottom:8px; }
.scope-list { list-style:none;padding:0; } .scope-list li { padding:8px 12px 8px 14px;font-size:11px;line-height:1.5;border:1px solid #eef0f3;margin-bottom:4px;border-radius:6px; }
.section-title { font-size:12px;font-weight:700;color:#1B2A4A;margin-bottom:8px;margin-top:16px; }
.footer { margin-top:32px;padding-top:12px;border-top:1px solid #e5e7eb;text-align:center;font-size:10px;color:#999; }
</style></head><body>
<div class="header"><div><div class="brand"><span>TriCoast</span> Renovations</div></div></div>
<div class="meta-grid">
  <div class="meta-box"><p style="font-weight:700">${escapeHtml(quote.customer_name || '')}</p>${quote.customer_address ? `<p>${escapeHtml(quote.customer_address)}</p>` : ''}</div>
  <div class="meta-box"><p style="font-weight:700">${escapeHtml(quote.sales_rep_name || '')}</p><p>Quote: ${escapeHtml(quote.quote_number || '')}</p><p>${escapeHtml(formattedDate)}</p></div>
</div>
${scopeGroupsHtml}${materialsHtml}
<div class="footer">Prices valid for 30 days • Tri Coast Renovations</div>
</body></html>`;

      const quotePdfBase64 = await htmlToPdfBase64(quotePdfHtml);
      attachments.push({
        filename: `quote-${quote.quote_number || quoteId}.pdf`,
        content: quotePdfBase64,
      });
    }

    // Build the email body once — it is identical for every recipient.
    const emailBody = `
      <div style="font-family:Arial,sans-serif;font-size:14px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
        <div style="margin-bottom:20px;padding-bottom:16px;border-bottom:3px solid #F26522;">
          <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="Tri Coast Renovations" style="max-width:160px;height:auto;display:block;"/>
        </div>
        <p>Please find the <strong>${tradeTitle}</strong> for quote <strong>${escapeHtml(quote.quote_number || quoteId)}</strong> attached.</p>
        <p style="margin-top:12px;color:#555;">Customer: ${escapeHtml(quote.customer_name || '')}</p>
        ${quote.customer_address ? `<p style="color:#555;">Address: ${escapeHtml(quote.customer_address)}</p>` : ''}
        ${message ? `<div style="margin-top:16px;padding:12px 16px;background:#f9f9f9;border-left:3px solid #F26522;border-radius:4px;font-size:13px;color:#333;white-space:pre-wrap;">${escapeHtml(message)}</div>` : ''}
        ${signatureHtml || `<hr style="margin:24px 0;border:none;border-top:1px solid #eee;"/>
        <p style="font-size:12px;color:#999;">Tri Coast Renovations &bull; 1-888-510-RENO (7366)</p>`}
      </div>`;

    // --- Pre-fetch rough materials list (shared across all recipients) ---
    let rmEmailBody = null;
    try {
      const roughLists = await base44.asServiceRole.entities.RoughMaterialList.filter({ quote_id: quoteId });
      const roughList = roughLists[0];
      if (roughList) {
        const roughItems = await base44.asServiceRole.entities.RoughMaterialItem.filter({ list_id: roughList.id });
        const sortedItems = roughItems.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));

        if (sortedItems.length > 0) {
          const itemRows = sortedItems.map((item, i) => `
            <tr style="background:${i % 2 === 0 ? 'white' : '#f8fafc'}">
              <td style="padding:7px 10px;border-bottom:1px solid #eee;font-size:12px;">${escapeHtml(item.description || '')}</td>
              <td style="padding:7px 10px;border-bottom:1px solid #eee;font-size:12px;color:#666;">${escapeHtml(item.sku || '')}</td>
              <td style="padding:7px 10px;border-bottom:1px solid #eee;font-size:12px;text-align:center;">${item.store_qty || 0}</td>
              <td style="padding:7px 10px;border-bottom:1px solid #eee;font-size:12px;text-align:center;">${item.shop_qty || 0}</td>
              ${item.colour ? `<td style="padding:7px 10px;border-bottom:1px solid #eee;font-size:12px;">${escapeHtml(item.colour)}</td>` : '<td style="padding:7px 10px;border-bottom:1px solid #eee;"></td>'}
              ${item.notes ? `<td style="padding:7px 10px;border-bottom:1px solid #eee;font-size:12px;color:#888;">${escapeHtml(item.notes)}</td>` : '<td></td>'}
            </tr>`).join('');

          rmEmailBody = `
            <div style="font-family:Arial,sans-serif;font-size:14px;color:#333;max-width:680px;margin:0 auto;padding:24px;">
              <div style="margin-bottom:20px;padding-bottom:16px;border-bottom:3px solid #F26522;">
                <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="Tri Coast Renovations" style="max-width:160px;height:auto;display:block;"/>
              </div>
              <h2 style="color:#1B2A4A;font-size:17px;margin-bottom:6px;">Rough Materials List — ${escapeHtml(trade)} Scope</h2>
              <p style="color:#555;margin-bottom:4px;">Quote: <strong>${escapeHtml(quote.quote_number || quoteId)}</strong></p>
              <p style="color:#555;margin-bottom:16px;">Customer: <strong>${escapeHtml(quote.customer_name || '')}</strong>${quote.customer_address ? ` &bull; ${escapeHtml(quote.customer_address)}` : ''}</p>
              <p style="color:#374151;margin-bottom:16px;">Please see the rough materials list associated with your assigned scope below. Ensure all items are accounted for before starting work.</p>
              <table style="width:100%;border-collapse:collapse;margin-bottom:20px;">
                <thead>
                  <tr>
                    <th style="background:#1B2A4A;color:white;text-align:left;padding:8px 10px;font-size:11px;">Description</th>
                    <th style="background:#1B2A4A;color:white;text-align:left;padding:8px 10px;font-size:11px;">SKU</th>
                    <th style="background:#1B2A4A;color:white;text-align:center;padding:8px 10px;font-size:11px;">Store Qty</th>
                    <th style="background:#1B2A4A;color:white;text-align:center;padding:8px 10px;font-size:11px;">Shop Qty</th>
                    <th style="background:#1B2A4A;color:white;text-align:left;padding:8px 10px;font-size:11px;">Colour</th>
                    <th style="background:#1B2A4A;color:white;text-align:left;padding:8px 10px;font-size:11px;">Notes</th>
                  </tr>
                </thead>
                <tbody>${itemRows}</tbody>
              </table>
              <hr style="margin:24px 0;border:none;border-top:1px solid #eee;"/>
              <p style="font-size:12px;color:#999;">Tri Coast Renovations &bull; 1-888-510-RENO (7366)</p>
            </div>`;
        }
      }
    } catch (rmError) {
      console.error('RM list fetch error (non-fatal):', rmError.message);
    }

    // --- Per-recipient send loop ---
    // The scope PDF and optional quote PDF are generated once above. Here we
    // fan the email out to every recipient, each with its own Resend send +
    // EmailLog record so the Communications thread reflects each contact.
    const sendResults = [];
    const senderFromName = user.full_name ? user.full_name.replace(/[._]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim() : 'Tri Coast Renovations';
    const rmSubject = `Rough Materials List — ${quote.quote_number} ${trade} Scope (${quote.customer_name || ''})`;

    for (const recipientEmail of recipients) {
      const resendPayload = {
        from: `${senderFromName} <noreply@tricoast-os.com>`,
        to: [recipientEmail],
        cc: buildSenderCc(user.email, [recipientEmail], ccList),
        reply_to: buildReplyTo('quote', quoteId, user.email) || user.email,
        subject: `${tradeTitle} – ${quote.quote_number || quoteId}`,
        html: emailBody,
        attachments,
      };

      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(resendPayload),
      });

      if (!resendRes.ok) {
        const errorText = await resendRes.text();
        console.error('Resend error:', errorText);
        await base44.asServiceRole.entities.EmailLog.create({
          type: 'scope',
          quote_id: quoteId,
          quote_number: quote.quote_number || '',
          customer_name: quote.customer_name || '',
          recipient_email: recipientEmail,
          recipients: recipientEmail,
          subject: `${tradeTitle} – ${quote.quote_number || quoteId}`,
          sent_by_email: user.email,
          status: 'failed',
          error_details: errorText,
        });
        sendResults.push({ email: recipientEmail, success: false, error: errorText });
        continue;
      }

      await base44.asServiceRole.entities.EmailLog.create({
        type: 'scope',
        quote_id: quoteId,
        quote_number: quote.quote_number || '',
        customer_name: quote.customer_name || '',
        recipient_email: recipientEmail,
        recipients: recipientEmail,
        subject: `${tradeTitle} – ${quote.quote_number || quoteId}`,
        sent_by_email: user.email,
        status: 'success',
        details: JSON.stringify({ trade, versionLabel, htmlContent }),
      });

      console.log(`Scope email sent to ${recipientEmail} for quote ${quote.quote_number}, trade: ${trade}`);
      sendResults.push({ email: recipientEmail, success: true });

      // --- Send RM list notification to this recipient ---
      if (rmEmailBody) {
        try {
          const rmResendRes = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              from: 'Tri Coast Renovations <noreply@tricoast-os.com>',
              to: [recipientEmail],
              cc: buildSenderCc(user.email, [recipientEmail]),
              reply_to: buildReplyTo('quote', quoteId, user.email) || user.email,
              subject: rmSubject,
              html: rmEmailBody,
            }),
          });

          if (rmResendRes.ok) {
            console.log(`RM list sent to ${recipientEmail} for quote ${quote.quote_number}, trade: ${trade}`);
            await base44.asServiceRole.entities.EmailLog.create({
              type: 'general',
              quote_id: quoteId,
              quote_number: quote.quote_number || '',
              customer_name: quote.customer_name || '',
              recipient_email: recipientEmail,
              recipients: recipientEmail,
              subject: rmSubject,
              sent_by_email: user.email,
              status: 'success',
              details: 'RM list auto-sent with scope to subcontractor',
            });
          } else {
            const rmErr = await rmResendRes.text();
            console.error('Failed to send RM list email:', rmErr);
          }
        } catch (rmError) {
          console.error('RM list notification error (non-fatal):', rmError.message);
        }
      }
    }

    const successCount = sendResults.filter(r => r.success).length;
    const failedCount = sendResults.length - successCount;
    if (successCount === 0) {
      return Response.json({ error: 'Failed to send email to any recipient' }, { status: 500 });
    }

    const message2 = recipients.length === 1
      ? `Scope sent to ${recipients[0]}`
      : `Scope sent to ${successCount} of ${recipients.length} recipient(s)`;
    return Response.json({ success: true, sentCount: successCount, failedCount, recipients: sendResults, message: message2 });
  } catch (error) {
    console.error('Error sending scope PDF:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});