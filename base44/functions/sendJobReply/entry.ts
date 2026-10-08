import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { buildSenderCc } from '../../shared/ccHelpers.ts';
import { getUserSignatureHtml } from '../../shared/userSignature.ts';
import { isKillSwitchArmed } from '../../shared/killSwitch.ts';
import { normalizeEmailList } from '../../shared/normalizeEmail.ts';

// Roles permitted to reply to a customer from the per-job communications
// thread (scheduling hub + purchasing hub).
const ALLOWED_ROLES = new Set([
  'admin', 'sales_manager', 'scheduling', 'project_manager',
  'po_orderer', 'purchasing', 'finance', 'contract_admin', 'data_admin',
]);

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) {
      return Response.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (user.role && !ALLOWED_ROLES.has(user.role)) {
      return Response.json({ error: 'Your role is not permitted to reply from this thread' }, { status: 403 });
    }

    const {
      quote_id, quote_number, customer_name,
      to, subject, body,
    } = await req.json();

    if (!quote_id || !to || !subject || !body) {
      return Response.json({ error: 'Missing required fields: quote_id, to, subject, body' }, { status: 400 });
    }

    // Global Emergency Kill Switch — halt all outbound email when armed.
    if (await isKillSwitchArmed(base44)) {
      console.warn('sendJobReply blocked: emergency kill switch armed');
      return Response.json({ error: 'Emergency kill switch is armed — outbound email halted', kill_switch: true }, { status: 423 });
    }

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    if (!RESEND_API_KEY) {
      return Response.json({ error: 'RESEND_API_KEY not configured' }, { status: 500 });
    }

    const recipients = normalizeEmailList(to);
    if (!recipients.length) {
      return Response.json({ error: 'No recipients' }, { status: 400 });
    }

    const sentByEmail = user.email || '';
    const signatureHtml = await getUserSignatureHtml(base44, sentByEmail, body);

    // Thread replies back to THIS quote's inbound address so subsequent
    // customer replies are captured against the same job.
    const replyTo = buildReplyTo('quote', quote_id, sentByEmail) || sentByEmail || undefined;

    const emailPayload: Record<string, unknown> = {
      from: `${user.full_name || user.display_name || 'Tri Coast OS'} <noreply@tricoast-os.com>`,
      to: recipients,
      cc: buildSenderCc(sentByEmail, recipients),
      ...(replyTo ? { reply_to: replyTo } : {}),
      subject,
      html: body.replace(/\n/g, '<br/>') + (signatureHtml || ''),
    };

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(emailPayload),
    });

    const recipientsStr = recipients.join(', ');

    if (!res.ok) {
      const errorText = await res.text();
      console.error('sendJobReply Resend error:', errorText);
      await base44.asServiceRole.entities.EmailLog.create({
        type: 'general',
        direction: 'outbound',
        quote_id,
        quote_number: quote_number || undefined,
        customer_name: customer_name || undefined,
        recipient_email: recipientsStr,
        recipients: recipientsStr,
        subject,
        body_text: body,
        sent_by_email: sentByEmail || 'system',
        status: 'failed',
        error_details: errorText,
      });
      return Response.json({ error: 'Failed to send reply', details: errorText }, { status: 500 });
    }

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'general',
      direction: 'outbound',
      quote_id,
      quote_number: quote_number || undefined,
      customer_name: customer_name || undefined,
      recipient_email: recipientsStr,
      recipients: recipientsStr,
      subject,
      body_text: body,
      sent_by_email: sentByEmail || 'system',
      status: 'success',
    });

    return Response.json({ success: true });
  } catch (error) {
    console.error('sendJobReply error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});