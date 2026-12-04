import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { getUserSignatureHtml, buildPublicQuoteUrl } from '../../shared/userSignature.ts';
import { normalizeEmail, normalizeEmailList } from '../../shared/normalizeEmail.ts';
import { latestQuoteSnapshotToken } from '../../shared/quoteSnapshot.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const LOGO_URL = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png';
const FOLLOW_UP_DETAIL = 'auto_quote_follow_up';
const MIN_AGE_MS = 24 * 60 * 60 * 1000;       // 24 hours after send
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;    // skip if quote sent more than 7 days ago

function firstName(full) {
  if (!full) return 'there';
  const first = String(full).trim().split(/\s+/)[0];
  return first || 'there';
}

function fmtDate(iso) {
  try {
    return new Date(iso).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    return '';
  }
}

/**
 * Why this quote's customer must not be reminded again, or null when a reminder is due.
 *
 * Read live, immediately before the send: a view or signature that arrived since the
 * last run still suppresses the reminder. A signed contract, a sold quote, an opened
 * quote or contract page, and a customer reply all end the follow-up sequence.
 */
async function alreadyEngaged(base44, quote) {
  if (quote.customer_signature || quote.customer_signature_date) return 'signed';
  if (['Sold', 'Sold Paid in Full'].includes(quote.status)) return 'sold';

  const views = await base44.asServiceRole.entities.QuoteView.filter({ quote_id: quote.id }, null, 1);
  if (views && views.length > 0) return 'viewed';

  const replies = await base44.asServiceRole.entities.EmailLog.filter(
    { quote_id: quote.id, type: 'inbound', direction: 'inbound' },
    null,
    1
  );
  if (replies && replies.length > 0) return 'replied';

  return null;
}

async function sendViaResend({ to, subject, html, replyTo, fromName }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: `${fromName || 'Tri Coast Renovations'} <noreply@tricoast-os.com>`,
      to: [normalizeEmail(to)],
      reply_to: replyTo,
      subject,
      html,
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Resend error: ${err}`);
  }
}

Deno.serve(async (_req) => {
  try {
    const base44 = createClientFromRequest(_req);
    const body = await _req.json().catch(() => ({}));
    // dry_run reports who would be reminded without sending anything.
    const dryRun = body?.dry_run === true;
    const wouldSend = [];

    // Scheduled function — runs as service role, no user auth required
    const sent = await base44.asServiceRole.entities.Quote.filter({ status: 'Sent' }, '-last_sent_at', 500);
    const now = Date.now();
    let sentCount = 0;
    const skipped = { noLastSent: 0, ageRange: 0, noEmail: 0, alreadySent: 0, engaged: 0, signed: 0, replied: 0, engagementCheckFailed: 0, sendError: 0 };

    for (const q of sent) {
      if (!q.last_sent_at) { skipped.noLastSent++; continue; }
      const age = now - new Date(q.last_sent_at).getTime();
      if (age < MIN_AGE_MS || age > MAX_AGE_MS) { skipped.ageRange++; continue; }
      if (!q.customer_email) { skipped.noEmail++; continue; }

      // Skip if we already sent an auto follow-up for this quote
      try {
        const already = await base44.asServiceRole.entities.EmailLog.filter(
          { quote_id: q.id, type: 'general', details: FOLLOW_UP_DETAIL },
          null,
          1
        );
        if (already && already.length > 0) { skipped.alreadySent++; continue; }
      } catch (_) { /* proceed */ }

      // Hard stop: the customer already engaged — opened the quote or contract, signed,
      // or replied — so no reminder is due. A failed lookup skips the quote instead of
      // mailing somebody who may already have opened it.
      let engaged;
      try {
        engaged = await alreadyEngaged(base44, q);
      } catch (_) {
        skipped.engagementCheckFailed++;
        continue;
      }
      if (engaged) {
        if (engaged === 'signed' || engaged === 'sold') skipped.signed++;
        else if (engaged === 'replied') skipped.replied++;
        else skipped.engaged++;
        continue;
      }

      const repName = q.sales_rep_name || 'Tri Coast Renovations';
      const repPhone = q.sales_rep_phone || '';
      const repEmail = q.sales_rep_email || 'noreply@tricoast-os.com';
      const subject = `Following up on your quote from Tri Coast Renovations${q.quote_number ? ` (${q.quote_number})` : ''}`;

      // Point the follow-up at the version the customer was actually sent,
      // never at later unsent Quote Builder edits.
      const sentVersionToken = await latestQuoteSnapshotToken(base44, q.id);
      const signatureHtml = await getUserSignatureHtml(base44, repEmail, undefined, buildPublicQuoteUrl(q.id, sentVersionToken));
      const bodyHtml = `<!DOCTYPE html><html><head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:15px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
  <div style="margin-bottom:24px;padding-bottom:16px;border-bottom:3px solid #F26522;">
    <img src="${LOGO_URL}" alt="Tri Coast Renovations" style="max-width:180px;height:auto;display:block;"/>
    <div style="font-size:11px;color:#F26522;font-weight:700;margin-top:6px;">The Home Depot's Trusted National Renovator</div>
  </div>
  <p>Hi ${firstName(q.customer_name)},</p>
  <p>Just following up to make sure you received the quote we sent on <strong>${fmtDate(q.last_sent_at)}</strong>${q.renovation_type ? ` for your ${q.renovation_type} project` : ''}. I want to make sure it didn't end up in your spam folder and see if you have any questions.</p>
  <p>Your quote${q.quote_number ? ` (#${q.quote_number})` : ''} is valid for 30 days. If you'd like to move forward or discuss any adjustments, just reply to this email${repPhone ? ` or call me directly at <strong>${repPhone}</strong>` : ''}.</p>
  <p>Looking forward to hearing from you.</p>
  ${signatureHtml || `<div style="margin-top:24px;padding-top:16px;border-top:1px solid #eee;">
    <p style="margin:0;font-size:13px;color:#333;"><strong>${repName}</strong></p>
    ${repPhone ? `<p style="margin:2px 0;font-size:12px;color:#555;">Direct: ${repPhone}</p>` : ''}
    <p style="margin:2px 0;font-size:12px;color:#999;">Tri Coast Renovations &bull; 1-888-510-RENO (7366)</p>
  </div>`}
</body></html>`;

      if (dryRun) { wouldSend.push(q.quote_number || q.id); continue; }

      try {
        await sendViaResend({ to: q.customer_email, subject, html: bodyHtml, replyTo: buildReplyTo('quote', q.id, repEmail) || repEmail, fromName: repName });
        await base44.asServiceRole.entities.EmailLog.create({
          type: 'general',
          quote_id: q.id,
          quote_number: q.quote_number || '',
          customer_name: q.customer_name || '',
          recipient_email: q.customer_email,
          subject,
          sent_by_email: repEmail,
          status: 'success',
          details: FOLLOW_UP_DETAIL,
        });

        // Confirm to the sales rep that the automated follow-up was sent
        if (q.sales_rep_email) {
          const repSubject = `Auto follow-up sent: ${q.customer_name || 'customer'}${q.quote_number ? ` (#${q.quote_number})` : ''}`;
          const repHtml = `<!DOCTYPE html><html><head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:14px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
  <div style="margin-bottom:16px;padding-bottom:12px;border-bottom:3px solid #F26522;">
    <img src="${LOGO_URL}" alt="Tri Coast Renovations" style="max-width:180px;height:auto;display:block;"/>
  </div>
  <p>Hi ${firstName(repName)},</p>
  <p>An automated follow-up email was just sent to <strong>${q.customer_name || 'your customer'}</strong>${q.customer_email ? ` (${q.customer_email})` : ''}${q.quote_number ? ` for quote <strong>#${q.quote_number}</strong>` : ''}${q.renovation_type ? ` (${q.renovation_type} project)` : ''}.</p>
  <p>The customer received a "did you get your quote?" nudge ~24 hours after the quote was sent. If they reply, the response will come straight to your inbox.</p>
  ${repPhone ? `<p style="color:#555;">Your direct number was referenced in the customer email: ${repPhone}</p>` : ''}
  <p style="color:#999;font-size:12px;margin-top:24px;">Tri Coast Renovations &bull; automated notification</p>
</body></html>`;
          try {
            await sendViaResend({ to: q.sales_rep_email, subject: repSubject, html: repHtml, replyTo: buildReplyTo('quote', q.id, repEmail) || repEmail, fromName: 'Tri Coast Renovations' });
            await base44.asServiceRole.entities.EmailLog.create({
              type: 'general',
              quote_id: q.id,
              quote_number: q.quote_number || '',
              customer_name: q.customer_name || '',
              recipient_email: q.sales_rep_email,
              recipients: q.customer_email || '',
              subject: repSubject,
              sent_by_email: repEmail,
              status: 'success',
              details: 'auto_quote_follow_up_rep_confirm',
            });
          } catch (_) { /* non-blocking — customer follow-up already sent */ }
        }
        sentCount++;
      } catch (err) {
        skipped.sendError++;
        try {
          await base44.asServiceRole.entities.EmailLog.create({
            type: 'general',
            quote_id: q.id,
            quote_number: q.quote_number || '',
            customer_name: q.customer_name || '',
            recipient_email: q.customer_email,
            subject,
            sent_by_email: repEmail,
            status: 'failed',
            error_details: err.message,
            details: FOLLOW_UP_DETAIL,
          });
        } catch (_) {}
      }
    }

    return Response.json({ ok: true, sent: sentCount, skipped, dry_run: dryRun, would_send: wouldSend });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});