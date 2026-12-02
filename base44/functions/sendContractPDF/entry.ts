import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { buildSenderCc } from '../../shared/ccHelpers.ts';
import { sendSenderSentCopy } from '../../shared/senderCopy.ts';
import { getUserSignatureHtml, buildPublicQuoteUrl } from '../../shared/userSignature.ts';
import { getTriCoastLogoImg } from '../../shared/triCoastLogo.ts';
import { sendSms, buildContractSmsBody } from '../../shared/sendSms.ts';
import { normalizeEmailList } from '../../shared/normalizeEmail.ts';
import { resolveDeferredSender, applyPostSendMarks } from '../../shared/postSendMarks.ts';
import { queueDeferredSend } from '../../shared/queuedSender.ts';
import { latestQuoteSnapshotToken } from '../../shared/quoteSnapshot.ts';
import { issueAccessCode } from '../../shared/contractAccessCode.ts';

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
  const data = await res.json().catch(() => ({}));
  return { html: emailHtml, resendId: data?.id || '' };
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const request = await req.json();
    const { to, subject, verbiage, quoteNumber, quote_id, customer_name, cc, send_sms, sms_phones, sms_phone, sms_link } = request;

    // Undo Send: the contract waits out the window and is sent by the queue's replay
    // of this same request, so an undo stops the email, the text message and the
    // "quote sent" stamp together — nothing below runs until the window has closed.
    const deferred = await resolveDeferredSender(base44, request, 'sendContractPDF');
    let user = await base44.auth.me().catch(() => null);
    if (deferred) user = { email: deferred.email, full_name: deferred.name, role: 'system' };
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const recipients = normalizeEmailList(to);
    if (!recipients.length) return Response.json({ error: 'No recipients provided' }, { status: 400 });

    // Send gate: the photo/drawing requirement was removed — contracts may be
    // sent even when no picture or drawing is attached.

    const emailSubject = subject || `Contract for Signing – ${quoteNumber}`;
    const displayName = user.full_name
      ? user.full_name.replace(/[._]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim()
      : 'Tri Coast Renovations';

    if (!deferred) {
      const queued = await queueDeferredSend(base44, {
        functionName: 'sendContractPDF',
        kind: 'contract',
        logType: 'contract',
        body: request,
        user,
        toEmails: recipients.join(', '),
        ccEmails: normalizeEmailList(cc || []).join(', '),
        subject: emailSubject,
        bodyText: verbiage || '',
        replyTo: buildReplyTo('quote', quote_id, user.email) || user.email,
        fromName: displayName,
        quoteId: quote_id || '',
        quoteNumber: quoteNumber || '',
        customerName: customer_name || '',
        logDetails: 'Contract for signing — waiting out its Undo Send window',
      });
      return Response.json(queued.body, { status: queued.status });
    }

    let consultantName = displayName;
    let consultantPhone = '';
    let customerPhone = '';
    let quoteSalesRepEmail = '';
    let effectiveQuoteId = quote_id;
    if (quote_id) {
      try {
        const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quote_id });
        const q = quotes[0];
        if (q) {
          quoteSalesRepEmail = q.sales_rep_email || '';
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
              quoteSalesRepEmail = parents[0].sales_rep_email || quoteSalesRepEmail;
            }
          } else {
            if (q.sales_rep_name) consultantName = q.sales_rep_name;
            consultantPhone = q.sales_rep_phone || '';
            customerPhone = q.customer_phone || '';
          }
        }
      } catch (_) {}
    }
    // Link the contract email at the sent quote version, not at live edits.
    const sentVersionToken = effectiveQuoteId ? await latestQuoteSnapshotToken(base44, effectiveQuoteId) : null;
    const publicQuoteUrl = effectiveQuoteId ? buildPublicQuoteUrl(effectiveQuoteId, sentVersionToken) : '';
    const signatureHtml = await getUserSignatureHtml(deferred ? base44.asServiceRole : base44, user.email, verbiage, publicQuoteUrl);
    const { html: sentHtml, resendId } = await sendViaResend({ recipients, subject: emailSubject, verbiage, fromName: displayName, replyTo: buildReplyTo('quote', effectiveQuoteId, user.email) || user.email, consultantName, consultantPhone, cc: buildSenderCc(user.email, recipients, cc), signatureHtml });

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
        const sentAt = new Date();
        await base44.asServiceRole.entities.QuoteView.deleteMany({ quote_id: effectiveQuoteId });
        await base44.asServiceRole.entities.Quote.update(effectiveQuoteId, {
          last_sent_at: sentAt.toISOString(),
          // The date the contract actually went out (company timezone) — the date
          // the contract prints, never its generation or signature date.
          contract_sent_date: sentAt.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }),
        });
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

    // Text the customer a one-time code that unlocks the contract page. The code is
    // generated and stored server-side, supersedes the previous one, and expires in
    // 15 minutes — the customer can request a replacement once it has expired.
    let accessCode = null;
    if (quote_id) {
      try {
        const phoneForCode = (Array.isArray(sms_phones) && sms_phones.find((p) => p && String(p).trim()))
          || customerPhone
          || '';
        accessCode = await issueAccessCode(base44, {
          quote: { id: quote_id, quote_number: quoteNumber, customer_name },
          phone: String(phoneForCode).trim(),
          salesRepEmail: quoteSalesRepEmail,
          source: 'Contract send',
          actorEmail: user.email,
          actorName: displayName,
        });
      } catch (codeErr) {
        console.error('Contract access code issue failed for quote', quote_id, codeErr?.message || codeErr);
        // Make a missed code visible to the consultant instead of only in the logs.
        try {
          await base44.asServiceRole.entities.QuoteActivityLog.create({
            quote_id,
            quote_number: quoteNumber || '',
            actor_email: user.email,
            actor_name: displayName,
            action: 'access_code_failed',
            description: `Access code could not be issued: ${codeErr?.message || codeErr}`,
          });
        } catch (_) { /* non-fatal */ }
      }
    }

    // The quote only counts as sent once the email has genuinely left, so an undone
    // contract never marks the job as Sent.
    if (deferred && effectiveQuoteId) {
      try {
        const current = await base44.asServiceRole.entities.Quote.get(effectiveQuoteId);
        if (current && !['Sold', 'Sold Paid in Full', 'Cancelled'].includes(current.status)) {
          await base44.asServiceRole.entities.Quote.update(effectiveQuoteId, { status: 'Sent' });
        }
      } catch (_) { /* non-fatal */ }
    }
    await applyPostSendMarks(base44.asServiceRole, request.post_send);

    // Replayed by the queue after the undo window closes; the response must carry the
    // provider's message id, which the queue records as proof the contract went out.
    return Response.json({
      success: true,
      via: 'resend',
      resend_email_id: resendId,
      sms_results: smsResults,
      access_code: accessCode?.code || '',
      access_code_delivery: accessCode?.delivery_status || '',
      access_code_error: accessCode?.delivery_error || '',
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});