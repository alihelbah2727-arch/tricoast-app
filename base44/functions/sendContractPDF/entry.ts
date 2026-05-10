import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { to, subject, verbiage, contractHtml, quoteNumber } = await req.json();

    if (!to || !contractHtml) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);

    const { accessToken } = await base44.asServiceRole.connectors.getCurrentAppUserConnection('69fe47d47271a0db3c7ddfda');

    // Attach contract HTML
    const encoder = new TextEncoder();
    const htmlBytes = encoder.encode(contractHtml);
    const base64Html = btoa(String.fromCharCode(...htmlBytes));

    const message = {
      subject: subject || `Contract for Signing – ${quoteNumber}`,
      body: { contentType: 'HTML', content: verbiage || '' },
      toRecipients: recipients.map(email => ({ emailAddress: { address: email } })),
      attachments: [{
        '@odata.type': '#microsoft.graph.fileAttachment',
        name: `contract-${quoteNumber}.html`,
        contentBytes: base64Html,
      }],
    };

    const res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message }),
    });

    if (!res.ok) {
      const errorText = await res.text();
      await base44.asServiceRole.entities.EmailLog.create({
        type: 'contract',
        recipients: recipients.join(', '),
        subject: subject || `Contract for Signing – ${quoteNumber}`,
        sent_by_email: user.email,
        status: 'failed',
        error_details: errorText,
      });
      return Response.json({ error: 'Failed to send email', details: errorText }, { status: 500 });
    }

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'contract',
      recipients: recipients.join(', '),
      subject: subject || `Contract for Signing – ${quoteNumber}`,
      sent_by_email: user.email,
      status: 'success',
    });

    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});