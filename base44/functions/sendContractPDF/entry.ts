import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

async function sendViaResend({ recipients, subject, verbiage, fromName, replyTo }) {
  const validRecipients = (Array.isArray(recipients) ? recipients : [recipients]).filter(Boolean);

  const emailHtml = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:15px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
  <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="Tri Coast Renovations" style="height:50px;margin-bottom:24px;"/>
  <div>${verbiage || ''}</div>
  <hr style="border:none;border-top:1px solid #eee;margin:32px 0;"/>
  <p style="font-size:12px;color:#999;">Tri Coast Renovations &bull; 1-888-510-RENO (7366)</p>
</body>
</html>`;

  const payload = {
    from: `${fromName || 'Tri Coast Renovations'} <noreply@tricoast-os.com>`,
    to: validRecipients,
    reply_to: replyTo,
    subject,
    html: emailHtml,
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

    const { to, subject, verbiage, quoteNumber, quote_id, customer_name } = await req.json();

    const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
    if (!recipients.length) return Response.json({ error: 'No recipients provided' }, { status: 400 });

    const emailSubject = subject || `Contract for Signing – ${quoteNumber}`;
    const displayName = user.full_name
      ? user.full_name.replace(/[._]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim()
      : 'Tri Coast Renovations';
    await sendViaResend({ recipients, subject: emailSubject, verbiage, fromName: displayName, replyTo: user.email });

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'contract',
      quote_id: quote_id || '',
      quote_number: quoteNumber || '',
      customer_name: customer_name || '',
      recipients: recipients.join(', '),
      subject: emailSubject,
      sent_by_email: user.email,
      status: 'success',
    });

    // Reset engagement tracking so only views from this latest send are counted,
    // and stamp last_sent_at so the Sent tab sorts by most-recent send date
    if (quote_id) {
      try {
        await base44.asServiceRole.entities.QuoteView.deleteMany({ quote_id });
        await base44.asServiceRole.entities.Quote.update(quote_id, { last_sent_at: new Date().toISOString() });
      } catch (_) {}
    }

    return Response.json({ success: true, via: 'resend' });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});