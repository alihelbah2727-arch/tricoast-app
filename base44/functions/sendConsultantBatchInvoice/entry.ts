import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { getBillingWindowStatus } from '../../shared/consultantBillingWindow.ts';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Pay-week billing window: consultants may only bill on/before Monday of a pay week
    const billingWindow = await getBillingWindowStatus(base44);
    if (!billingWindow.allowed) {
      return Response.json({ error: billingWindow.reason, billing_closed: true }, { status: 403 });
    }

    const { items } = await req.json();
    if (!Array.isArray(items) || items.length === 0) {
      return Response.json({ error: 'No items provided' }, { status: 400 });
    }

    const paymentLabels = { 1: 'P1 — Deposit (40%)', 2: 'P2 — At Start (40%)', 3: 'P3 — Final (20%)' };
    const formatCurrency = (v) => `$${(v || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    // Fetch all reports and quotes, validate each item
    const lineItems = [];
    for (const item of items) {
      const num = Number(item.payment_num);
      const reportId = item.report_id;
      if (!reportId || ![1, 2, 3].includes(num)) continue;

      const report = await base44.asServiceRole.entities.QuoteReport.get(reportId);
      if (!report) continue;

      const quotes = await base44.asServiceRole.entities.Quote.filter({ id: report.quote_id });
      const quote = quotes[0];
      if (!quote) continue;

      // Only the assigned consultant can bill their own jobs
      if (quote.sales_rep_email && user.email && quote.sales_rep_email.toLowerCase() !== user.email.toLowerCase()) {
        return Response.json({ error: `You can only bill for your own jobs (Quote ${quote.quote_number})` }, { status: 403 });
      }

      // Payment must be verified
      if (!report[`payment_${num}_verified`]) continue;

      // Skip already billed
      if (report[`commission_billed_${num}`]) continue;

      const commissionAmount = report[`commission_paid_${num}`] || 0;
      lineItems.push({
        report_id: reportId,
        payment_num: num,
        quote,
        report,
        commissionAmount,
        quoteNumber: quote.quote_number || 'N/A',
        customerName: quote.customer_name || 'N/A',
        paymentLabel: paymentLabels[num],
        paymentDate: report[`payment_${num}_date`] || new Date().toLocaleDateString('en-CA'),
      });
    }

    if (lineItems.length === 0) {
      return Response.json({ error: 'No billable items found (payments must be verified and not yet billed)' }, { status: 400 });
    }

    const consultantName = lineItems[0].quote.sales_rep_name || user.full_name || user.email;
    const consultantEmail = lineItems[0].quote.sales_rep_email || user.email;
    const gstNumber = user.gst_number || '';
    const grandTotal = lineItems.reduce((s, li) => s + li.commissionAmount, 0);
    const jobCount = new Set(lineItems.map(li => li.quoteNumber)).size;

    // Office recipients: finance + admin roles
    const allUsers = await base44.asServiceRole.entities.User.list();
    const officeEmails = allUsers
      .filter(u => (u.role === 'finance' || u.role === 'admin') && u.email)
      .map(u => u.email);
    const emailRecipients = officeEmails.length > 0 ? officeEmails : ['techadmin@tricoastrenos.com'];

    const today = new Date().toLocaleDateString('en-CA');
    const subject = `Commission Invoice — ${consultantName} — ${today} — ${lineItems.length} item(s)`;

    const rowsHtml = lineItems.map((li, i) => `
      <tr>
        <td style="padding:8px 12px; border-bottom:1px solid #e5e7eb; text-align:center;">${i + 1}</td>
        <td style="padding:8px 12px; border-bottom:1px solid #e5e7eb; font-family:monospace;">${li.quoteNumber}</td>
        <td style="padding:8px 12px; border-bottom:1px solid #e5e7eb;">${li.customerName}</td>
        <td style="padding:8px 12px; border-bottom:1px solid #e5e7eb;">${li.paymentLabel}</td>
        <td style="padding:8px 12px; border-bottom:1px solid #e5e7eb;">${li.paymentDate}</td>
        <td style="padding:8px 12px; border-bottom:1px solid #e5e7eb; text-align:right; font-weight:700; color:#16a34a;">${formatCurrency(li.commissionAmount)}</td>
      </tr>`).join('');

    const body = `<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 700px;">
      <h2 style="color:#1e3a5f;">Commission Invoice Request — Batch</h2>
      <p>The following consultant has submitted a batch commission invoice for ${lineItems.length} payment(s) across ${jobCount} job(s):</p>
      <table style="width:100%; border-collapse:collapse; margin:16px 0; font-size:13px;">
        <tr style="background:#f8f9fa;">
          <td style="padding:8px 12px; font-weight:600;">Consultant</td>
          <td style="padding:8px 12px;">${consultantName} (${consultantEmail})</td>
        </tr>
        <tr>
          <td style="padding:8px 12px; font-weight:600;">Invoice Date</td>
          <td style="padding:8px 12px;">${today}</td>
        </tr>
        <tr>
          <td style="padding:8px 12px; font-weight:600;">Items</td>
          <td style="padding:8px 12px;">${lineItems.length} payment(s) · ${jobCount} job(s)</td>
        </tr>
        ${gstNumber ? `<tr><td style="padding:8px 12px; font-weight:600;">GST / Tax Number</td><td style="padding:8px 12px;">${gstNumber}</td></tr>` : ''}
      </table>
      <table style="width:100%; border-collapse:collapse; margin:16px 0; font-size:13px; border:1px solid #e5e7eb;">
        <thead>
          <tr style="background:#1e3a5f; color:#fff;">
            <th style="padding:8px 12px; text-align:center;">#</th>
            <th style="padding:8px 12px; text-align:left;">Quote #</th>
            <th style="padding:8px 12px; text-align:left;">Customer</th>
            <th style="padding:8px 12px; text-align:left;">Milestone</th>
            <th style="padding:8px 12px; text-align:left;">Verified</th>
            <th style="padding:8px 12px; text-align:right;">Commission</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot>
          <tr style="background:#f0fdf4;">
            <td colspan="5" style="padding:10px 12px; font-weight:700; text-align:right;">Grand Total</td>
            <td style="padding:10px 12px; font-weight:800; font-size:15px; color:#16a34a; text-align:right;">${formatCurrency(grandTotal)}</td>
          </tr>
        </tfoot>
      </table>
      <p style="margin-top:16px; color:#64748b; font-size:12px;">This batch invoice was submitted by ${consultantName} via the Tri Coast OS Commission Tracker.</p>
    </div>`;

    // Send ONE email to each office recipient + a copy to the consultant
    const sendPromises = emailRecipients.map(to =>
      base44.asServiceRole.integrations.Core.SendEmail({
        from_name: `${consultantName} (Tri Coast OS)`,
        to,
        subject,
        body,
      }).catch(e => console.error('Invoice email send error for', to, e.message))
    );
    sendPromises.push(base44.asServiceRole.integrations.Core.SendEmail({
      from_name: 'Tri Coast OS',
      to: consultantEmail,
      subject: `[Copy] ${subject}`,
      body: `<p>This is a copy of the batch commission invoice you submitted to the office.</p>${body}`,
    }).catch(e => console.error('Consultant copy error:', e.message)));
    await Promise.all(sendPromises);

    // Mark all items as billed
    for (const li of lineItems) {
      await base44.asServiceRole.entities.QuoteReport.update(li.report_id, {
        [`commission_billed_${li.payment_num}`]: true,
        [`commission_billed_${li.payment_num}_date`]: new Date().toISOString(),
      });
    }

    // Log the email (one entry for the batch)
    await base44.asServiceRole.entities.EmailLog.create({
      type: 'payment_verification',
      recipient_email: emailRecipients.join(', '),
      subject,
      sent_by_email: consultantEmail,
      status: 'success',
      details: `Consultant ${consultantName} submitted a batch commission invoice with ${lineItems.length} item(s) totaling ${formatCurrency(grandTotal)}.`,
    });

    // One in-app notification to office
    await Promise.all(emailRecipients.map(to =>
      base44.asServiceRole.entities.Notification.create({
        user_email: to,
        type: 'scheduling',
        message: `${consultantName} submitted a batch commission invoice — ${lineItems.length} item(s), total ${formatCurrency(grandTotal)}.`,
        read: false,
      }).catch(e => console.error('Notification create error:', e.message))
    ));

    return Response.json({
      success: true,
      message: `Batch invoice sent for ${lineItems.length} item(s)`,
      item_count: lineItems.length,
      grand_total: grandTotal,
      recipients: emailRecipients,
    });
  } catch (error) {
    console.error('sendConsultantBatchInvoice error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}