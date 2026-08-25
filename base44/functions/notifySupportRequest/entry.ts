import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const { message, user_name, user_email, type, category, conversation_id } = body;

    if (!message) {
      return Response.json({ error: 'Message is required' }, { status: 400 });
    }

    // Save ticket to database using service role
    const ticketData = {
      reporter_name: user_name || 'Unknown',
      reporter_email: user_email || '',
      type: type || 'direct',
      category: category || (type === 'bug' ? 'bug' : 'general'),
      message,
      status: 'open',
    };
    if (conversation_id) ticketData.conversation_id = conversation_id;
    await base44.asServiceRole.entities.SupportTicket.create(ticketData);

    const CATEGORY_LABELS = {
      bug: '🐛 Bug Report',
      operations: '⚙️ Operations & Scheduling',
      sales: '📋 Quote & Sales',
      finance: '💰 Finance & Commission',
      hr: '👥 Onboarding & HR',
      general: '📬 General Support',
    };

    const categoryLabel = CATEGORY_LABELS[category] || CATEGORY_LABELS.general;

    const subject = `[${categoryLabel}] Support Ticket from ${user_name || user_email}`;

    const bodyHtml = `
      <p><strong>A support ticket was submitted by ${user_name || 'a user'} (${user_email}):</strong></p>
      <p><strong>Category:</strong> ${categoryLabel}</p>
      <blockquote style="border-left: 4px solid #e5e7eb; padding-left: 12px; color: #374151;">
        ${message.replace(/\n/g, '<br/>')}
      </blockquote>
      <p>Please log into the app to follow up.</p>
    `;

    // Send in-app notifications to all admins
    const admins = await base44.asServiceRole.entities.User.filter({ role: 'admin' });
    const eligibleAdmins = await filterRecipientsByNotificationRule(base44, 'support_request', admins);
    await Promise.all(eligibleAdmins.map(admin =>
      base44.asServiceRole.entities.Notification.create({
        user_email: admin.email,
        type: 'support',
        message: `Support ticket from ${user_name || user_email} [${categoryLabel}]: ${message.substring(0, 120)}${message.length > 120 ? '...' : ''}`,
        read: false,
      })
    ));

    // Try to email admins — may fail in sandbox; non-blocking
    const emailTargets = [...eligibleAdmins.map(a => a.email).filter(Boolean), 'techsupport@tricoastrenos.com'];
    await Promise.allSettled(emailTargets.map(to =>
      base44.asServiceRole.integrations.Core.SendEmail({ to, subject, body: bodyHtml })
    ));

    return Response.json({ success: true, notified: eligibleAdmins.length });
  } catch (error) {
    console.error('notifySupportRequest error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});