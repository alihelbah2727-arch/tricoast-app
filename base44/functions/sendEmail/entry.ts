import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { buildSenderCc } from '../../shared/ccHelpers.ts';
import { getUserSignatureHtml } from '../../shared/userSignature.ts';
import { isKillSwitchArmed } from '../../shared/killSwitch.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { to, subject, body, attachment_url, attachment_name, from_name, sent_by_email, cc, lead_id } = await req.json();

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

    const recipients = Array.isArray(to) ? to : [to];

    const signatureHtml = await getUserSignatureHtml(base44, sent_by_email, body);
    const emailPayload: Record<string, unknown> = {
      from: `${from_name || 'Tri Coast OS'} <noreply@tricoast-os.com>`,
      to: recipients,
      cc: buildSenderCc(sent_by_email, recipients, cc),
      ...(sent_by_email && sent_by_email.includes('@')
        ? { reply_to: buildReplyTo('g', '', sent_by_email) || sent_by_email }
        : {}),
      subject,
      html: body.replace(/\n/g, '<br/>') + (signatureHtml || ''),
    };

    // Attach file if provided
    if (attachment_url && attachment_name) {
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
        sent_by_email: sent_by_email || 'system',
        lead_id: lead_id || undefined,
        status: 'failed',
        error_details: errorText,
      });
      return Response.json({ error: 'Failed to send email', details: errorText }, { status: 500 });
    }

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'general',
      recipients: recipients.join(', '),
      subject,
      sent_by_email: sent_by_email || 'system',
      lead_id: lead_id || undefined,
      status: 'success',
      });

    return Response.json({ success: true });
  } catch (error) {
    console.error('sendEmail error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});