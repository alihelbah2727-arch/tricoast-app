import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // Fetch all verified payment 1 reports that had an email sent
    const reports = await base44.asServiceRole.entities.QuoteReport.filter({
      payment_1_verified: true,
    });

    const now = Date.now();
    const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

    // Find reports where 5+ days have passed since payment_1_email_sent_at
    // and the associated quote has NOT been actioned (scheduling_notified = false/null)
    const staleReports = reports.filter(r => {
      const sentAt = r.payment_1_email_sent_at || r.payment_1_date;
      if (!sentAt) return false;
      return (now - new Date(sentAt).getTime()) >= FIVE_DAYS_MS;
    });

    if (staleReports.length === 0) {
      return Response.json({ success: true, stale: 0 });
    }

    const quoteIds = staleReports.map(r => r.quote_id).filter(Boolean);

    // Fetch those quotes and check scheduling_notified
    const allQuotes = await base44.asServiceRole.entities.Quote.filter({ status: 'Sold' });
    const unactionedQuotes = allQuotes.filter(q =>
      quoteIds.includes(q.id) && !q.scheduling_notified && q.is_active !== false
    );

    if (unactionedQuotes.length === 0) {
      return Response.json({ success: true, stale: 0 });
    }

    // Fetch scheduling users to notify
    const allUsers = await base44.asServiceRole.entities.User.list();
    const schedulingUsers = allUsers.filter(u => u.role === 'scheduling' || u.role === 'admin');

    const promises = [];

    for (const quote of unactionedQuotes) {
      const report = staleReports.find(r => r.quote_id === quote.id);
      const sentAt = report?.payment_1_email_sent_at || report?.payment_1_date;
      const daysElapsed = Math.floor((now - new Date(sentAt).getTime()) / (1000 * 60 * 60 * 24));

      const message = `⚠️ Action Required: Quote ${quote.quote_number || quote.id} (${quote.customer_name}) — 1st payment was verified ${daysElapsed} days ago but no scheduling action has been taken yet.`;

      for (const user of schedulingUsers) {
        // Only create a notification if one doesn't already exist for this quote today
        promises.push(
          base44.asServiceRole.entities.Notification.create({
            user_email: user.email,
            quote_id: quote.id,
            quote_number: quote.quote_number,
            type: 'scheduling',
            message,
            read: false,
          })
        );
      }

      // Also send an email to scheduling users
      for (const user of schedulingUsers) {
        promises.push(
          base44.asServiceRole.integrations.Core.SendEmail({
            from_name: 'Tri Coast Renovations',
            to: user.email,
            subject: `Action Overdue: Quote ${quote.quote_number} — ${quote.customer_name}`,
            body: `<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
              <p>Hi ${user.full_name || user.email},</p>
              <div style="background: #fff3cd; border-left: 4px solid #ffc107; padding: 15px; margin: 16px 0;">
                <strong>⚠️ Scheduling Action Overdue</strong><br/>
                A job requires your attention — the 1st payment was verified ${daysElapsed} days ago and no scheduling action has been recorded yet.
              </div>
              <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
                <tr><td style="padding: 6px 0; font-weight: bold; width: 35%;">Quote Number:</td><td>${quote.quote_number || 'N/A'}</td></tr>
                <tr><td style="padding: 6px 0; font-weight: bold;">Customer:</td><td>${quote.customer_name}</td></tr>
                <tr><td style="padding: 6px 0; font-weight: bold;">Renovation Type:</td><td>${quote.renovation_type || 'N/A'}</td></tr>
                <tr><td style="padding: 6px 0; font-weight: bold;">Region:</td><td>${quote.region || 'N/A'}</td></tr>
                <tr><td style="padding: 6px 0; font-weight: bold;">Days Since Payment:</td><td style="color: #dc3545; font-weight: bold;">${daysElapsed} days</td></tr>
              </table>
              <p>Please log into the Scheduling Dashboard and mark this job as actioned.</p>
              <p style="color: #888; font-size: 12px;">— Tri Coast Renovations Automated Alert</p>
            </div>`,
          })
        );
      }
    }

    await Promise.all(promises);

    return Response.json({ success: true, stale: unactionedQuotes.length, notified: schedulingUsers.length });
  } catch (error) {
    console.error('checkStalePaymentAction error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});