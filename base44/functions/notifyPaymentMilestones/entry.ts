import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { Resend } from 'npm:resend@4.0.0';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';
import { readAll } from '../../shared/readAll.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = today.toISOString().split('T')[0];

    // Fetch all sold quotes and their reports
    // L27: every sold quote, not only the newest 2,000 quotes (older jobs never got notices)
    const soldQuotes = [...(await readAll(base44.asServiceRole.entities.Quote, { status: 'Sold' })).items, ...(await readAll(base44.asServiceRole.entities.Quote, { status: 'Sold Paid in Full' })).items];

    if (soldQuotes.length === 0) {
      return Response.json({ success: true, notified: 0 });
    }

    const { items: reports } = await readAll(base44.asServiceRole.entities.QuoteReport, {}); // L27: all schedules
    const reportMap = {};
    reports.forEach(r => { reportMap[r.quote_id] = r; });

    // Collect all users to find sales reps
    const users = await base44.asServiceRole.entities.User.list();

    // Build list of due/overdue milestones
    const alerts = [];

    for (const q of soldQuotes) {
      const r = reportMap[q.id];
      if (!r) continue;

      const milestones = [
        { label: '1st Payment (40%)', amount: r.payment_1_amount, dueDate: r.payment_1_date, received: !!r.payment_1_date },
        { label: '2nd Payment (40%)', amount: r.payment_2_amount, dueDate: r.payment_2_date, received: !!r.payment_2_date },
        { label: '3rd Payment (20%)', amount: r.payment_3_amount, dueDate: r.payment_3_date, received: !!r.payment_3_date },
      ];

      // Get the confirmed job start date (job_start_date is set only once confirmed)
      const labourStartDate = q.job_start_date;

      // We flag a milestone if it has an amount set but no received date
      // Since payment dates are recorded when received, we check: amount set but date not filled = pending
      // We alert for any pending payment where the quote is "Sold" (not yet fully paid)
      for (const m of milestones) {
        if (m.amount > 0 && !m.received) {
          // Check if labour start date exists and is confirmed
          if (labourStartDate) {
            const labourStart = new Date(labourStartDate);
            labourStart.setHours(0, 0, 0, 0);
            const daysUntilLabourStart = Math.floor((labourStart - today) / (1000 * 60 * 60 * 24));

            // For 2nd Payment: trigger notification exactly 1 day before labour start
            // For other payments: use existing logic (site_visit_date based)
            if (m.label === '2nd Payment (40%)') {
              if (daysUntilLabourStart === 1) {
                alerts.push({
                  quote: q,
                  milestone: m,
                  daysUntilLabourStart,
                  isOverdue: false,
                  labourStartDate: labourStartDate,
                });
              }
            } else {
              // For 1st and 3rd payments, use site_visit_date logic
              if (r.site_visit_date) {
                const siteVisit = new Date(r.site_visit_date);
                siteVisit.setHours(0, 0, 0, 0);
                const daysSinceSiteVisit = Math.floor((today - siteVisit) / (1000 * 60 * 60 * 24));

                if (daysSinceSiteVisit >= 0) {
                  const isOverdue = daysSinceSiteVisit > 7;
                  alerts.push({
                    quote: q,
                    milestone: m,
                    daysSinceSiteVisit,
                    isOverdue,
                    siteVisitDate: r.site_visit_date,
                  });
                }
              }
            }
          }
        }
      }
    }

    if (alerts.length === 0) {
      return Response.json({ success: true, notified: 0, message: 'No pending milestones due today' });
    }

    const adminUsers = users.filter(u => u.role === 'admin' || u.role === 'finance' || u.role === 'contract_admin');
    const eligibleAdminUsers = await filterRecipientsByNotificationRule(base44, 'payment_milestone', adminUsers);
    const adminEmails = eligibleAdminUsers.map(u => u.email).filter(Boolean);

    if (adminEmails.length === 0) {
      return Response.json({ success: true, notified: 0, message: 'No eligible recipients for payment milestone notifications.' });
    }

    const resend = new Resend(Deno.env.get('RESEND_API_KEY'));
    const formatCurrency = (v) => `$${(v || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const rows = alerts.map(a => `
      <tr style="border-bottom:1px solid #e5e7eb;">
        <td style="padding:10px 12px;font-weight:600;">${a.quote.quote_number || '—'}</td>
        <td style="padding:10px 12px;">${a.quote.customer_name}</td>
        <td style="padding:10px 12px;">${a.quote.sales_rep_name || '—'}</td>
        <td style="padding:10px 12px;">${a.milestone.label}</td>
        <td style="padding:10px 12px;font-weight:600;">${formatCurrency(a.milestone.amount)}</td>
        <td style="padding:10px 12px;">${a.labourStartDate || a.siteVisitDate || '—'}</td>
        <td style="padding:10px 12px;">
          <span style="padding:3px 8px;border-radius:999px;font-size:12px;font-weight:600;background:${a.isOverdue ? '#fef2f2' : '#fefce8'};color:${a.isOverdue ? '#dc2626' : '#d97706'};">
            ${a.isOverdue ? `Overdue (${a.daysSinceSiteVisit}d)` : a.daysUntilLabourStart === 1 ? 'Due Tomorrow' : 'Due'}
          </span>
        </td>
      </tr>
    `).join('');

    const body = `
      <div style="font-family:Inter,sans-serif;max-width:750px;margin:0 auto;color:#1e293b;">
        <div style="background:#1e3a5f;padding:24px 32px;border-radius:12px 12px 0 0;">
          <h1 style="color:#fff;margin:0;font-size:20px;">Payment Milestone Alert</h1>
          <p style="color:#94a3b8;margin:6px 0 0;font-size:14px;">${todayStr}</p>
        </div>
        <div style="background:#fff;padding:24px 32px;border:1px solid #e5e7eb;border-top:none;">
          <p style="margin:0 0 20px;color:#64748b;">The following payment milestones are pending or overdue across all sold quotes:</p>
          <table style="width:100%;border-collapse:collapse;font-size:14px;">
            <thead>
              <tr style="background:#f8fafc;">
                <th style="text-align:left;padding:10px 12px;color:#64748b;font-weight:600;border-bottom:2px solid #e5e7eb;">Quote #</th>
                <th style="text-align:left;padding:10px 12px;color:#64748b;font-weight:600;border-bottom:2px solid #e5e7eb;">Customer</th>
                <th style="text-align:left;padding:10px 12px;color:#64748b;font-weight:600;border-bottom:2px solid #e5e7eb;">Sales Rep</th>
                <th style="text-align:left;padding:10px 12px;color:#64748b;font-weight:600;border-bottom:2px solid #e5e7eb;">Milestone</th>
                <th style="text-align:left;padding:10px 12px;color:#64748b;font-weight:600;border-bottom:2px solid #e5e7eb;">Amount</th>
                <th style="text-align:left;padding:10px 12px;color:#64748b;font-weight:600;border-bottom:2px solid #e5e7eb;">Site Visit</th>
                <th style="text-align:left;padding:10px 12px;color:#64748b;font-weight:600;border-bottom:2px solid #e5e7eb;">Status</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <div style="background:#f8fafc;padding:16px 32px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 12px 12px;font-size:12px;color:#94a3b8;">
          Tri Coast OS · Automated Payment Notification
        </div>
      </div>
    `;

    const subject = `⚠️ Payment Milestone Alert — ${alerts.length} pending payment(s)`;
    for (const email of adminEmails) {
      await resend.emails.send({
        from: 'Tri Coast OS <noreply@tricoastrenovations.com>',
        to: email,
        subject,
        html: body,
      });
    }

    // Send to global CC emails
    const ccEmails = await getNotificationCCEmails(base44);
    for (const ccEmail of ccEmails) {
      await resend.emails.send({
        from: 'Tri Coast OS <noreply@tricoastrenovations.com>',
        to: ccEmail,
        subject: `[CC] ${subject}`,
        html: body,
      }).catch(e => console.error('CC email error:', e.message));
    }

    return Response.json({ success: true, notified: adminEmails.length, alertCount: alerts.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});