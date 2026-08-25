import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { quote_id, quote_number, customer_name, customer_address, trade, renovation_type, reviewed_by_email, requested_by_email } = await req.json();

    if (!requested_by_email) {
      return Response.json({ success: true, notified: 0, skipped: 'No requester email provided' });
    }

    const allUsers = await base44.asServiceRole.entities.User.list();
    const schedulingUsers = allUsers.filter(u => u.email?.toLowerCase() === requested_by_email.toLowerCase());
    const eligibleSchedulingUsers = await filterRecipientsByNotificationRule(base44, 'scope_review_approved', schedulingUsers);

    const appUrl = req.headers.get('origin') || 'https://app.base44.com';
    const schedulingUrl = `${appUrl}/scheduling`;

    const emailBody = `
      <div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#333;max-width:600px;margin:0 auto;">
        <div style="background:#1B2A4A;color:white;padding:20px;border-radius:8px 8px 0 0;">
          <h1 style="margin:0;font-size:22px;">✅ Scope Review Approved</h1>
          <p style="margin:5px 0 0;opacity:0.85;">Action required — please proceed with scheduling</p>
        </div>
        <div style="background:#f8f9fa;padding:24px;border:1px solid #e9ecef;border-top:none;">
          <p>A scope review has been approved and is ready for scheduling.</p>
          <table style="width:100%;border-collapse:collapse;background:white;border-radius:6px;overflow:hidden;margin:16px 0;">
            <tr><td style="padding:10px 14px;background:#f0f0f0;font-weight:600;width:40%;">Trade</td><td style="padding:10px 14px;">${trade}</td></tr>
            <tr><td style="padding:10px 14px;background:#f0f0f0;font-weight:600;">Quote Number</td><td style="padding:10px 14px;font-family:monospace;">${quote_number || 'N/A'}</td></tr>
            <tr><td style="padding:10px 14px;background:#f0f0f0;font-weight:600;">Customer</td><td style="padding:10px 14px;">${customer_name || 'N/A'}</td></tr>
            ${customer_address ? `<tr><td style="padding:10px 14px;background:#f0f0f0;font-weight:600;">Address</td><td style="padding:10px 14px;">${customer_address}</td></tr>` : ''}
            ${renovation_type ? `<tr><td style="padding:10px 14px;background:#f0f0f0;font-weight:600;">Renovation Type</td><td style="padding:10px 14px;">${renovation_type}</td></tr>` : ''}
            <tr><td style="padding:10px 14px;background:#f0f0f0;font-weight:600;">Reviewed By</td><td style="padding:10px 14px;">${reviewed_by_email || 'Admin'}</td></tr>
          </table>
          <div style="text-align:center;margin:24px 0;">
            <a href="${schedulingUrl}" style="display:inline-block;padding:12px 28px;background:#F26522;color:white;text-decoration:none;border-radius:8px;font-weight:700;font-size:15px;">
              Go to Scheduling Dashboard
            </a>
          </div>
        </div>
        <div style="background:#1B2A4A;color:white;padding:12px;border-radius:0 0 8px 8px;text-align:center;font-size:12px;">
          <p style="margin:0;">Auto-generated notification from Tri Coast Renovations CRM</p>
        </div>
      </div>
    `;

    await Promise.all(eligibleSchedulingUsers.map(async (u) => {
      await Promise.all([
        base44.asServiceRole.integrations.Core.SendEmail({
          to: u.email,
          subject: `Scope Approved — ${trade} | ${quote_number || ''} ${customer_name || ''}`.trim(),
          body: emailBody,
        }),
        base44.asServiceRole.entities.Notification.create({
          user_email: u.email,
          type: 'scope_approved',
          message: `Scope review approved for ${trade} — ${quote_number || ''} (${customer_name || ''})`,
          quote_id,
          quote_number,
          read: false,
        }),
      ]);
    }));

    return Response.json({ success: true, notified: eligibleSchedulingUsers.length });
  } catch (error) {
    console.error('notifyScopeReviewApproved error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});