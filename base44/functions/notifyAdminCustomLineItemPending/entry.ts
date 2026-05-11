import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    const { event, data } = await req.json();

    if (!data || !data.is_custom || data.approval_status !== 'Pending') {
      return Response.json({ message: 'Not a pending custom line item' });
    }

    // Fetch the quote details
    const quote = await base44.entities.Quote.filter({ id: data.quote_id }).then(r => r[0]);
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    // Log the activity
    await base44.asServiceRole.entities.QuoteActivityLog.create({
      quote_id: data.quote_id,
      quote_number: quote.quote_number,
      actor_email: user?.email || 'system',
      actor_name: user?.full_name || 'System',
      action: 'custom_item_pending',
      description: `Custom line item "${data.line_item_name}" submitted for approval`,
    });

    // Get all admin users
    const adminUsers = await base44.asServiceRole.entities.User.filter({ role: 'admin' });
    const adminEmails = adminUsers.map(u => u.email).filter(Boolean);

    if (adminEmails.length === 0) {
      return Response.json({ message: 'No admin emails found' });
    }

    // Send email notification
    const subject = `Custom Line Item Pending Approval – ${quote.quote_number}`;
    const body = `
A custom line item has been added to a quote and is pending your approval.

Quote Details:
- Quote Number: ${quote.quote_number}
- Customer: ${quote.customer_name}
- Renovation Type: ${quote.renovation_type || 'N/A'}

Line Item:
- ${data.line_item_name}
${data.description ? `- Description: ${data.description}` : ''}

Please log in to review and approve or reject this item.
    `;

    await base44.integrations.Core.SendEmail({
      to: adminEmails.join(', '),
      subject,
      body
    });

    return Response.json({ success: true, notified: adminEmails.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});