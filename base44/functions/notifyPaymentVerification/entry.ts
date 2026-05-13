import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  const { event, data } = await req.json();
  const quoteReportId = data?.id || event?.entity_id;

  if (!quoteReportId) {
    return Response.json({ error: 'Missing quoteReportId' }, { status: 400 });
  }

  // Fetch the quote report
  const reports = await base44.asServiceRole.entities.QuoteReport.filter({ id: quoteReportId });
  const report = reports[0];
  if (!report) {
    return Response.json({ error: 'QuoteReport not found' }, { status: 404 });
  }

  // Fetch the associated quote
  const quotes = await base44.asServiceRole.entities.Quote.filter({ id: report.quote_id });
  const quote = quotes[0];
  if (!quote) {
    return Response.json({ error: 'Quote not found' }, { status: 404 });
  }

  const quoteNumber = quote.quote_number || 'N/A';
  const customerName = quote.customer_name || 'N/A';
  const paymentAmount = report.payment_1_amount || 0;

  // Fetch all users with Scheduling or PO Orderer roles
  const allUsers = await base44.asServiceRole.entities.User.list();
  const targetUsers = allUsers.filter(u =>
    u.role === 'scheduling' || u.role === 'po_orderer' || u.role === 'admin' || u.role === 'finance'
  );

  if (targetUsers.length === 0) {
    return Response.json({ message: 'No target users found', notified: 0 });
  }

  const message = `Initial payment of $${paymentAmount.toFixed(2)} has been verified for Quote ${quoteNumber} — ${customerName}. Please proceed with your next steps.`;
  const subject = `Payment Verified: Quote ${quoteNumber} — ${customerName}`;

  const notifyPromises = targetUsers.map(async (user) => {
    // In-app notification
    await base44.asServiceRole.entities.Notification.create({
      user_email: user.email,
      quote_id: report.quote_id,
      quote_number: quoteNumber,
      type: 'scheduling',
      message,
      read: false,
    });

    // Email notification
    await base44.asServiceRole.integrations.Core.SendEmail({
      from_name: 'Tri Coast Renovations',
      to: user.email,
      subject,
      body: `<p>Hi ${user.full_name || user.email},</p>
<p>${message}</p>
<p>Please log into the system to view the full project details.</p>
<br/>
<p>— Tri Coast Renovations</p>`,
    });
  });

  await Promise.all(notifyPromises);

  return Response.json({ success: true, notified: targetUsers.length });
});