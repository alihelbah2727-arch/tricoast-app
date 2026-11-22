import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { schedulingUserCoversDistrict } from '../../shared/districtRecipients.ts';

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

    // Collect all alerts across all quotes
    const alerts = [];

    for (const report of reports) {
      const sentAt = report.payment_1_email_sent_at || report.payment_1_date;
      if (!sentAt) continue;

      const daysElapsed = Math.floor((now - new Date(sentAt).getTime()) / (1000 * 60 * 60 * 24));
      const quote = allQuotes.find(q => q.id === report.quote_id && q.is_active !== false);
      if (!quote) continue;

      if (daysElapsed < 5) continue;
      if (daysElapsed < 30 && quote.scheduling_notified) continue;

      const threshold = getThreshold(daysElapsed, quote);
      if (!threshold) continue;

      alerts.push({ quote, daysElapsed, threshold });
    }

    console.log(`checkStalePaymentAction: ${alerts.length} alert(s) found`);

    if (alerts.length === 0) {
      return Response.json({ success: true, emailsSent: 0, notificationsCreated: 0 });
    }

    // Sort by severity (most critical first)
    alerts.sort((a, b) => b.daysElapsed - a.daysElapsed);

    // Build a district-scoped summary email for a given set of alerts
    const buildEmail = (alerts) => {
    const criticalCount = alerts.filter(a => a.threshold.label === 'CRITICAL').length;
    const urgentCount = alerts.filter(a => a.threshold.label === 'Urgent').length;
    const overdueCount = alerts.filter(a => a.threshold.label === 'Overdue').length;

    const rows = alerts.map(a => `
      <tr style="border-bottom:1px solid #e5e7eb;">
        <td style="padding:8px 12px;">
          <span style="background:${a.threshold.bg};color:${a.threshold.color};padding:2px 8px;border-radius:12px;font-size:12px;font-weight:600;white-space:nowrap;">
            ${a.threshold.emoji} ${a.threshold.label}
          </span>
        </td>
        <td style="padding:8px 12px;font-weight:600;font-family:monospace;">${a.quote.quote_number || '—'}</td>
        <td style="padding:8px 12px;">${a.quote.customer_name}</td>
        <td style="padding:8px 12px;">${a.quote.renovation_type || '—'}</td>
        <td style="padding:8px 12px;">${a.quote.region || '—'}</td>
        <td style="padding:8px 12px;color:${a.threshold.color};font-weight:700;">${a.daysElapsed} days</td>
      </tr>
    `).join('');

    const emailBody = `
      <div style="font-family:Arial,sans-serif;max-width:760px;margin:0 auto;color:#1e293b;">
        <div style="background:#1e3a5f;padding:24px 32px;border-radius:12px 12px 0 0;">
          <h1 style="color:#fff;margin:0;font-size:20px;">🚨 Scheduling Action Required</h1>
          <p style="color:#94a3b8;margin:6px 0 0;font-size:14px;">${alerts.length} job(s) awaiting scheduling action</p>
        </div>

        <!-- Summary strip -->
        <div style="display:flex;border:1px solid #e5e7eb;border-top:none;">
          ${criticalCount > 0 ? `<div style="flex:1;padding:14px 20px;border-right:1px solid #e5e7eb;text-align:center;background:#fef2f2;">
            <div style="font-size:26px;font-weight:700;color:#dc2626;">${criticalCount}</div>
            <div style="font-size:12px;color:#64748b;margin-top:2px;">🚨 Critical</div>
          </div>` : ''}
          ${urgentCount > 0 ? `<div style="flex:1;padding:14px 20px;border-right:1px solid #e5e7eb;text-align:center;background:#fff7ed;">
            <div style="font-size:26px;font-weight:700;color:#ea580c;">${urgentCount}</div>
            <div style="font-size:12px;color:#64748b;margin-top:2px;">🔴 Urgent</div>
          </div>` : ''}
          ${overdueCount > 0 ? `<div style="flex:1;padding:14px 20px;text-align:center;background:#fefce8;">
            <div style="font-size:26px;font-weight:700;color:#ca8a04;">${overdueCount}</div>
            <div style="font-size:12px;color:#64748b;margin-top:2px;">⚠️ Overdue</div>
          </div>` : ''}
        </div>

        <div style="background:#fff;padding:24px 32px;border:1px solid #e5e7eb;border-top:none;">
          <p style="margin:0 0 16px;color:#64748b;">The following jobs have had their 1st payment verified but no scheduling action has been taken:</p>
          <table style="width:100%;border-collapse:collapse;font-size:14px;">
            <thead>
              <tr style="background:#f8fafc;">
                <th style="text-align:left;padding:10px 12px;color:#64748b;font-weight:600;border-bottom:2px solid #e5e7eb;">Severity</th>
                <th style="text-align:left;padding:10px 12px;color:#64748b;font-weight:600;border-bottom:2px solid #e5e7eb;">Quote #</th>
                <th style="text-align:left;padding:10px 12px;color:#64748b;font-weight:600;border-bottom:2px solid #e5e7eb;">Customer</th>
                <th style="text-align:left;padding:10px 12px;color:#64748b;font-weight:600;border-bottom:2px solid #e5e7eb;">Renovation</th>
                <th style="text-align:left;padding:10px 12px;color:#64748b;font-weight:600;border-bottom:2px solid #e5e7eb;">Region</th>
                <th style="text-align:left;padding:10px 12px;color:#64748b;font-weight:600;border-bottom:2px solid #e5e7eb;">Days Unscheduled</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          <p style="margin:20px 0 0;color:#64748b;font-size:13px;">Please log into the Scheduling Dashboard and take action on these jobs.</p>
        </div>

        <div style="background:#f8fafc;padding:14px 32px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 12px 12px;font-size:12px;color:#94a3b8;">
          Tri Coast OS · Automated Scheduling Alert
        </div>
      </div>
    `;

    const subject = `${criticalCount > 0 ? '🚨 CRITICAL' : '⚠️'} Scheduling Alert — ${alerts.length} job(s) unscheduled`;
    return { subject, emailBody };
    };

    let emailsSent = 0;
    let notificationsCreated = 0;

    // Create in-app notifications per user per alert (kept as-is for granularity)
    // Send ONE summary email per scheduling user
    for (const user of schedulingUsers) {
      const userAlerts = alerts.filter(a => schedulingUserCoversDistrict(user, a.quote.district));
      if (userAlerts.length === 0) continue;
      const { subject, emailBody } = buildEmail(userAlerts);
      // In-app notifications per quote
      for (const { quote, daysElapsed, threshold } of userAlerts) {
        await base44.asServiceRole.entities.Notification.create({
          user_email: user.email,
          quote_id: quote.id,
          quote_number: quote.quote_number,
          type: 'scheduling',
          message: `${threshold.emoji} ${threshold.label}: Quote ${quote.quote_number || quote.id} (${quote.customer_name}) — 1st payment verified ${daysElapsed} days ago with no scheduling action taken.`,
          read: false,
        });
        notificationsCreated++;
      }

      // One summary email per user
      await base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
        to: user.email,
        subject,
        body: emailBody,
      });
      emailsSent++;
    }

    console.log(`checkStalePaymentAction: sent ${emailsSent} summary email(s), ${notificationsCreated} notification(s)`);
    return Response.json({ success: true, emailsSent, notificationsCreated, alertCount: alerts.length });
  } catch (error) {
    console.error('checkStalePaymentAction error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});