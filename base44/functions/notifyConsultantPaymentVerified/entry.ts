import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const { event, data } = await req.json();
    const base44 = createClientFromRequest(req);

    const reportId = data?.id || event?.entity_id;
    if (!reportId) {
      return Response.json({ error: 'Missing report id' }, { status: 400 });
    }

    // Fetch the report and quote
    const report = await base44.asServiceRole.entities.QuoteReport.get(reportId);
    if (!report) {
      return Response.json({ error: 'QuoteReport not found' }, { status: 404 });
    }

    const quotes = await base44.asServiceRole.entities.Quote.filter({ id: report.quote_id });
    const quote = quotes[0];
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    // Determine which payment(s) were just verified from the changed fields
    const changedFields = event?.changed_fields || [];
    const paymentsToNotify = [];
    if (changedFields.includes('payment_1_verified') && report.payment_1_verified) {
      paymentsToNotify.push({ num: 1, label: 'Payment 1 (40% deposit)', amount: report.payment_1_amount || 0 });
    }
    if (changedFields.includes('payment_2_verified') && report.payment_2_verified) {
      paymentsToNotify.push({ num: 2, label: 'Payment 2 (40% at start)', amount: report.payment_2_amount || 0 });
    }
    if (changedFields.includes('payment_3_verified') && report.payment_3_verified) {
      paymentsToNotify.push({ num: 3, label: 'Payment 3 (20% final)', amount: report.payment_3_amount || 0 });
    }

    if (paymentsToNotify.length === 0) {
      return Response.json({ success: true, message: 'No newly verified payments' });
    }

    const salesRepEmail = quote.sales_rep_email;
    const salesRepName = quote.sales_rep_name || 'Consultant';
    if (!salesRepEmail) {
      return Response.json({ success: true, message: 'No sales rep email on quote' });
    }

    const quoteNumber = quote.quote_number || 'N/A';
    const customerName = quote.customer_name || 'N/A';
    const formatCurrency = (v) => `$${(v || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const promises = [];

    for (const p of paymentsToNotify) {
      const message = `${p.label} (${formatCurrency(p.amount)}) has been verified for Quote ${quoteNumber} — ${customerName}. You can now bill for the job.`;
      const subject = `Payment ${p.num} Verified — Quote ${quoteNumber} — ${customerName}`;

      // In-app notification
      promises.push(base44.asServiceRole.entities.Notification.create({
        user_email: salesRepEmail,
        quote_id: quote.id,
        quote_number: quoteNumber,
        type: 'scheduling',
        message,
        read: false,
      }));

      // Email to consultant
      promises.push(base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
        to: salesRepEmail,
        subject,
        body: `<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
          <p>Hi ${salesRepName},</p>
          <p>Good news! <strong>${p.label} (${formatCurrency(p.amount)})</strong> has been verified for:</p>
          <p style="margin-left:20px;">
            <strong>Quote:</strong> ${quoteNumber}<br/>
            <strong>Customer:</strong> ${customerName}
          </p>
          <p>You can now <strong>bill for the job</strong> from your Commission Tracker.</p>
          <p style="margin-top:16px;"><a href="https://tricoast-os.base44.app/sales" style="color:#E8632C; text-decoration:none;">Go to Tri Coast OS →</a></p>
          <p style="margin-top:24px;">— Tri Coast Renovations</p>
        </div>`,
      }));

      // Email log
      promises.push(base44.asServiceRole.entities.EmailLog.create({
        type: 'payment_verification',
        recipient_email: salesRepEmail,
        subject,
        quote_id: quote.id,
        quote_number: quoteNumber,
        customer_name: customerName,
        sent_by_email: 'system@tricoast.com',
        status: 'success',
        details: `Consultant notified that ${p.label} was verified — they can now bill for the job.`,
      }));
    }

    await Promise.all(promises);

    return Response.json({ success: true, notified: paymentsToNotify.length, sales_rep: salesRepEmail });
  } catch (error) {
    console.error('notifyConsultantPaymentVerified error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});