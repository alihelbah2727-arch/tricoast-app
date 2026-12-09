import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { escapeHtml, htmlToPdfBase64 } from '../../shared/pdfEmail.ts';
import { buildSenderCc } from '../../shared/ccHelpers.ts';
import { getUserSignatureHtml } from '../../shared/userSignature.ts';
import { sendSms, buildMaterialListSmsBody } from '../../shared/sendSms.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

// Recipients are typed or pasted by consultants, so a stray bracket, quote or a
// pasted "Name <address>" wrapper is common. Clean each address before it reaches
// the mail provider: one malformed address makes the provider reject the whole send.
function cleanRecipient(value) {
  let addr = String(value || '').trim();
  const wrapped = addr.match(/<([^<>]+)>/);
  if (wrapped) addr = wrapped[1];
  return addr.replace(/^[<"'\s]+|[>"'\s]+$/g, '').toLowerCase();
}

const EMAIL_PATTERN = /^[^\s@,;<>"']+@[^\s@,;<>"']+\.[^\s@,;<>"']+$/;

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { quoteId, toEmail, extraEmails = [], cc = [], message = '', hidePrices = false, sendSms: sendSmsFlag = false, smsPhones = [], sms_link: smsLink = '' } = await req.json();

    if (!quoteId || !toEmail) {
      return Response.json({ error: 'Missing quoteId or toEmail' }, { status: 400 });
    }

    const recipients = [...new Set([toEmail, ...extraEmails].map(cleanRecipient).filter(Boolean))];
    const invalidRecipients = recipients.filter((email) => !EMAIL_PATTERN.test(email));
    if (recipients.length === 0 || invalidRecipients.length > 0) {
      return Response.json({
        error: `${invalidRecipients.length ? `"${invalidRecipients.join(', ')}" is` : 'The customer email is'} not a valid email address. Correct the email on the quote, then send again.`,
      }, { status: 400 });
    }

    const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
    const quote = quotes[0];
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    const allMaterials = await base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quoteId });
    const validMaterials = allMaterials.filter(m => m.material && m.material.trim() !== '');

    const formattedDate = quote.quote_date
      ? new Date(quote.quote_date).toLocaleDateString('en-CA', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()
      : '';

    // AFS (price after signing) variance column — only shown when at least one
    // material on the quote has an AFS unit price set, so the client can see the
    // cost variance between the original allowance and the agreed AFS price.
    const hasAfs = !hidePrices && validMaterials.some(m => Number(m.price_per_unit_sold) > 0);
    const priceHeader = hidePrices ? '' : `<th style="background:#1B2A4A;color:white;text-align:right;padding:7px 10px;font-size:10px;">Price</th>`;
    const varianceHeader = hasAfs ? `<th style="background:#1B2A4A;color:white;text-align:right;padding:7px 10px;font-size:10px;">Variance</th>` : '';

    const rowsHtml = validMaterials.map((m, i) => {
      const priceCell = hidePrices ? '' : `<td style="padding:7px 10px;border-bottom:1px solid #eee;text-align:right;">${(m.unit_price || 0) > 0 ? `$${Number(m.unit_price).toFixed(2)}` : `$${Number(m.material_allowance || 0).toFixed(2)}`}</td>`;
      let varianceCell = '';
      if (hasAfs) {
        const afsUnit = Number(m.price_per_unit_sold) || 0;
        if (afsUnit > 0) {
          const origUnit = (Number(m.unit_price) > 0 ? Number(m.unit_price) : Number(m.material_allowance || 0));
          const variance = (afsUnit - origUnit) * (Number(m.quantity) || 1);
          const sign = variance >= 0 ? '+' : '-';
          const color = variance >= 0 ? '#16a34a' : '#dc2626';
          varianceCell = `<td style="padding:7px 10px;border-bottom:1px solid #eee;text-align:right;font-weight:600;color:${color};">${sign}$${Math.abs(variance).toFixed(2)}</td>`;
        } else {
          varianceCell = `<td style="padding:7px 10px;border-bottom:1px solid #eee;text-align:right;color:#bbb;">—</td>`;
        }
      }
      return `
        <tr style="background:${i % 2 === 0 ? 'white' : '#f8f9fa'}">
          <td style="padding:7px 10px;border-bottom:1px solid #eee;">${escapeHtml(m.material)}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #eee;color:#666;font-size:11px;">${escapeHtml(m.sku || '')}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #eee;text-align:center;">${m.quantity || 1}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #eee;color:#666;font-size:11px;">${escapeHtml(m.description || '')}</td>
          ${priceCell}
          ${varianceCell}
        </tr>`;
    }).join('');

    const emptyColspan = hidePrices ? 4 : (hasAfs ? 6 : 5);

    // Net cost variance summary row, shown only when AFS adjustments exist
    const netVarianceRow = hasAfs ? (() => {
      const net = validMaterials.reduce((sum, m) => {
        const afsUnit = Number(m.price_per_unit_sold) || 0;
        if (afsUnit <= 0) return sum;
        const origUnit = Number(m.unit_price) > 0 ? Number(m.unit_price) : Number(m.material_allowance || 0);
        return sum + (afsUnit - origUnit) * (Number(m.quantity) || 1);
      }, 0);
      const sign = net >= 0 ? '+' : '-';
      const color = net >= 0 ? '#16a34a' : '#dc2626';
      return `<tr style="background:#f0f4ff;font-weight:700;">
        <td colspan="5" style="padding:8px 10px;text-align:right;border-top:2px solid #1B2A4A;">Net Cost Variance (AFS)</td>
        <td style="padding:8px 10px;text-align:right;border-top:2px solid #1B2A4A;color:${color};">${sign}$${Math.abs(net).toFixed(2)}</td>
      </tr>`;
    })() : '';

    // Column widths are declared up front so a long material name, SKU or
    // description wraps inside its column instead of pushing the table past the
    // printable page edge.
    const colWidths = hidePrices
      ? { material: 30, sku: 16, qty: 8, desc: 46, price: 0, variance: 0 }
      : hasAfs
        ? { material: 26, sku: 14, qty: 7, desc: 33, price: 10, variance: 10 }
        : { material: 28, sku: 16, qty: 8, desc: 36, price: 12, variance: 0 };
    const colgroupHtml = `<colgroup>
    <col style="width:${colWidths.material}%"/>
    <col style="width:${colWidths.sku}%"/>
    <col style="width:${colWidths.qty}%"/>
    <col style="width:${colWidths.desc}%"/>
    ${hidePrices ? '' : `<col style="width:${colWidths.price}%"/>`}
    ${hasAfs ? `<col style="width:${colWidths.variance}%"/>` : ''}
  </colgroup>`;

    const pdfHtml = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Material List – ${escapeHtml(quote.quote_number || '')}</title>
<style>
  @page { size: Letter; margin: 12mm 10mm; }
  * { margin:0;padding:0;box-sizing:border-box; }
  body { font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#1a1a1a;width:100%; }
  .header { border-bottom:3px solid #F47920;padding-bottom:14px;margin-bottom:18px; }
  .brand { font-size:20px;font-weight:900;color:#1B2A4A; } .brand span { color:#F47920; }
  table.meta { width:100%;table-layout:fixed;border-collapse:separate;border-spacing:12px 0;margin:0 0 16px; }
  table.meta td { width:50%;vertical-align:top;background:#f6f7f8;border:1px solid #e5e7eb;border-radius:6px;padding:12px 14px; }
  table.meta p { overflow-wrap:break-word;word-wrap:break-word;word-break:break-word; }
  .section-title { font-size:12px;font-weight:700;color:#1B2A4A;margin-bottom:8px;margin-top:4px; }
  table.items { width:100%;table-layout:fixed;border-collapse:collapse;margin-bottom:16px; }
  table.items th, table.items td { vertical-align:top;overflow-wrap:break-word;word-wrap:break-word;word-break:break-word; }
  table.items thead { display:table-header-group; }
  table.items tr { page-break-inside:avoid; }
  .footer { margin-top:32px;padding-top:12px;border-top:1px solid #e5e7eb;text-align:center;font-size:10px;color:#999; }
</style></head><body>
<div class="header"><div class="brand"><span>TriCoast</span> Renovations</div></div>
<table class="meta"><tr>
  <td><p style="font-weight:700">${escapeHtml(quote.customer_name || '')}</p>${quote.customer_address ? `<p>${escapeHtml(quote.customer_address)}</p>` : ''}</td>
  <td><p style="font-weight:700">${escapeHtml(quote.sales_rep_name || '')}</p><p>Quote: ${escapeHtml(quote.quote_number || '')}</p><p>${escapeHtml(formattedDate)}</p></td>
</tr></table>
<div class="section-title">Finish Material List</div>
<table class="items">
  ${colgroupHtml}
  <thead><tr>
    <th style="background:#1B2A4A;color:white;text-align:left;padding:7px 10px;font-size:10px;">Material</th>
    <th style="background:#1B2A4A;color:white;text-align:left;padding:7px 10px;font-size:10px;">SKU</th>
    <th style="background:#1B2A4A;color:white;text-align:center;padding:7px 10px;font-size:10px;">Qty</th>
    <th style="background:#1B2A4A;color:white;text-align:left;padding:7px 10px;font-size:10px;">Description</th>
    ${priceHeader}
    ${varianceHeader}
  </tr></thead>
  <tbody>${rowsHtml || `<tr><td colspan="${emptyColspan}" style="padding:12px 10px;color:#999;text-align:center;">No materials on this quote.</td></tr>`}${netVarianceRow}</tbody>
</table>
<div class="footer">Tri Coast Renovations &bull; 1-888-510-RENO (7366)</div>
</body></html>`;

    const pdfBase64 = await htmlToPdfBase64(pdfHtml);

    const signatureHtml = await getUserSignatureHtml(base44, user.email, message);
    const subject = `Material List – ${quote.quote_number || quoteId}`;

    const emailBody = `
      <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#333;width:100%;max-width:600px;margin:0 auto;padding:32px 20px;box-sizing:border-box;overflow-wrap:break-word;word-break:break-word;">
        <div style="margin-bottom:28px;padding-bottom:20px;border-bottom:3px solid #F26522;">
          <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="Tri Coast Renovations" style="max-width:160px;height:auto;display:block;"/>
        </div>
        <p style="margin:0 0 18px;">Hi ${escapeHtml(quote.customer_name || 'there')},</p>
        <p style="margin:0 0 20px;">Please find attached the finish material list for your renovation project (Quote <strong>${escapeHtml(quote.quote_number || quoteId)}</strong>).</p>
        ${message ? `<div style="margin:0 0 22px;padding:16px 18px;background:#f9f9f9;border-left:3px solid #F26522;border-radius:4px;font-size:14px;line-height:1.6;color:#333;white-space:pre-wrap;overflow-wrap:break-word;word-break:break-word;">${escapeHtml(message)}</div>` : ''}
        <p style="margin:0 0 24px;">If you have any questions about the materials, just reply to this email or call me anytime.</p>
        ${signatureHtml || `<p style="margin:0 0 6px;">Best regards,</p>
        <p style="margin:0 0 4px;">${escapeHtml(quote.sales_rep_name || user.full_name || 'Tri Coast Renovations')}</p>
        <p style="margin:0;">Tri Coast Renovations</p>
        ${quote.sales_rep_phone ? `<p style="margin:4px 0 0;color:#666;">${escapeHtml(quote.sales_rep_phone)}</p>` : ''}
        <hr style="margin:28px 0;border:none;border-top:1px solid #eee;"/>
        <p style="margin:0;font-size:12px;line-height:1.5;color:#999;">Tri Coast Renovations &bull; 1-888-510-RENO (7366)</p>`}
      </div>`;

    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: `${user.full_name ? user.full_name.replace(/[._]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim() : 'Tri Coast Renovations'} <noreply@tricoast-os.com>`,
        to: recipients,
        cc: buildSenderCc(user.email, recipients, cc),
        reply_to: buildReplyTo('quote', quoteId, user.email) || user.email,
        subject,
        html: emailBody,
        attachments: [{ filename: `material-list-${quote.quote_number || quoteId}.pdf`, content: pdfBase64 }],
      }),
    });

    if (!resendRes.ok) {
      const errorText = await resendRes.text();
      console.error('Resend error:', errorText);
      await base44.asServiceRole.entities.EmailLog.create({
        type: 'general',
        quote_id: quoteId,
        quote_number: quote.quote_number || '',
        customer_name: quote.customer_name || '',
        recipient_email: toEmail,
        recipients: recipients.join(','),
        subject,
        sent_by_email: user.email,
        status: 'failed',
        error_details: errorText,
      });
      return Response.json({ error: 'Failed to send email', details: errorText }, { status: 500 });
    }

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'general',
      quote_id: quoteId,
      quote_number: quote.quote_number || '',
      customer_name: quote.customer_name || '',
      recipient_email: toEmail,
      recipients: recipients.join(','),
      subject,
      sent_by_email: user.email,
      status: 'success',
      details: `Material list sent to customer (${validMaterials.length} items${hidePrices ? ', prices hidden' : ''})`,
    });

    // Stamp last_sent_at so the Sent tab reflects this send
    await base44.asServiceRole.entities.Quote.update(quoteId, { last_sent_at: new Date().toISOString() }).catch(() => {});

    // Optionally send a text message (SMS) via Twilio. Email already went out, so SMS
    // errors are logged but never fail the send — they're returned as sms_results so
    // the sender sees exactly why a text failed and the activity feed shows the status.
    const smsResults = [];
    if (sendSmsFlag) {
      const phones = Array.from(new Set((Array.isArray(smsPhones) ? smsPhones : []).map(p => String(p || '').trim()).filter(Boolean)));
      for (const phone of phones) {
        try {
          await sendSms({
            to: phone,
            body: buildMaterialListSmsBody({ customerName: quote.customer_name, quoteNumber: quote.quote_number, link: smsLink }),
          });
          smsResults.push({ to: phone, success: true });
        } catch (smsErr) {
          smsResults.push({ to: phone, success: false, error: smsErr?.message || String(smsErr) });
          console.error('Material list SMS send failed:', smsErr?.message || smsErr);
        }
      }
      // Log each SMS attempt to the quote activity feed so delivery status shows in the Job Activity Feed.
      for (const r of smsResults) {
        try {
          await base44.asServiceRole.entities.QuoteActivityLog.create({
            quote_id: quoteId,
            quote_number: quote.quote_number || '',
            actor_email: user.email,
            actor_name: user.full_name || user.email,
            action: r.success ? 'sms_sent' : 'sms_failed',
            description: `SMS to ${r.to}${r.success ? ' — delivered' : ' — failed'}`,
            new_value: r.success ? 'delivered' : (r.error || 'failed'),
          });
        } catch (_) {}
      }
    }

    return Response.json({ success: true, message: `Material list sent to ${recipients.join(', ')}`, sms_results: smsResults });
  } catch (error) {
    console.error('Error sending material list email:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}