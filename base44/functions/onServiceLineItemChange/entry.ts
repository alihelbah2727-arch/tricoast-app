import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();

  const body = await req.json();
  const { event, data, old_data } = body;

  // Only care about custom line items
  if (!data?.is_custom) {
    return Response.json({ ok: true, skipped: 'not custom' });
  }

  const newStatus = data?.approval_status;
  const oldStatus = old_data?.approval_status;
  const eventType = event?.type; // 'create' or 'update'

  // For create events: only notify if status is Pending
  // For update events: only notify if status actually changed
  if (eventType === 'update' && newStatus === oldStatus) {
    return Response.json({ ok: true, skipped: 'status unchanged' });
  }
  // For create, only act on Pending status
  if (eventType === 'create' && newStatus !== 'Pending') {
    return Response.json({ ok: true, skipped: 'not pending on create' });
  }

  const quoteId = data.quote_id;
  const lineItemName = data.line_item_name || 'Custom item';

  // Fetch the quote to get number and sales rep email
  const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
  const quote = quotes[0];
  if (!quote) {
    return Response.json({ ok: false, error: 'Quote not found' });
  }

  const quoteNumber = quote.quote_number || quoteId;
  const salesRepEmail = quote.sales_rep_email;

  if (newStatus === 'Pending') {
    // Notify all admins and estimators
    const allUsers = await base44.asServiceRole.entities.User.list('-created_date', 200);
    const targets = allUsers.filter(u => u.role === 'admin' || u.role === 'estimator');

    for (const u of targets) {
      await base44.asServiceRole.entities.Notification.create({
        user_email: u.email,
        quote_id: quoteId,
        quote_number: quoteNumber,
        service_line_item_id: data.id,
        line_item_name: lineItemName,
        type: 'pending_approval',
        message: `Custom item "${lineItemName}" on Quote #${quoteNumber} is awaiting your approval.`,
        read: false,
      });
    }
  } else if (newStatus === 'Approved' || newStatus === 'Rejected') {
    // Log the action
    await base44.asServiceRole.entities.QuoteActivityLog.create({
      quote_id: quoteId,
      quote_number: quoteNumber,
      actor_email: user?.email || 'system',
      actor_name: user?.full_name || 'System',
      action: newStatus === 'Approved' ? 'custom_item_approved' : 'custom_item_rejected',
      description: `Custom line item "${lineItemName}" was ${newStatus.toLowerCase()}`,
    });

    // Notify the sales rep who owns the quote
    if (salesRepEmail) {
      await base44.asServiceRole.entities.Notification.create({
        user_email: salesRepEmail,
        quote_id: quoteId,
        quote_number: quoteNumber,
        service_line_item_id: data.id,
        line_item_name: lineItemName,
        type: newStatus === 'Approved' ? 'approved' : 'rejected',
        message: `Custom item "${lineItemName}" on Quote #${quoteNumber} has been ${newStatus.toLowerCase()}.`,
        read: false,
      });
    }
  }

  return Response.json({ ok: true });
});