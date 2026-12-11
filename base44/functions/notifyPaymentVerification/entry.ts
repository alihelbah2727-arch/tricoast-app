import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';
import { filterRecipientsByQuoteDistrict } from '../../shared/districtRecipients.ts';

Deno.serve(async (req) => {
  try {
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

    // Fetch internal users to notify (roles filtered in the read)
    const targetUsers = await base44.asServiceRole.entities.User.filter({
      role: { $in: ['scheduling', 'po_orderer'] },
    });
    // The coordinator fallback is matched in the read (case-insensitive name);
    // the district preference below is then applied to the rows that come back.
    const schedulingUsers = await base44.asServiceRole.entities.User.filter({
      role: 'scheduling',
      full_name: { $regex: 'lori', $options: 'i' },
    });

    const eligibleTargetUsers = filterRecipientsByQuoteDistrict(
      await filterRecipientsByNotificationRule(base44, 'payment_verification', targetUsers),
      quote,
    );

    // Determine coordinator based on quote district
    const quoteDistrict = quote.district;
    const coordinator = schedulingUsers.find(u =>
      u.data?.assigned_districts?.includes(quoteDistrict)
    ) || schedulingUsers[0];

    const rawName = coordinator?.full_name?.split('.')[0] || 'Lori';
    const coordinatorName = rawName.charAt(0).toUpperCase() + rawName.slice(1);
    const coordinatorPhone = coordinator?.data?.phone || '905-669-7298';
    const coordinatorCell = coordinator?.data?.cell || '416-886-7447';

    // Load global CC emails
    const ccEmails = await getNotificationCCEmails(base44);

    // Fetch HD executive emails from AppSettings
    const execSettings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'payment_notification_emails' });
    let execEmails = [];
    if (execSettings.length > 0) {
      try { execEmails = JSON.parse(execSettings[0].value); } catch { execEmails = []; }
    }

    const message = `Payment verified for Quote ${quoteNumber} — ${customerName}. Your project start date will be confirmed within 6-8 weeks once finish materials are finalized. Questions? Contact your project coordinator ${coordinatorName} at ${coordinatorCell}.`;
    const subject = `Payment Verified: Quote ${quoteNumber} — ${customerName}`;

    const promises = [];

    // Notify internal users (in-app + email)
    for (const user of eligibleTargetUsers) {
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
        body: `<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
          <p style="margin-bottom: 16px;">Hi ${user.full_name || user.email},</p>
          <p style="margin-bottom: 16px;">Your initial 40% deposit has been successfully verified for Quote ${quoteNumber} — ${customerName}. The TriCoast Renovations team will be confirming and scheduling your project start date. Projects begin within 6-8 weeks from the time we have a finalized finish materials list.</p>
          <p style="margin-bottom: 16px;">If you have any questions, please reach out to your project coordinator:</p>
          <p style="margin-bottom: 16px; margin-left: 20px;">
            <strong>${coordinatorName}</strong><br/>
            Project Coordinator<br/>
            Tri Coast Renovations<br/>
            Phone: ${coordinatorPhone} | Cell: ${coordinatorCell}
          </p>
          <p style="margin-top: 24px;">Thank you for choosing Tri Coast Renovations!</p>
        </div>`,
      }));
    }

    // Email the customer
    if (customerEmail) {
      promises.push(base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
        to: customerEmail,
        subject: `Payment Confirmation: Quote ${quoteNumber}`,
        body: `<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
          <p style="margin-bottom: 16px;">Dear ${customerName},</p>
          
          <p style="margin-bottom: 16px;">Thank you for choosing TriCoast Renovations for your project. We're excited to partner with you and help bring your renovation vision to life.</p>
          
          <div style="background: #f0f0f0; padding: 15px; border-left: 4px solid #F26522; margin: 20px 0;">
            <strong>Payment Confirmation</strong><br/>
            Your initial 40% deposit has been successfully submitted to The Home Depot.
          </div>
          
          <p style="margin-bottom: 16px;">The TriCoast Renovations team will be confirming and scheduling your project start date. Projects begin within 6-8 weeks from the time we have a finalized finish materials list and we'll keep you updated as we finalize the schedule.</p>
          
          <p style="margin-bottom: 16px;">If you're still working with your sales representative to finalize your finish material selections, completing this step as soon as possible is imperative to avoid any delays.</p>
          
          <p style="margin-bottom: 16px;">Attached is a letter with helpful information and FAQs about your Home Depot renovation.</p>
          
          <p style="margin-bottom: 16px;">If you have any questions along the way, we're here to help—please feel free to reach out to your project coordinator ${coordinatorName} who is copied on this email by email or at the phone number below.</p>
          
          <p style="margin-bottom: 16px; margin-top: 24px;">Thank you for the opportunity to help bring your renovation vision to life. As The Home Depot's trusted National Home Renovator, you can feel confident that we'll deliver an experience and result that exceeds your expectations.</p>
          
          <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
            <tr><td style="padding: 8px 0; font-weight: bold; width: 35%;">Quote Number:</td><td>${quoteNumber || 'N/A'}</td></tr>
            <tr><td style="padding: 8px 0; font-weight: bold;">Customer:</td><td>${customerName}</td></tr>
            <tr><td style="padding: 8px 0; font-weight: bold;">Payment Amount:</td><td>$${(paymentAmount || 0).toFixed(2)}</td></tr>
            <tr><td style="padding: 8px 0; font-weight: bold;">Verification Date:</td><td>${new Date().toLocaleDateString('en-CA')}</td></tr>
          </table>
          
          <p style="margin-top: 30px;"><strong>${coordinatorName}</strong><br/>Project Coordinator<br/>Tri Coast Renovations<br/>Phone: ${coordinatorPhone} | Cell: ${coordinatorCell}</p>
        </div>`,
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

    // Global CC emails
    for (const email of ccEmails) {
      promises.push(base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
        to: email,
        subject: `[CC] ${subject}`,
        body: `<p>Hi,</p><p>${message}</p><p style="color:#888;font-size:12px;">This is a CC copy of an automated Tri Coast notification.</p><br/><p>— Tri Coast Renovations</p>`,
      }));
    }

    await Promise.all(promises);

    // Create action items for Purchasing and Scheduling
    await Promise.all([
      base44.asServiceRole.entities.ActionPin.create({
        item_id: `p1-purchasing-${quote.id}`,
        quote_id: quote.id,
        quote_customer_name: customerName,
        message: `Payment 1 verified for Quote ${quoteNumber} — ${customerName}. Review materials list and begin purchasing process.`,
        target_roles: ['po_orderer'],
        pinned_by_name: 'System',
        pinned_by_email: 'system@tricoast.com',
        is_active: true,
      }),
      base44.asServiceRole.entities.ActionPin.create({
        item_id: `p1-scheduling-${quote.id}`,
        quote_id: quote.id,
        quote_customer_name: customerName,
        message: `Payment 1 verified for Quote ${quoteNumber} — ${customerName}. Confirm project start date with customer within 6-8 weeks of materials finalization.`,
        target_roles: ['scheduling'],
        pinned_by_name: 'System',
        pinned_by_email: 'system@tricoast.com',
        is_active: true,
      }),
    ]);

    // Log the customer email in EmailLogs entity
    if (customerEmail) {
      await base44.asServiceRole.entities.EmailLog.create({
        type: 'payment_verification',
        recipient_email: customerEmail,
        subject: `Payment Confirmation: Quote ${quoteNumber}`,
        quote_id: quote.id,
        quote_number: quoteNumber,
        customer_name: customerName,
        status: 'success',
        details: `Payment verification email sent to ${customerEmail} with coordinator ${coordinatorName}.`
      });
    }

    return Response.json({ success: true,       notified: eligibleTargetUsers.length, customer_notified: !!customerEmail, executives_notified: execEmails.length });
  } catch (error) {
    console.error('notifyPaymentVerification error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});