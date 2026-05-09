import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const FROM_EMAIL = 'no-reply@tricoast-os.com';
const FROM_NAME = 'Tri Coast Renovations';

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

    const payload = {
      from: `${FROM_NAME} <${FROM_EMAIL}>`,
      to: recipients.filter(Boolean),
      subject,
      html: body,
    };

    if (attachment_url) {
      const fileRes = await fetch(attachment_url);
      const arrayBuffer = await fileRes.arrayBuffer();
      const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));
      payload.attachments = [{
        filename: attachment_name || 'attachment.html',
        content: base64,
      }];
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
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