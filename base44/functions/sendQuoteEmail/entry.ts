import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { recipients, subject, body, attachment_url, attachment_name } = await req.json();

    if (!recipients || !Array.isArray(recipients) || recipients.length === 0) {
      return Response.json({ error: 'No recipients provided' }, { status: 400 });
    }

    const { accessToken } = await base44.asServiceRole.connectors.getCurrentAppUserConnection('69fe47d47271a0db3c7ddfda');

    let attachments = undefined;
    if (attachment_url) {
      const fileRes = await fetch(attachment_url);
      const arrayBuffer = await fileRes.arrayBuffer();
      const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));
      attachments = [{
        '@odata.type': '#microsoft.graph.fileAttachment',
        name: attachment_name || 'attachment.html',
        contentBytes: base64,
      }];
    }

    const message = {
      subject,
      body: { contentType: 'HTML', content: body },
      toRecipients: recipients.filter(Boolean).map(email => ({ emailAddress: { address: email } })),
    };

    if (attachments) message.attachments = attachments;

    const res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message }),
    });

    if (!res.ok) {
      const error = await res.text();
      return Response.json({ error: 'Failed to send email', details: error }, { status: 500 });
    }

    return Response.json({ success: true, message: `Email sent to ${recipients.length} recipient(s)` });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});