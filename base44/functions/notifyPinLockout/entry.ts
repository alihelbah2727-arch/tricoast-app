import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { user_email, user_name, user_role, failed_attempts, locked_until } = await req.json();

    if (!user_email) {
      return Response.json({ error: 'user_email is required' }, { status: 400 });
    }

    // Get all admin users
    const allUsers = await base44.asServiceRole.entities.User.list();
    const adminRecipients = allUsers.filter(u => u.role === 'admin');
    const eligibleAdmins = await filterRecipientsByNotificationRule(base44, 'pin_lockout', adminRecipients);
    const adminEmails = eligibleAdmins.map(u => u.email).filter(Boolean);

    if (adminEmails.length === 0) {
      return Response.json({ message: 'No admin emails found' });
    }

    const lockedUntilDate = new Date(locked_until);
    const formattedTime = lockedUntilDate.toLocaleString('en-CA', { 
      timeZone: 'America/Toronto',
      month: 'short', 
      day: 'numeric', 
      hour: '2-digit', 
      minute: '2-digit' 
    });

    // Send email notification to each admin
    const subject = `Security Alert: User Locked Out – ${user_email}`;
    const body = `
      <div style="font-family:Inter,sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
        <div style="background:#dc2626;padding:20px 28px;border-radius:8px 8px 0 0;">
          <h2 style="color:white;margin:0;font-size:18px;">🔒 Account Lockout Alert</h2>
          <p style="color:#fecaca;margin:4px 0 0;font-size:13px;">Tri Coast Renovations — Security Notification</p>
        </div>
        <div style="background:white;padding:24px 28px;border:1px solid #e5e7eb;border-top:none;">
          <p style="margin:0 0 16px;font-size:14px;color:#374151;">A user has been locked out after multiple failed PIN attempts:</p>
          <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;">
            <tr style="background:#f9fafb;"><td style="padding:8px 12px;color:#6b7280;font-weight:600;width:40%;">User Email</td><td style="padding:8px 12px;">${user_email}</td></tr>
            ${user_name ? `<tr><td style="padding:8px 12px;color:#6b7280;font-weight:600;">User Name</td><td style="padding:8px 12px;">${user_name}</td></tr>` : ''}
            ${user_role ? `<tr style="background:#f9fafb;"><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Role</td><td style="padding:8px 12px;"><span style="text-transform:capitalize;">${user_role}</span></td></tr>` : ''}
            <tr><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Failed Attempts</td><td style="padding:8px 12px;font-weight:700;color:#dc2626;">${failed_attempts || '—'}</td></tr>
            <tr style="background:#f9fafb;"><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Locked Until</td><td style="padding:8px 12px;">${formattedTime}</td></tr>
          </table>
          <p style="margin:20px 0 0;font-size:13px;color:#6b7280;">To manually unlock this user, go to <a href="https://tricoast-os.com/role-pin-management" style="color:#ea580c;font-weight:600;text-decoration:none;">Role PIN Management →</a></p>
        </div>
        <div style="background:#f8f9fa;padding:12px 28px;border-radius:0 0 8px 8px;border:1px solid #e5e7eb;border-top:none;font-size:11px;color:#9ca3af;text-align:center;">
          Tri Coast Renovations • Automated Security Alert
        </div>
      </div>
    `;

    await Promise.all(adminEmails.map(email =>
      base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
        to: email,
        subject,
        body,
      })
    ));

    return Response.json({ success: true, notified: adminEmails.length });
  } catch (error) {
    console.error('Pin lockout notification error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});