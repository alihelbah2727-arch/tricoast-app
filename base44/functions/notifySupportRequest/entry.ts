import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const { message, user_name, user_email, type, category } = body;

    // Save ticket to database
    await base44.asServiceRole.entities.SupportTicket.create({
      reporter_name: user_name || 'Unknown',
      reporter_email: user_email || '',
      type: type || 'direct',
      category: category || (type === 'bug' ? 'bug' : 'general'),
      message,
      status: 'open',
    });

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

    // Route to category-specific recipients
    const CATEGORY_ROUTES = {
      bug: ['techsupport@tricoastrenos.com', 'techadmin@tricoastrenos.com'],
      operations: ['techsupport@tricoastrenos.com', 'techadmin@tricoastrenos.com'],
      sales: ['techsupport@tricoastrenos.com', 'techadmin@tricoastrenos.com'],
      finance: ['techsupport@tricoastrenos.com', 'techadmin@tricoastrenos.com'],
      hr: ['techsupport@tricoastrenos.com', 'techadmin@tricoastrenos.com'],
      general: ['techsupport@tricoastrenos.com', 'techadmin@tricoastrenos.com'],
    };

    const recipients = CATEGORY_ROUTES[category] || CATEGORY_ROUTES.general;
    await Promise.all(recipients.map(to =>
      base44.asServiceRole.integrations.Core.SendEmail({ to, subject, body: bodyHtml })
    ));

    return Response.json({ success: true, notified: 1 });
  } catch (error) {
    console.error('notifySupportRequest error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});