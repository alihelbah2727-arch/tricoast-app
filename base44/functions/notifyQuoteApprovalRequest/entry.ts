import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { quote_id } = await req.json();

    if (!quote_id) {
      return Response.json({ error: 'quote_id is required' }, { status: 400 });
    }

    const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quote_id });
    if (!quotes.length) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }
    const quote = quotes[0];

    // Find all sales managers and admins to notify
    const allUsers = await base44.asServiceRole.entities.User.list();
    const managers = allUsers.filter(u => u.role === 'sales_manager' || u.role === 'admin');

    const subject = `Quote Approval Requested — ${quote.customer_name} (${quote.quote_number || 'N/A'})`;
    const body = `
Hi,

${quote.sales_rep_name || 'A sales consultant'} has submitted a quote for your approval.

Customer: ${quote.customer_name}
Quote #: ${quote.quote_number || 'N/A'}
Renovation Type: ${quote.renovation_type || 'N/A'}
Region: ${quote.region || 'N/A'}
Total: $${(quote.total || 0).toLocaleString('en-CA', { minimumFractionDigits: 2 })}
Submitted by: ${quote.sales_rep_name || 'N/A'} (${quote.sales_rep_email || 'N/A'})

Please log in to the Sales Manager Dashboard to review and approve or reject this quote.

This is an automated notification.
    `.trim();

    let notified = 0;
    for (const manager of managers) {
      if (!manager.email) continue;
      await base44.asServiceRole.integrations.Core.SendEmail({
        to: manager.email,
        subject,
        body,
      });
      notified++;
    }

    return Response.json({ success: true, notified });
  } catch (error) {
    console.error('notifyQuoteApprovalRequest error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});