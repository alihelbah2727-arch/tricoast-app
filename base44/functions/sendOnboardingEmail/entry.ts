import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { buildSenderCc } from '../../shared/ccHelpers.ts';
import { normalizeEmail } from '../../shared/normalizeEmail.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { to, subject, body, subcontractor_name } = await req.json();

    if (!to || !subject || !body) {
      return Response.json({ error: 'Missing required fields: to, subject, body' }, { status: 400 });
    }

    const resendKey = Deno.env.get('RESEND_API_KEY');
    if (!resendKey) return Response.json({ error: 'RESEND_API_KEY not configured' }, { status: 500 });

    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${user.full_name || 'Tri Coast Renovations'} <noreply@tricoast-os.com>`,
        to: [normalizeEmail(to)],
        cc: buildSenderCc(user.email, [to]),
        reply_to: buildReplyTo('on', '', user.email) || user.email,
        subject,
        html: body,
      }),
    });

    const resendData = await resendRes.json();

    if (!resendRes.ok) {
      console.error('Resend error:', JSON.stringify(resendData));
      return Response.json({ error: resendData.message || 'Failed to send email' }, { status: 500 });
    }

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'general',
      recipients: to,
      subject,
      sent_by_email: user.email,
      status: 'success',
      details: `Onboarding email sent directly to ${subcontractor_name || to}`,
    });

    return Response.json({ success: true, id: resendData.id });
  } catch (error) {
    console.error('sendOnboardingEmail error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});