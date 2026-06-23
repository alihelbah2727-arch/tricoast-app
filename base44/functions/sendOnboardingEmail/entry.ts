import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

// Sends onboarding email content to all admins so they can forward to the subcontractor.
// Direct external sending requires a verified Resend domain — use this as a relay to admins instead.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { to, subject, body, subcontractor_name } = await req.json();

    if (!to || !subject || !body) {
      return Response.json({ error: 'Missing required fields: to, subject, body' }, { status: 400 });
    }

    // Send to all admins as a relay (platform only allows sending to app users)
    const admins = await base44.asServiceRole.entities.User.filter({ role: 'admin' });

    const relaySubject = `[ACTION REQUIRED] Forward to ${subcontractor_name || to}: ${subject}`;
    const relayBody = `
      <div style="font-family:sans-serif;max-width:680px;margin:0 auto;">
        <div style="background:#f59e0b;color:white;padding:12px 20px;border-radius:8px 8px 0 0;">
          <strong>📧 Subcontractor Onboarding Email — Please Forward</strong>
        </div>
        <div style="border:1px solid #fcd34d;border-top:none;padding:20px;border-radius:0 0 8px 8px;background:#fffbeb;">
          <p style="margin:0 0 8px;font-size:14px;color:#92400e;">
            <strong>Initiated by:</strong> ${user.full_name || user.email}<br/>
            <strong>Forward to:</strong> <a href="mailto:${to}">${to}</a><br/>
            <strong>Subject to use:</strong> ${subject}
          </p>
          <hr style="border:none;border-top:1px solid #fcd34d;margin:16px 0;"/>
          <p style="margin:0 0 8px;font-size:13px;color:#92400e;"><strong>Email body to forward:</strong></p>
          <div style="background:white;border:1px solid #e5e7eb;border-radius:6px;padding:16px;">
            ${body}
          </div>
        </div>
      </div>
    `;

    for (const admin of admins) {
      if (!admin.email) continue;
      await base44.asServiceRole.integrations.Core.SendEmail({
        to: admin.email,
        subject: relaySubject,
        body: relayBody,
        from_name: 'Tri Coast OS',
      });
    }

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'general',
      recipients: to,
      subject,
      sent_by_email: user.email,
      status: 'success',
      details: `Onboarding relay sent to ${admins.length} admin(s) to forward to ${to}`,
    });

    return Response.json({ success: true, relayed_to: admins.length });
  } catch (error) {
    console.error('sendOnboardingEmail error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});