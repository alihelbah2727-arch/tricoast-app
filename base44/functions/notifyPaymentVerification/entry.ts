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
  const customerEmail = quote.customer_email || null;
  const paymentAmount = report.payment_1_amount || 0;

  // Fetch internal users to notify
  const allUsers = await base44.asServiceRole.entities.User.list();
  const targetUsers = allUsers.filter(u =>
    u.role === 'scheduling' || u.role === 'po_orderer' || u.role === 'admin' || u.role === 'finance'
  );

  // Fetch HD executive emails from AppSettings
  const execSettings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'payment_notification_emails' });
  let execEmails = [];
  if (execSettings.length > 0) {
    try { execEmails = JSON.parse(execSettings[0].value); } catch { execEmails = []; }
  }

  const message = `Initial payment of $${paymentAmount.toFixed(2)} has been verified for Quote ${quoteNumber} — ${customerName}. Please proceed with your next steps.`;
  const subject = `Payment Verified: Quote ${quoteNumber} — ${customerName}`;

  const promises = [];

  // Notify internal users (in-app + email)
  for (const user of targetUsers) {
    promises.push(base44.asServiceRole.entities.Notification.create({
      user_email: user.email,
      quote_id: report.quote_id,
      quote_number: quoteNumber,
      type: 'scheduling',
      message,
      read: false,
    }));
    promises.push(base44.asServiceRole.integrations.Core.SendEmail({
      from_name: 'Tri Coast Renovations',
      to: user.email,
      subject,
      body: `<p>Hi ${user.full_name || user.email},</p><p>${message}</p><p>Please log into the system to view the full project details.</p><br/><p>— Tri Coast Renovations</p>`,
    }));
  }

  // Email the customer
  if (customerEmail) {
    promises.push(base44.asServiceRole.integrations.Core.SendEmail({
      from_name: 'Tri Coast Renovations',
      to: customerEmail,
      subject: `Payment Confirmation: Quote ${quoteNumber}`,
      body: `<p>Hi ${customerName},</p><p>We have received and confirmed your initial payment of <strong>$${paymentAmount.toFixed(2)}</strong> for Quote ${quoteNumber}. Our team will be in touch shortly with next steps.</p><p>Thank you for choosing Tri Coast Renovations!</p><br/><p>— Tri Coast Renovations</p>`,
    }));
  }

  // Email Home Depot executives
  for (const email of execEmails) {
    promises.push(base44.asServiceRole.integrations.Core.SendEmail({
      from_name: 'Tri Coast Renovations',
      to: email,
      subject,
      body: `<p>Hi,</p><p>${message}</p><br/><p>— Tri Coast Renovations</p>`,
    }));
  }

  await Promise.all(promises);

  return Response.json({ success: true, notified: targetUsers.length, customer_notified: !!customerEmail, executives_notified: execEmails.length });
});