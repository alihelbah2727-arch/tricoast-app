import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { buildSenderCc } from '../../shared/ccHelpers.ts';
import { getUserSignatureHtml } from '../../shared/userSignature.ts';
import { isKillSwitchArmed } from '../../shared/killSwitch.ts';
import { normalizeEmailList } from '../../shared/normalizeEmail.ts';
import {
  resolveSenderIdentity,
  validateInlineAttachment,
  isDeliverableAddress,
  sanitizeSubject,
} from '../../shared/sendEmailGuard.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // Only a signed-in app user may send: this endpoint spends the company's
    // sending reputation, so an anonymous caller must be refused before anything
    // is submitted to the mail provider or written to the delivery log.
    const user = await base44.auth.me().catch(() => null);
    const sender = resolveSenderIdentity(user);
    if (!sender) {
      return Response.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { to, subject: rawSubject, body, attachment_name, attachment_base64, cc } = await req.json();

    // Global Emergency Kill Switch — halt all outbound email when armed.
    if (await isKillSwitchArmed(base44)) {
      console.warn('sendEmail blocked: emergency kill switch armed');
      return Response.json({ error: 'Emergency kill switch is armed — outbound email halted', kill_switch: true }, { status: 423 });
    }

    if (!to || !rawSubject || !body || typeof body !== 'string') {
      return Response.json({ error: 'Missing required fields: to, subject, body' }, { status: 400 });
    }

    // A subject is one header line: line breaks are stripped so request input
    // can never slip extra headers in, and the length is capped.
    const subject = sanitizeSubject(rawSubject);
    if (!subject) {
      return Response.json({ error: 'Missing required fields: to, subject, body' }, { status: 400 });
    }

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    if (!RESEND_API_KEY) {
      return Response.json({ error: 'RESEND_API_KEY not configured' }, { status: 500 });
    }

    // Normalize all recipients (and the sender's reply address) to lowercase
    // so outbound email always goes to a clean, canonical address.
    // Malformed entries are dropped rather than handed to the mail provider.
    const recipients = normalizeEmailList(to).filter(isDeliverableAddress);
    if (!recipients.length) {
      return Response.json({ error: 'No valid recipients' }, { status: 400 });
    }
    const normalizedCc = normalizeEmailList(cc).filter(isDeliverableAddress);

    // The sender's identity comes from the session, never from the request body.
    const signatureHtml = await getUserSignatureHtml(base44, sender.email, body);
    const emailPayload: Record<string, unknown> = {
      from: `${sender.name} <noreply@tricoast-os.com>`,
      to: recipients,
      cc: buildSenderCc(sender.email, recipients, normalizedCc),
      reply_to: buildReplyTo('g', '', sender.email) || sender.email,
      subject,
      html: body.replace(/\n/g, '<br/>') + (signatureHtml || ''),
    };

    // Only a document the caller built in-app may be attached. The server never
    // fetches a URL supplied by a request, so it cannot be pointed at an
    // internal or third-party address.
    if (attachment_base64 && attachment_name) {
      const attachment = validateInlineAttachment(attachment_name, attachment_base64);
      if (!attachment.ok) {
        return Response.json({ error: attachment.reason }, { status: 400 });
      }
      emailPayload.attachments = [{ filename: attachment.filename, content: attachment.content }];
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(emailPayload),
    });

    if (!res.ok) {
      const errorText = await res.text();
      console.error('Resend error:', errorText);
      await base44.asServiceRole.entities.EmailLog.create({
        type: 'general',
        recipients: recipients.join(', '),
        subject,
        sent_by_email: sender.email,
        status: 'failed',
        error_details: errorText,
      });
      return Response.json({ error: 'Failed to send email', details: errorText }, { status: 500 });
    }

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'general',
      recipients: recipients.join(', '),
      subject,
      sent_by_email: sender.email,
      status: 'success',
    });

    return Response.json({ success: true });
  } catch (error) {
    console.error('sendEmail error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});