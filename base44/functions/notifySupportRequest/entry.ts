import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const { message, user_name, user_email, type, category } = body;

    if (!message) {
      return Response.json({ error: 'Message is required' }, { status: 400 });
    }

    // Save ticket to database using service role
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

    // Send to all admin users in the app using service role
    const allUsers = await base44.asServiceRole.entities.User.list();
    const adminUsers = allUsers.filter(u => u.role === 'admin' && u.email);
    
    if (adminUsers.length > 0) {
      await Promise.all(adminUsers.map(u =>
        base44.asServiceRole.integrations.Core.SendEmail({ 
          to: u.email, 
          subject, 
          body: bodyHtml 
        })
      ));
    }

    return Response.json({ success: true, notified: adminUsers.length });
  } catch (error) {
    console.error('notifySupportRequest error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});