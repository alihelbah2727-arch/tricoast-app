import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { buildSenderCc } from '../../shared/ccHelpers.ts';
import { sendSenderSentCopy } from '../../shared/senderCopy.ts';
import { getUserSignatureHtml, buildPublicQuoteUrl } from '../../shared/userSignature.ts';
import { getTriCoastLogoImg } from '../../shared/triCoastLogo.ts';
import { sendSms, buildContractSmsBody } from '../../shared/sendSms.ts';
import { normalizeEmailList } from '../../shared/normalizeEmail.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

async function sendViaResend({ recipients, subject, verbiage, fromName, replyTo, consultantName, consultantPhone, cc, signatureHtml }) {
  const validRecipients = (Array.isArray(recipients) ? recipients : [recipients]).filter(Boolean);

  const logoHtml = getTriCoastLogoImg('height:50px;margin-bottom:24px;');

  const emailHtml = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:15px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
  ${logoHtml}
  <div>${verbiage || ''}</div>
  ${signatureHtml || `<div style="margin-top:24px;padding-top:16px;border-top:1px solid #eee;">
    <p style="margin:0;font-size:13px;color:#333;"><strong>${consultantName || fromName || 'Tri Coast Renovations'}</strong></p>
    ${consultantPhone ? `<p style="margin:2px 0;font-size:12px;color:#555;">Direct: ${consultantPhone}</p>` : ''}
    <p style="margin:2px 0;font-size:12px;color:#999;">Tri Coast Renovations &bull; 1-888-510-RENO (7366)</p>
  </div>`}
</body>
</html>`;

  const payload = {
    from: `${fromName || 'Tri Coast Renovations'} <noreply@tricoast-os.com>`,
    to: validRecipients,
    ...(cc && cc.length ? { cc } : {}),
    reply_to: replyTo,
    subject,
    html: emailHtml,
  };


  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Resend error: ${err}`);
  }
  return emailHtml;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { to, subject, verbiage, quoteNumber, quote_id, customer_name, cc, send_sms, sms_phones, sms_phone, sms_link } = await req.json();

    const recipients = normalizeEmailList(to);
    if (!recipients.length) return Response.json({ error: 'No recipients provided' }, { status: 400 });

    // Send gate: a contract can't go out until the quote has at least one picture or drawing.
    // Add-on/child quotes never carry their own pictures, so they are exempt.
    if (quote_id) {
      const [gateQuote] = await base44.asServiceRole.entities.Quote.filter({ id: quote_id });
      if (gateQuote && !gateQuote.parent_quote_id) {
        const gateAtts = await base44.asServiceRole.entities.QuoteAttachment.filter({ quote_id });
        const imageExt = /\.(jpe?g|png|gif|webp|bmp|heic|heif|tiff?|avif|svg)$/i;
        const hasImage = gateAtts.some((a: any) =>
          a.attachment_type === 'Drawing' || a.attachment_type === 'Photo' ||
          (typeof a.file_type === 'string' && a.file_type.startsWith('image/')) ||
          (a.file_name && imageExt.test(a.file_name)));
        if (!hasImage) {
          return Response.json({
            error: 'Add at least one picture or drawing to this quote (Drawings & Photos) before sending the contract.',
            code: 'MISSING_IMAGES',
          }, { status: 422 });
        }
      }
    }

    const emailSubject = subject || `Contract for Signing – ${quoteNumber}`;
    const displayName = user.full_name
      ? user.full_name.replace(/[._]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim()
      : 'Tri Coast Renovations';

    let consultantName = displayName;
    let consultantPhone = '';
    let customerPhone = '';
    let effectiveQuoteId = quote_id;
    if (quote_id) {
      try {
        const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quote_id });
        const q = quotes[0];
        if (q) {
          // If this quote was merged, redirect the contract send to the parent quote
          if (q.status === 'Merged') {
            const parents = await base44.asServiceRole.entities.Quote.filter({
              merged_from_quote_ids: quote_id,
              status: { $ne: 'Cancelled' },
            });
            if (parents[0]) {
              effectiveQuoteId = parents[0].id;
              if (parents[0].sales_rep_name) consultantName = parents[0].sales_rep_name;
              consultantPhone = parents[0].sales_rep_phone || '';
              customerPhone = parents[0].customer_phone || '';
            }
          } else {
            if (q.sales_rep_name) consultantName = q.sales_rep_name;
            consultantPhone = q.sales_rep_phone || '';
            customerPhone = q.customer_phone || '';
          }
        }
      } catch (_) {}
    }
    const publicQuoteUrl = effectiveQuoteId ? buildPublicQuoteUrl(effectiveQuoteId) : '';
    const signatureHtml = await getUserSignatureHtml(base44, user.email, verbiage, publicQuoteUrl);
    const sentHtml = await sendViaResend({ recipients, subject: emailSubject, verbiage, fromName: displayName, replyTo: buildReplyTo('quote', effectiveQuoteId, user.email) || user.email, consultantName, consultantPhone, cc: buildSenderCc(user.email, recipients, cc), signatureHtml });

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'contract',
      quote_id: effectiveQuoteId || '',
      quote_number: quoteNumber || '',
      customer_name: customer_name || '',
      recipients: recipients.join(', '),
      subject: emailSubject,
      sent_by_email: user.email,
      status: 'success',
    });

    // Send the triggering user a guaranteed primary copy in their own inbox
    await sendSenderSentCopy({
      senderEmail: user.email,
      subject: emailSubject,
      html: sentHtml,
      sentTo: recipients.join(', '),
    });

    // Reset engagement tracking so only views from this latest send are counted,
    // and stamp last_sent_at so the Sent tab sorts by most-recent send date
    if (effectiveQuoteId) {
      try {
        await base44.asServiceRole.entities.QuoteView.deleteMany({ quote_id: effectiveQuoteId });
        await base44.asServiceRole.entities.Quote.update(effectiveQuoteId, { last_sent_at: new Date().toISOString() });
      } catch (_) {}
    }

    // Optionally send the contract link as a text message (SMS) via Twilio.
    // Email already went out, so SMS errors are logged but never fail the send —
    // they are returned as sms_results so the sender sees exactly why a text failed.
    let smsResults = [];
    if (send_sms) {
      const phones = [];
      if (Array.isArray(sms_phones)) sms_phones.forEach(p => { if (p && String(p).trim()) phones.push(String(p).trim()); });
      if (sms_phone && String(sms_phone).trim()) phones.push(String(sms_phone).trim());
      if (customerPhone && customerPhone.trim()) phones.push(customerPhone.trim());
      for (const phone of Array.from(new Set(phones))) {
        if (!sms_link) { smsResults.push({ to: phone, success: false, error: 'No SMS link provided' }); continue; }
        try {
          await sendSms({
            to: phone,
            body: buildContractSmsBody({ customerName: customer_name, quoteNumber, link: sms_link }),
          });
          smsResults.push({ to: phone, success: true });
        } catch (smsErr) {
          smsResults.push({ to: phone, success: false, error: smsErr?.message || String(smsErr) });
          console.error('Contract SMS send failed:', smsErr?.message || smsErr);
        }
      }
      // Log each SMS attempt to the quote activity feed so delivery status shows in the Job Activity Feed.
      if (effectiveQuoteId) {
        for (const r of smsResults) {
          try {
            await base44.asServiceRole.entities.QuoteActivityLog.create({
              quote_id: effectiveQuoteId,
              quote_number: quoteNumber || '',
              actor_email: user.email,
              actor_name: displayName,
              action: r.success ? 'sms_sent' : 'sms_failed',
              description: `SMS to ${r.to}${r.success ? ' — delivered' : ' — failed'}`,
              new_value: r.success ? 'delivered' : (r.error || 'failed'),
            });
          } catch (_) {}
        }
      }
    }

    return Response.json({ success: true, via: 'resend', sms_results: smsResults });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});