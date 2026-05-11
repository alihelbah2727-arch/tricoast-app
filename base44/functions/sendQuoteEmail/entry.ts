import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

async function sendViaResend({ recipients, subject, body, attachment_url, attachment_name, fromName, replyTo }) {
  const validRecipients = (Array.isArray(recipients) ? recipients : [recipients]).filter(Boolean);
  const payload = {
    from: `${fromName || 'Tri Coast Renovations'} <noreply@tricoast-os.com>`,
    to: validRecipients,
    reply_to: replyTo,
    subject,
    html: body,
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

    await sendViaResend({ recipients, subject, body, attachment_url, attachment_name, fromName: user.full_name, replyTo: user.email });

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'quote',
      recipients: recipients.filter(Boolean).join(', '),
      subject,
      sent_by_email: user.email,
      status: 'success',
    });

    return Response.json({ success: true, via: 'resend' });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});