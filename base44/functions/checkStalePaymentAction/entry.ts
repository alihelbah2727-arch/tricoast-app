import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const THRESHOLDS = [
  { days: 60, emoji: '🚨', label: 'CRITICAL', color: '#dc3545', borderColor: '#dc3545', bg: '#f8d7da', checkStartDate: true },
  { days: 30, emoji: '🔴', label: 'Urgent',   color: '#dc3545', borderColor: '#fd7e14', bg: '#fff3cd', checkStartDate: true },
  { days: 5,  emoji: '⚠️', label: 'Overdue',  color: '#856404', borderColor: '#ffc107', bg: '#fff3cd', checkStartDate: false },
];

function hasStartDate(quote) {
  const dates = quote.trade_start_dates;
  if (!dates || typeof dates !== 'object') return false;
  return Object.values(dates).some(v => v);
}

function getThreshold(daysElapsed, quote) {
  for (const t of THRESHOLDS) {
    if (daysElapsed >= t.days) {
      // 30/60-day thresholds only fire when no start date has been set
      if (t.checkStartDate && hasStartDate(quote)) return null;
      return t;
    }
  }
  return null;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    const [reports, allQuotes, allUsers] = await Promise.all([
      base44.asServiceRole.entities.QuoteReport.filter({ payment_1_verified: true }),
      base44.asServiceRole.entities.Quote.filter({ status: 'Sold' }),
      base44.asServiceRole.entities.User.list(),
    ]);

    const now = Date.now();
    const schedulingUsers = allUsers.filter(u => u.role === 'scheduling');

    if (schedulingUsers.length === 0) {
      return Response.json({ success: true, message: 'No scheduling users found.' });
    }

    const promises = [];

    for (const report of reports) {
      const sentAt = report.payment_1_email_sent_at || report.payment_1_date;
      if (!sentAt) continue;

      const daysElapsed = Math.floor((now - new Date(sentAt).getTime()) / (1000 * 60 * 60 * 24));
      // Only flag active sold quotes
      const quote = allQuotes.find(q => q.id === report.quote_id && q.is_active !== false);
      if (!quote) continue;

      // 5-day check: no scheduling action taken yet
      // 30/60-day check: no trade start date set (handled inside getThreshold)
      if (daysElapsed < 5) continue;
      if (daysElapsed < 30 && quote.scheduling_notified) continue;

      const threshold = getThreshold(daysElapsed, quote);
      if (!threshold) continue;
      if (!quote) continue;

      const subject = `${threshold.emoji} ${threshold.label}: Quote ${quote.quote_number} — ${quote.customer_name} (${daysElapsed} days unscheduled)`;
      const inAppMessage = `${threshold.emoji} ${threshold.label}: Quote ${quote.quote_number || quote.id} (${quote.customer_name}) — 1st payment verified ${daysElapsed} days ago with no scheduling action taken.`;

      for (const user of schedulingUsers) {
        promises.push(
          base44.asServiceRole.entities.Notification.create({
            user_email: user.email,
            quote_id: quote.id,
            quote_number: quote.quote_number,
            type: 'scheduling',
            message: inAppMessage,
            read: false,
          })
        );

        promises.push(
          base44.asServiceRole.integrations.Core.SendEmail({
            from_name: 'Tri Coast Renovations',
            to: user.email,
            subject,
            body: `<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
              <p>Hi ${user.full_name || user.email},</p>
              <div style="background: ${threshold.bg}; border-left: 4px solid ${threshold.borderColor}; padding: 15px; margin: 16px 0;">
                <strong>${threshold.emoji} Scheduling Action ${threshold.label}</strong><br/>
                A job has gone <strong>${daysElapsed} days</strong> without a scheduling action since the 1st payment was verified.
              </div>
              <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
                <tr><td style="padding: 6px 0; font-weight: bold; width: 35%;">Quote Number:</td><td>${quote.quote_number || 'N/A'}</td></tr>
                <tr><td style="padding: 6px 0; font-weight: bold;">Customer:</td><td>${quote.customer_name}</td></tr>
                <tr><td style="padding: 6px 0; font-weight: bold;">Renovation Type:</td><td>${quote.renovation_type || 'N/A'}</td></tr>
                <tr><td style="padding: 6px 0; font-weight: bold;">Region:</td><td>${quote.region || 'N/A'}</td></tr>
                <tr><td style="padding: 6px 0; font-weight: bold;">Days Since Payment Verified:</td><td style="color: ${threshold.color}; font-weight: bold;">${daysElapsed} days</td></tr>
              </table>
              <p>Please log into the Scheduling Dashboard and take action on this job immediately.</p>
              <p style="color: #888; font-size: 12px;">— Tri Coast Renovations Automated Alert</p>
            </div>`,
          })
        );
      }
    }

    await Promise.all(promises);

    return Response.json({ success: true, notificationsQueued: promises.length });
  } catch (error) {
    console.error('checkStalePaymentAction error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});