import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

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
    const ticket = await base44.asServiceRole.entities.SupportTicket.create(ticketData);
    const ticketUrl = `https://tricoast-os.com/support-tickets?ticket=${ticket.id}`;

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
      <p style="margin:24px 0;">
        <a href="${ticketUrl}" style="display:inline-block;padding:12px 22px;background-color:#f35f20;color:#000000;text-decoration:none;border-radius:10px;font-weight:700;">View Support Ticket</a>
      </p>
      <p>Please log into the app to follow up.</p>
    `;

    // Route support tickets exclusively to the tech support inbox — admins no longer receive these
    await base44.asServiceRole.integrations.Core.SendEmail({
      to: 'techsupport@tricoastrenos.com',
      subject,
      body: bodyHtml,
    });

    return Response.json({ success: true, notified: 1 });
  } catch (error) {
    console.error('notifySupportRequest error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});