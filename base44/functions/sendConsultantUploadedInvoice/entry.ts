import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { getBillingWindowStatus } from '../../shared/consultantBillingWindow.ts';
import { normalizeEmail } from '../../shared/normalizeEmail.ts';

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

    const { report_id, payment_num, invoice_file_url } = await req.json();
    const num = Number(payment_num);
    if (!report_id || ![1, 2, 3].includes(num)) {
      return Response.json({ error: 'Missing or invalid report_id / payment_num' }, { status: 400 });
    }
    if (!invoice_file_url || typeof invoice_file_url !== 'string') {
      return Response.json({ error: 'Missing report file' }, { status: 400 });
    }

    // Fetch the report and quote
    const report = await base44.asServiceRole.entities.QuoteReport.get(report_id);
    if (!report) {
      return Response.json({ error: 'QuoteReport not found' }, { status: 404 });
    }

    const quotes = await base44.asServiceRole.entities.Quote.filter({ id: report.quote_id });
    const quote = quotes[0];
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    // Only the assigned consultant can bill their own job
    if (quote.sales_rep_email && user.email && quote.sales_rep_email.toLowerCase() !== user.email.toLowerCase()) {
      return Response.json({ error: 'You can only bill for your own jobs' }, { status: 403 });
    }

    // Payment must be verified before the consultant can bill
    const verified = report[`payment_${num}_verified`];
    if (!verified) {
      return Response.json({ error: `Payment ${num} has not been verified yet` }, { status: 400 });
    }

    // Prevent duplicate billing
    const alreadyBilled = report[`commission_billed_${num}`];
    if (alreadyBilled) {
      return Response.json({ success: true, message: `Payment ${num} already billed`, already_billed: true });
    }

    const commissionAmount = report[`commission_paid_${num}`] || 0;
    const formatCurrency = (v) => `$${(v || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const quoteNumber = quote.quote_number || 'N/A';
    const customerName = quote.customer_name || 'N/A';
    const consultantName = quote.sales_rep_name || user.full_name || user.email;
    const consultantEmail = normalizeEmail(quote.sales_rep_email || user.email);
    const gstNumber = user.gst_number || '';
    const paymentLabels = { 1: 'Payment 1 (40% deposit)', 2: 'Payment 2 (40% at start)', 3: 'Payment 3 (20% final)' };
    const paymentLabel = paymentLabels[num];

    // Office recipients: finance + admin roles
    const officeUsers = await base44.asServiceRole.entities.User.filter({
      role: { $in: ['finance', 'admin'] },
    });
    const officeEmails = officeUsers
      .filter(u => u.email)
      .map(u => normalizeEmail(u.email));

    const subject = `Commission Report (Uploaded) — ${paymentLabel} — Quote ${quoteNumber} — ${customerName}`;
    const body = `<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px;">
      <h2 style="color:#1e3a5f;">Commission Report (Consultant-Uploaded)</h2>
      <p>The consultant has uploaded their own commission report for this payout:</p>
      <table style="width:100%; border-collapse:collapse; margin:16px 0; font-size:14px;">
        <tr><td style="padding:8px 12px; border-bottom:1px solid #e5e7eb; font-weight:600;">Consultant</td><td style="padding:8px 12px; border-bottom:1px solid #e5e7eb;">${consultantName} (${consultantEmail})</td></tr>
        <tr><td style="padding:8px 12px; border-bottom:1px solid #e5e7eb; font-weight:600;">Quote #</td><td style="padding:8px 12px; border-bottom:1px solid #e5e7eb;">${quoteNumber}</td></tr>
        <tr><td style="padding:8px 12px; border-bottom:1px solid #e5e7eb; font-weight:600;">Customer</td><td style="padding:8px 12px; border-bottom:1px solid #e5e7eb;">${customerName}</td></tr>
        <tr><td style="padding:8px 12px; border-bottom:1px solid #e5e7eb; font-weight:600;">Payment Milestone</td><td style="padding:8px 12px; border-bottom:1px solid #e5e7eb;">${paymentLabel}</td></tr>
        <tr><td style="padding:8px 12px; border-bottom:1px solid #e5e7eb; font-weight:600;">Payment Verified On</td><td style="padding:8px 12px; border-bottom:1px solid #e5e7eb;">${report[`payment_${num}_date`] || new Date().toLocaleDateString('en-CA')}</td></tr>
        ${gstNumber ? `<tr><td style="padding:8px 12px; border-bottom:1px solid #e5e7eb; font-weight:600;">GST / Tax Number</td><td style="padding:8px 12px; border-bottom:1px solid #e5e7eb;">${gstNumber}</td></tr>` : ''}
        <tr><td style="padding:8px 12px; font-weight:600;">Commission Owed</td><td style="padding:8px 12px; font-weight:700; color:#16a34a;">${formatCurrency(commissionAmount)}</td></tr>
      </table>
      <p style="margin:16px 0;">
        <strong>Report file:</strong>
        <a href="${invoice_file_url}" target="_blank" rel="noopener noreferrer" style="color:#2563eb; text-decoration:underline;">Open report</a>
      </p>
      <p style="margin-top:16px; color:#64748b; font-size:12px;">This commission report was uploaded and submitted by ${consultantName} via the Tri Coast OS Commission Tracker.</p>
    </div>`;

    // Send email to each office recipient
    const emailRecipients = officeEmails.length > 0 ? officeEmails : ['techadmin@tricoastrenos.com'];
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
      body: `<p>This is a copy of the commission report you uploaded and submitted to the office.</p>${body}`,
    }).catch(e => console.error('Consultant copy error:', e.message)));

    await Promise.all(sendPromises);

    // Mark as billed and store the uploaded invoice URL so finance can review it
    const updateField = `commission_billed_${num}`;
    const dateField = `commission_billed_${num}_date`;
    const invoiceUrlField = `commission_invoice_url_${num}`;
    await base44.asServiceRole.entities.QuoteReport.update(report_id, {
      [updateField]: true,
      [dateField]: new Date().toISOString(),
      [invoiceUrlField]: invoice_file_url,
    });

    // Log the email
    await base44.asServiceRole.entities.EmailLog.create({
      type: 'payment_verification',
      recipient_email: emailRecipients.join(', '),
      subject,
      quote_id: quote.id,
      quote_number: quoteNumber,
      customer_name: customerName,
      sent_by_email: consultantEmail,
      status: 'success',
      details: `Consultant ${consultantName} uploaded and submitted their own commission report for ${paymentLabel} (${formatCurrency(commissionAmount)}).`,
    });

    // Notify office recipients in-app
    const notifyPromises = emailRecipients.map(to =>
      base44.asServiceRole.entities.Notification.create({
        user_email: to,
        quote_id: quote.id,
        quote_number: quoteNumber,
        type: 'scheduling',
        message: `${consultantName} uploaded a commission report for ${paymentLabel} on Quote ${quoteNumber} (${customerName}) — ${formatCurrency(commissionAmount)}.`,
        read: false,
      }).catch(e => console.error('Notification create error:', e.message))
    );
    await Promise.all(notifyPromises);

    return Response.json({
      success: true,
      message: `Uploaded commission report sent for ${paymentLabel}`,
      commission_amount: commissionAmount,
      recipients: emailRecipients,
    });
  } catch (error) {
    console.error('sendConsultantUploadedInvoice error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}