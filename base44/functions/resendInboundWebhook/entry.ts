import { createClient } from 'npm:@base44/sdk@0.8.40';

// Webhook handler for Resend inbound email events (email.received)
// Setup: In Resend dashboard → Webhooks → Add Webhook → select "email.received"
// Endpoint URL: <your app backend URL>/resendInboundWebhook

export default async function(req) {
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const event = await req.json();

    if (event.type !== 'email.received') {
      return Response.json({ ok: true, skipped: true });
    }

    const emailData = event.data;

    const base44 = createClient({ serviceRoleKey: true });

    // Log the inbound email to EmailLog
    await base44.asServiceRole.entities.EmailLog.create({
      type: 'general',
      recipient_email: Array.isArray(emailData.to) ? emailData.to[0] : emailData.to,
      recipients: Array.isArray(emailData.to) ? emailData.to.join(', ') : emailData.to,
      subject: emailData.subject || '(no subject)',
      sent_by_email: emailData.from,
      status: 'success',
      details: `Inbound reply received via Resend. From: ${emailData.from} | Message-ID: ${emailData.message_id || ''}`,
    });

    console.log('Inbound email received:', {
      from: emailData.from,
      to: emailData.to,
      subject: emailData.subject,
    });

    return Response.json({ ok: true });
  } catch (error) {
    console.error('resendInboundWebhook error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}