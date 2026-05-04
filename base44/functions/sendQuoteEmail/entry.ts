import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { recipients, subject, body } = await req.json();

    if (!recipients || !Array.isArray(recipients) || recipients.length === 0) {
      return Response.json({ error: 'No recipients provided' }, { status: 400 });
    }

    // Use Resend API if available, or use Base44's email with a workaround
    // For now, we'll use Deno's built-in fetch to call a third-party email service
    // If you have a Resend integration, use that. Otherwise, configure an email service.

    // Option 1: Using a generic SMTP or HTTP-based email service
    // You'll need to set SMTP_SERVICE_URL environment variable or use Resend

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    
    if (!RESEND_API_KEY) {
      return Response.json(
        { error: 'Email service not configured. Please set RESEND_API_KEY.' },
        { status: 500 }
      );
    }

    // Send via Resend
    for (const recipient of recipients) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${RESEND_API_KEY}`,
        },
        body: JSON.stringify({
          from: 'Tricoast-OS <tricoastos@tricoastrenos.com>',
          to: recipient,
          subject,
          html: body,
        }),
      });

      if (!response.ok) {
        const error = await response.text();
        return Response.json(
          { error: `Failed to send email to ${recipient}`, details: error },
          { status: 500 }
        );
      }
    }

    return Response.json({ success: true, message: `Email sent to ${recipients.length} recipient(s)` });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});