import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

async function sendViaResend({ recipients, subject, body, attachment_url, attachment_name, fromName }) {
  const payload = {
    from: `${fromName || 'Tri Coast Renovations'} <noreply@tricoast-os.com>`,
    to: recipients.filter(Boolean),
    subject,
    html: body,
  };

  if (attachment_url) {
    const fileRes = await fetch(attachment_url);
    const arrayBuffer = await fileRes.arrayBuffer();
    const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));
    payload.attachments = [{ filename: attachment_name || 'attachment.html', content: base64 }];
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Resend error: ${err}`);
  }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { recipients, subject, body, attachment_url, attachment_name } = await req.json();

    if (!recipients || !Array.isArray(recipients) || recipients.length === 0) {
      return Response.json({ error: 'No recipients provided' }, { status: 400 });
    }

    let usedFallback = false;

    // Try Outlook first
    try {
      let accessToken;
      try {
        const conn = await base44.asServiceRole.connectors.getCurrentAppUserConnection('69fe47d47271a0db3c7ddfda');
        accessToken = conn.accessToken;
      } catch {
        throw new Error('no_outlook_connection');
      }

      let attachments = undefined;
      if (attachment_url) {
        const fileRes = await fetch(attachment_url);
        const arrayBuffer = await fileRes.arrayBuffer();
        const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));
        attachments = [{ '@odata.type': '#microsoft.graph.fileAttachment', name: attachment_name || 'attachment.html', contentBytes: base64 }];
      }

      const message = {
        subject,
        body: { contentType: 'HTML', content: body },
        toRecipients: recipients.filter(Boolean).map(email => ({ emailAddress: { address: email } })),
      };
      if (attachments) message.attachments = attachments;

      const res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(errorText);
      }
    } catch (outlookErr) {
      // Fall back to Resend
      usedFallback = true;
      await sendViaResend({ recipients, subject, body, attachment_url, attachment_name, fromName: user.full_name });
    }

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'quote',
      recipients: recipients.filter(Boolean).join(', '),
      subject,
      sent_by_email: user.email,
      status: 'success',
      error_details: usedFallback ? 'Sent via Resend (Outlook fallback)' : undefined,
    });

    return Response.json({ success: true, via: usedFallback ? 'resend' : 'outlook' });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});