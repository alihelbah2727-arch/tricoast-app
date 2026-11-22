import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { waitUntil } from 'base44:runtime';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { buildSenderCc } from '../../shared/ccHelpers.ts';
import { sendSenderSentCopy } from '../../shared/senderCopy.ts';
import { getUserSignatureHtml, buildPublicQuoteUrl } from '../../shared/userSignature.ts';
import { getTriCoastLogoImg } from '../../shared/triCoastLogo.ts';
import { sendSms, buildQuoteSmsBody } from '../../shared/sendSms.ts';
import { normalizeEmailList, normalizeEmail } from '../../shared/normalizeEmail.ts';
import { createQueuedEmail, getUndoDelaySeconds, submitQueuedEmail, STATUS_PENDING } from '../../shared/emailQueue.ts';
import { isKillSwitchArmed } from '../../shared/killSwitch.ts';
import { createQuoteSendSnapshot } from '../../shared/quoteSnapshot.ts';

async function buildQuoteEmailHtml({ recipients, subject, body, attachment_url, attachment_name, fromName, replyTo, consultantName, consultantPhone, cc, signatureHtml }) {
  const validRecipients = normalizeEmailList(recipients);

  // Strip out large embedded HTML from the body — only keep the custom message portion
  let cleanBody = body || '';
  const hrIndex = cleanBody.indexOf('<hr');
  if (hrIndex !== -1) {
    cleanBody = cleanBody.substring(0, hrIndex);
  }

  const logoHtml = getTriCoastLogoImg('max-width:180px;height:auto;display:block;');

  const emailHtml = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:15px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
  <div style="margin-bottom:24px;padding-bottom:16px;border-bottom:3px solid #F26522;">
    ${logoHtml}
    <div style="font-size:11px;color:#F26522;font-weight:700;margin-top:6px;">The Home Depot's Trusted National Renovator</div>
    <div style="font-size:11px;color:#555;">1-888-510-RENO (7366)</div>
  </div>
  <div>${cleanBody}</div>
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

  if (attachment_url) {
    const fileRes = await fetch(attachment_url);
    const arrayBuffer = await fileRes.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    let binary = '';
    const chunkSize = 8192;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    const base64 = btoa(binary);
    payload.attachments = [{ filename: attachment_name || 'attachment.html', content: base64 }];
  }

  return { emailHtml, attachment: payload.attachments?.[0] || null };
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { recipients, subject, body, attachment_url, attachment_name, quote_id, quote_number, customer_name, cc, send_sms, sms_phones, sms_phone, sms_link, version_token, hide_material_pricing } = await req.json();

    if (!recipients || !Array.isArray(recipients) || recipients.length === 0) {
      return Response.json({ error: 'No recipients provided' }, { status: 400 });
    }

    const displayName = user.full_name
      ? user.full_name.replace(/[._]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim()
      : 'Tri Coast Renovations';

    let consultantName = displayName;
    let consultantPhone = '';
    let customerPhone = '';
    let quoteRecord = null;
    if (quote_id) {
      try {
        const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quote_id });
        quoteRecord = quotes[0];
        if (quoteRecord) {
          if (quoteRecord.sales_rep_name) consultantName = quoteRecord.sales_rep_name;
          consultantPhone = quoteRecord.sales_rep_phone || '';
          customerPhone = quoteRecord.customer_phone || '';
        }
      } catch (_) {}
    }

    // Approval gate: a quote awaiting approval cannot be emailed to the customer
    // unless the sender is an approver (admin or sales_manager). Enforced server-side
    // so no path can bypass the UI's send button guard.
    if (quoteRecord && quoteRecord.approval_status === 'pending_approval') {
      const role = (user.role || '').toLowerCase();
      if (role !== 'admin' && role !== 'sales_manager') {
        return Response.json(
          { error: 'This quote is pending approval and cannot be sent until an admin approves it.' },
          { status: 403 }
        );
      }
    }
    // Every quote email must carry a sent-version link, never a live one: freeze
    // this send as its own version when the caller did not already do so, and
    // pin any plain quote link in the message body to that version.
    let sentVersionToken = version_token || null;
    if (!sentVersionToken && quote_id) {
      try {
        const snapshot = await createQuoteSendSnapshot(base44, {
          quoteId: quote_id,
          user,
          channel: 'email',
          recipients: normalizeEmailList(recipients),
          hideMaterialPricing: hide_material_pricing === true,
        });
        sentVersionToken = snapshot.token;
      } catch (_) { /* fall back to the plain link rather than blocking the send */ }
    }
    let emailBody = body || '';
    if (sentVersionToken && quote_id) {
      emailBody = emailBody.replace(
        // A following "/" means the link already carries its version token
        // (…/public-quote/<quote_id>/<token>): rewriting it would append a second
        // token and the customer would land on a 404.
        new RegExp(`/public-quote/${quote_id}(?![\\w/-])`, 'g'),
        `/public-quote/${quote_id}/${sentVersionToken}`
      );
    }
    const publicQuoteUrl = quote_id ? buildPublicQuoteUrl(quote_id, sentVersionToken) : '';
    const signatureHtml = await getUserSignatureHtml(base44, user.email, emailBody, publicQuoteUrl);
    const normalizedCc = normalizeEmailList(cc);
    const senderCc = buildSenderCc(user.email, recipients, normalizedCc);
    const { emailHtml: sentHtml, attachment } = await buildQuoteEmailHtml({ recipients, subject, body: emailBody, attachment_url, attachment_name, fromName: displayName, replyTo: buildReplyTo('quote', quote_id, user.email) || user.email, consultantName, consultantPhone, cc: senderCc, signatureHtml });

    const normalizedRecipients = normalizeEmailList(recipients);

    // The quote email is queued behind its Undo Send window rather than handed to
    // the mail provider straight away, so a wrong recipient or the wrong scope can
    // still be recalled. The queue record — and the Email Delivery Log row it
    // creates — is the source of truth: nothing reaches the customer until the
    // window closes.
    const queued = await createQueuedEmail(base44.asServiceRole, {
      kind: 'quote',
      logType: 'quote',
      toEmails: normalizedRecipients.join(', '),
      ccEmails: normalizeEmailList(senderCc || []).join(', '),
      fromName: displayName,
      replyTo: buildReplyTo('quote', quote_id, user.email) || user.email,
      subject,
      bodyText: emailBody,
      html: sentHtml,
      attachments: attachment ? [attachment] : [],
      quoteId: quote_id || '',
      quoteNumber: quote_number || '',
      customerName: customer_name || '',
      sentByEmail: user.email,
      sentByName: displayName,
      sourceFunction: 'sendQuoteEmail',
      delaySeconds: await getUndoDelaySeconds(base44),
      pdfUrl: attachment_url || '',
    });

    // Send the triggering user a guaranteed primary copy in their own inbox
    await sendSenderSentCopy({
      senderEmail: user.email,
      subject,
      html: sentHtml,
      sentTo: normalizedRecipients.join(', '),
    });

    // Reset engagement tracking so only views from this latest send are counted,
    // and stamp last_sent_at so the Sent tab sorts by most-recent send date
    if (quote_id) {
      try {
        await base44.asServiceRole.entities.QuoteView.deleteMany({ quote_id });
        await base44.asServiceRole.entities.Quote.update(quote_id, { last_sent_at: new Date().toISOString() });
      } catch (_) {}
    }

    // Optionally send the quote link as a text message (SMS) via Twilio.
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
            body: buildQuoteSmsBody({ customerName: customer_name, quoteNumber: quote_number, link: sms_link }),
          });
          smsResults.push({ to: phone, success: true });
        } catch (smsErr) {
          smsResults.push({ to: phone, success: false, error: smsErr?.message || String(smsErr) });
          console.error('Quote SMS send failed:', smsErr?.message || smsErr);
        }
      }
      // Log each SMS attempt to the quote activity feed so delivery status shows in the Job Activity Feed.
      if (quote_id) {
        for (const r of smsResults) {
          try {
            await base44.asServiceRole.entities.QuoteActivityLog.create({
              quote_id,
              quote_number: quote_number || '',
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

    // Hand the email over as soon as its window closes, with no browser involved, so
    // it still goes out if the sender closes the tab. A cancellation that lands first
    // makes the claim fail — nothing is sent.
    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    waitUntil((async () => {
      await new Promise((resolve) => setTimeout(resolve, queued.delay_seconds * 1000 + 800));
      try {
        const fresh = await base44.asServiceRole.entities.ScheduledEmail.get(queued.id);
        if (!fresh || fresh.status !== STATUS_PENDING) return;
        const armed = await isKillSwitchArmed(base44).catch(() => false);
        await submitQueuedEmail(base44.asServiceRole, fresh, { apiKey: resendApiKey, killSwitchArmed: armed });
      } catch (error) {
        console.error('sendQuoteEmail background submit failed:', error?.message || error);
      }
    })());

    return Response.json({
      success: true,
      queued: true,
      scheduled_email_id: queued.id,
      email_log_id: queued.email_log_id,
      to_emails: queued.to_emails,
      subject: queued.subject,
      body_text: queued.body_text,
      delay_seconds: queued.delay_seconds,
      scheduled_for: queued.scheduled_for,
      sms_results: smsResults,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});