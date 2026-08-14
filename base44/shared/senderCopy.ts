// Shared helper — sends the triggering user a dedicated, primary-copy email of
// anything they just sent from noreply@tricoast-os.com. Resend always delivers
// a "To" recipient, so this guarantees the sender receives a copy in their
// inbox regardless of how their provider treats CC'd copies of noreply mail.
// Non-fatal: failures are logged only and never affect the customer send.

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

export async function sendSenderSentCopy(opts: {
  senderEmail?: string | null;
  subject?: string;
  html?: string;
  sentTo?: string; // human-readable original recipient(s) for the header line
}): Promise<void> {
  const { senderEmail, subject, html, sentTo } = opts;
  if (!senderEmail || !RESEND_API_KEY || !subject || !html) return;

  try {
    const headerLine = sentTo
      ? `You sent the following email to ${sentTo}. A copy is saved here for your records.`
      : 'You sent the following email. A copy is saved here for your records.';

    const payload = {
      from: 'Tri Coast Renovations <noreply@tricoast-os.com>',
      to: [senderEmail],
      subject: `[Sent] ${subject}`,
      html: `<!DOCTYPE html><html><head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:14px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
  <div style="margin-bottom:16px;padding-bottom:12px;border-bottom:1px solid #eee;font-size:12px;color:#666;">${headerLine}</div>
  ${html}
</body></html>`,
    };

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      console.error('[senderCopy] failed:', await res.text());
    }
  } catch (err) {
    console.error('[senderCopy] error:', err?.message || err);
  }
}