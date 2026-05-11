import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

async function sendViaResend({ recipients, subject, verbiage, contractHtml, quoteNumber, fromName, replyTo }) {
  const validRecipients = (Array.isArray(recipients) ? recipients : [recipients]).filter(Boolean);
  const encoder = new TextEncoder();
  const htmlBytes = encoder.encode(contractHtml);
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < htmlBytes.length; i += chunkSize) {
    binary += String.fromCharCode(...htmlBytes.subarray(i, i + chunkSize));
  }
  const base64Html = btoa(binary);

  const payload = {
    from: `${fromName || 'Tri Coast Renovations'} <noreply@tricoast-os.com>`,
    to: validRecipients,
    reply_to: replyTo,
    subject,
    html: verbiage || '',
    attachments: [{ filename: `contract-${quoteNumber}.html`, content: base64Html }],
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
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { to, subject, verbiage, contractHtml, quoteNumber } = await req.json();

    if (!to || !contractHtml) return Response.json({ error: 'Missing required fields' }, { status: 400 });

    const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
    const emailSubject = subject || `Contract for Signing – ${quoteNumber}`;
    await sendViaResend({ recipients, subject: emailSubject, verbiage, contractHtml, quoteNumber, fromName: user.full_name, replyTo: user.email });

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'contract',
      recipients: recipients.join(', '),
      subject: emailSubject,
      sent_by_email: user.email,
      status: 'success',
    });

    return Response.json({ success: true, via: 'resend' });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});