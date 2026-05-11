import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

async function sendViaResend({ recipients, subject, verbiage, contractHtml, quoteNumber, fromName }) {
  const encoder = new TextEncoder();
  const htmlBytes = encoder.encode(contractHtml);
  const base64Html = btoa(String.fromCharCode(...htmlBytes));

  const payload = {
    from: `${fromName || 'Tri Coast Renovations'} <noreply@tricoast-os.com>`,
    to: recipients.filter(Boolean),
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

      const encoder = new TextEncoder();
      const htmlBytes = encoder.encode(contractHtml);
      const base64Html = btoa(String.fromCharCode(...htmlBytes));

      const message = {
        subject: emailSubject,
        body: { contentType: 'HTML', content: verbiage || '' },
        toRecipients: recipients.map(email => ({ emailAddress: { address: email } })),
        attachments: [{ '@odata.type': '#microsoft.graph.fileAttachment', name: `contract-${quoteNumber}.html`, contentBytes: base64Html }],
      };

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
      await sendViaResend({ recipients, subject: emailSubject, verbiage, contractHtml, quoteNumber, fromName: user.full_name });
    }

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'contract',
      recipients: recipients.join(', '),
      subject: emailSubject,
      sent_by_email: user.email,
      status: 'success',
      error_details: usedFallback ? 'Sent via Resend (Outlook fallback)' : undefined,
    });

    return Response.json({ success: true, via: usedFallback ? 'resend' : 'outlook' });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});