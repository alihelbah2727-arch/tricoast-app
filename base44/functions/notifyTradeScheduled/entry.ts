import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

function formatDate(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
}

function subtractDays(dateStr, days) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { quoteId, trade, startDate } = await req.json();
    if (!quoteId || !trade || !startDate) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    const materialOrderDate = subtractDays(startDate, 3);
    const startDateFormatted = formatDate(startDate);

    // Find all po_orderer and finance/admin users
    const allUsers = await base44.asServiceRole.entities.User.list();
    const poUsers = allUsers.filter(u => u.role === 'po_orderer' || u.role === 'admin');
    const financeUsers = allUsers.filter(u => u.role === 'admin' || u.role === 'finance' || u.role === 'contract_admin');

    const notifications = [];

    // Notify PO orderers — order materials 3 days before (only for Labour)
    if (trade === 'Labour') {
      for (const u of poUsers) {
        notifications.push(
          base44.asServiceRole.entities.Notification.create({
            user_email: u.email,
            quote_id: quoteId,
            quote_number: quote.quote_number,
            type: 'po_message',
            message: `📦 Materials needed for ${quote.customer_name} (${quote.quote_number}). Labour start date: ${startDateFormatted}. Please ensure materials are ordered by ${materialOrderDate} (3 days prior).`,
          })
        );
      }
    }

    // Notify finance — verify 2nd payment (only when Labour is scheduled)
    if (trade === 'Labour') {
      for (const u of financeUsers) {
        notifications.push(
          base44.asServiceRole.entities.Notification.create({
            user_email: u.email,
            quote_id: quoteId,
            quote_number: quote.quote_number,
            type: 'scheduling',
            message: `💳 Finance: Please verify the 2nd payment for ${quote.customer_name} (${quote.quote_number}). Labour is scheduled to start ${startDateFormatted}.`,
          })
        );
      }
    }

    await Promise.all(notifications);

    // Notify the assigned contractor for this trade via email
    const assignedContractorName = quote.trade_contractors?.[trade];
    if (assignedContractorName) {
      try {
        await base44.functions.invoke('notifyContractorJobAssigned', {
          quoteId,
          trade,
          startDate,
          contractorName: assignedContractorName,
        });
      } catch (err) {
        console.error('Failed to notify contractor:', err.message);
        // Non-fatal — don't fail the whole request
      }
    }

    return Response.json({ success: true, notified: notifications.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});