import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const { message, user_name, user_email, type } = body; // type: 'bug' | 'direct'

    // Save ticket to database
    await base44.asServiceRole.entities.SupportTicket.create({
      reporter_name: user_name || 'Unknown',
      reporter_email: user_email || '',
      type: type || 'direct',
      message,
      status: 'open',
    });

    // Get all admin users
    const allUsers = await base44.asServiceRole.entities.User.list();
    const admins = allUsers.filter(u => u.role === 'admin');

    if (admins.length === 0) {
      return Response.json({ message: 'No admins found' }, { status: 200 });
    }

    const subject = type === 'bug'
      ? `🐛 Bug Report from ${user_name || user_email}`
      : `📬 Support Request from ${user_name || user_email}`;

    const bodyHtml = `
      <p><strong>${type === 'bug' ? 'A bug report' : 'A direct support request'} was submitted by ${user_name || 'a user'} (${user_email}):</strong></p>
      <blockquote style="border-left: 4px solid #e5e7eb; padding-left: 12px; color: #374151;">
        ${message.replace(/\n/g, '<br/>')}
      </blockquote>
      <p>Please log into the app to follow up.</p>
    `;

    for (const admin of admins) {
      await base44.asServiceRole.integrations.Core.SendEmail({
        to: admin.email,
        subject,
        body: bodyHtml,
      });
    }

    return Response.json({ success: true, notified: admins.length });
  } catch (error) {
    console.error('notifySupportRequest error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});