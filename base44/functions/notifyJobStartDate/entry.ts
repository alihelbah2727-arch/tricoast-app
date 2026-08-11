import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

function formatDate(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
}

function subtractDays(dateStr, days) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { quoteId, startDate } = await req.json();
    if (!quoteId || !startDate) {
      return Response.json({ error: 'Missing quoteId or startDate' }, { status: 400 });
    }

    const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    const startDateFormatted = formatDate(startDate);
    const materialOrderDate = subtractDays(startDate, 2);

    const allUsers = await base44.asServiceRole.entities.User.list();
    const recipients = allUsers.filter(u => u.role === 'po_orderer' || u.role === 'admin');

    if (recipients.length === 0) {
      return Response.json({ success: true, message: 'No purchasing recipients configured.', notified: 0 });
    }

    const message = `📅 Job start date set for ${quote.customer_name || '—'} (${quote.quote_number || quoteId}): ${startDateFormatted}. Please ensure all materials are ordered by ${materialOrderDate} (2 days prior).`;

    await Promise.all(recipients.map(u =>
      base44.asServiceRole.entities.Notification.create({
        user_email: u.email,
        quote_id: quoteId,
        quote_number: quote.quote_number,
        type: 'po_message',
        message,
        read: false,
      })
    ));

    return Response.json({
      success: true,
      message: `Purchasing notified of job start date (${startDateFormatted}) — ${recipients.length} recipient(s).`,
      notified: recipients.length,
    });
  } catch (error) {
    console.error('notifyJobStartDate error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}