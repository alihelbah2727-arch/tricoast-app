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

    // Encode the HTML contract as a base64 attachment
    const encoder = new TextEncoder();
    const htmlBytes = encoder.encode(contractHtml);
    const base64Html = btoa(String.fromCharCode(...htmlBytes));

    // Send via Outlook
    const { accessToken } = await base44.asServiceRole.connectors.getConnection('outlook');

    const recipients = Array.isArray(to) ? to : [to];

    const message = {
      subject: subject || `Contract for Signing – ${quoteNumber}`,
      body: {
        contentType: 'HTML',
        content: verbiage ? verbiage.replace(/\n/g, '<br/>') : '',
      },
      toRecipients: recipients.map(email => ({
        emailAddress: { address: email },
      })),
      attachments: [{
        '@odata.type': '#microsoft.graph.fileAttachment',
        name: `contract-${quoteNumber}.html`,
        contentType: 'text/html',
        contentBytes: base64Html,
      }],
    };

    const sendRes = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message }),
    });

    if (!sendRes.ok) {
      const error = await sendRes.text();
      return Response.json({ error: 'Failed to send email', details: error }, { status: 500 });
    }

    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});