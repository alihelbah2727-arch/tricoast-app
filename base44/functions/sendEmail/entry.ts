import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { to, subject, body, attachment_url, attachment_name } = await req.json();

    if (!to || !subject || !body) {
      return Response.json({ error: 'Missing required fields: to, subject, body' }, { status: 400 });
    }

    // Get Outlook OAuth access token from the user's own connected account
    const { accessToken } = await base44.asServiceRole.connectors.getCurrentAppUserConnection('69fe47d47271a0db3c7ddfda');

    // If an attachment URL is provided, fetch and base64-encode it
    let attachmentPayload = undefined;
    if (attachment_url) {
      const fileRes = await fetch(attachment_url);
      const arrayBuffer = await fileRes.arrayBuffer();
      const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));
      attachmentPayload = [{
        '@odata.type': '#microsoft.graph.fileAttachment',
        name: attachment_name || 'attachment',
        contentBytes: base64,
      }];
    }

    const recipients = Array.isArray(to) ? to : [to];

    const message = {
      subject,
      body: {
        contentType: 'HTML',
        content: body,
      },
      toRecipients: recipients.map(email => ({
        emailAddress: { address: email },
      })),
    };

    if (attachmentPayload) {
      message.attachments = attachmentPayload;
    }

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
        type: 'general',
        recipients: Array.isArray(to) ? to.join(', ') : to,
        subject,
        sent_by_email: 'system',
        status: 'failed',
        error_details: errorText,
      });
      return Response.json({ error: 'Failed to send email', details: errorText }, { status: 500 });
    }

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'general',
      recipients: Array.isArray(to) ? to.join(', ') : to,
      subject,
      sent_by_email: 'system',
      status: 'success',
    });

    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});