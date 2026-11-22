import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { buildSenderCc } from '../../shared/ccHelpers.ts';
import { getUserSignatureHtml } from '../../shared/userSignature.ts';
import { isKillSwitchArmed } from '../../shared/killSwitch.ts';
import { normalizeEmailList, normalizeEmail } from '../../shared/normalizeEmail.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { to, subject, body, attachment_url, attachment_name, attachment_base64, from_name, sent_by_email, cc } = await req.json();

    // Global Emergency Kill Switch — halt all outbound email when armed.
    if (await isKillSwitchArmed(base44)) {
      console.warn('sendEmail blocked: emergency kill switch armed');
      return Response.json({ error: 'Emergency kill switch is armed — outbound email halted', kill_switch: true }, { status: 423 });
    }

    if (!to || !subject || !body) {
      return Response.json({ error: 'Missing required fields: to, subject, body' }, { status: 400 });
    }

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    if (!RESEND_API_KEY) {
      return Response.json({ error: 'RESEND_API_KEY not configured' }, { status: 500 });
    }

    // Normalize all recipients (and the sender's reply address) to lowercase
    // so outbound email always goes to a clean, canonical address.
    const recipients = normalizeEmailList(to);
    const normalizedCc = normalizeEmailList(cc);
    const normalizedSenderEmail = normalizeEmail(sent_by_email);

    const signatureHtml = await getUserSignatureHtml(base44, normalizedSenderEmail, body);
    const emailPayload: Record<string, unknown> = {
      from: `${from_name || 'Tri Coast OS'} <noreply@tricoast-os.com>`,
      to: recipients,
      cc: buildSenderCc(normalizedSenderEmail, recipients, normalizedCc),
      ...(normalizedSenderEmail && normalizedSenderEmail.includes('@')
        ? { reply_to: buildReplyTo('g', '', normalizedSenderEmail) || normalizedSenderEmail }
        : {}),
      subject,
      html: body.replace(/\n/g, '<br/>') + (signatureHtml || ''),
    };

    // Attach file if provided — inline base64 (generated in-app) is preferred so the
    // document never has to sit in public storage; a URL is still supported.
    if (attachment_base64 && attachment_name) {
      emailPayload.attachments = [{
        filename: attachment_name,
        content: attachment_base64,
      }];
    } else if (attachment_url && attachment_name) {
      const fileRes = await fetch(attachment_url);
      const arrayBuffer = await fileRes.arrayBuffer();
      const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));
      emailPayload.attachments = [{
        filename: attachment_name,
        content: base64,
      }];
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
        sent_by_email: normalizedSenderEmail || 'system',
        status: 'failed',
        error_details: errorText,
      });
      return Response.json({ error: 'Failed to send email', details: errorText }, { status: 500 });
    }

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'general',
      recipients: recipients.join(', '),
      subject,
      sent_by_email: normalizedSenderEmail || 'system',
      status: 'success',
    });

    return Response.json({ success: true });
  } catch (error) {
    console.error('sendEmail error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});