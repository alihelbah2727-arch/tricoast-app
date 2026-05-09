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

    const { to, subject, verbiage, contractHtml, quoteNumber } = await req.json();

    if (!to || !contractHtml) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);

    // Upload contract HTML and include as attachment
    const encoder = new TextEncoder();
    const htmlBytes = encoder.encode(contractHtml);
    const base64Html = btoa(String.fromCharCode(...htmlBytes));

    const payload = {
      from: `${FROM_NAME} <${FROM_EMAIL}>`,
      to: recipients,
      subject: subject || `Contract for Signing – ${quoteNumber}`,
      html: verbiage || '',
      attachments: [{
        filename: `contract-${quoteNumber}.html`,
        content: base64Html,
      }],
    };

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

    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});