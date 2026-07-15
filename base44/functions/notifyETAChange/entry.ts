import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const isAuthenticated = await base44.auth.isAuthenticated();
    if (!isAuthenticated) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { event, data, old_data } = body;

    const newEta = data?.eta;
    const oldEta = old_data?.eta;

    // Only proceed if eta actually changed and there was a previous eta set
    if (!newEta || !oldEta || newEta === oldEta) {
      return Response.json({ skipped: true, reason: 'No meaningful ETA change' });
    }

    const { reason } = data;
    const materialName = data?.material || 'Unknown material';
    const quoteId = data?.quote_id;

    // Get quote details for context
    let quoteContext = '';
    if (quoteId) {
      const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
      const quote = quotes[0];
      if (quote) {
        quoteContext = ` for quote ${quote.quote_number} (${quote.customer_name})`;
      }
    }

    const formatDate = (d) => {
      try {
        return new Date(d + 'T12:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
      } catch { return d; }
    };

    const oldFormatted = formatDate(oldEta);
    const newFormatted = formatDate(newEta);

    const reasonText = reason ? ` Reason: "${reason}".` : ' No reason provided.';

    const message = `📦 Online order ETA changed for "${materialName}"${quoteContext}. Previous ETA: ${oldFormatted} → New ETA: ${newFormatted}.${reasonText}`;

    // Notify all scheduling and admin users
    const allUsers = await base44.asServiceRole.entities.User.list();
    const schedulingUsers = allUsers.filter(u => u.role === 'scheduling' || u.role === 'admin');

    const notifications = schedulingUsers.map(u =>
      base44.asServiceRole.entities.Notification.create({
        user_email: u.email,
        quote_id: quoteId || null,
        type: 'eta_change',
        message,
      })
    );

    await Promise.all(notifications);

    console.log(`ETA change notified: ${message}, recipients: ${schedulingUsers.length}`);
    return Response.json({ success: true, notified: schedulingUsers.length });
  } catch (error) {
    console.error('notifyETAChange error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});