import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = today.toISOString().split('T')[0];

    // Fetch all sold quotes and their reports
    const quotes = await base44.asServiceRole.entities.Quote.list('-created_date', 2000);
    const soldQuotes = quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');

    if (soldQuotes.length === 0) {
      return Response.json({ success: true, notified: 0 });
    }

    const reports = await base44.asServiceRole.entities.QuoteReport.list('-created_date', 2000);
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

      // We flag a milestone if it has an amount set but no received date and the site_visit_date (used as project start) implies it may be due
      // Since payment dates are recorded when received, we check: amount set but date not filled = pending
      // We alert for any pending payment where the quote is "Sold" (not yet fully paid)
      for (const m of milestones) {
        if (m.amount > 0 && !m.received) {
          // Check if site_visit_date is today or overdue
          if (r.site_visit_date) {
            const siteVisit = new Date(r.site_visit_date);
            siteVisit.setHours(0, 0, 0, 0);
            const daysSinceSiteVisit = Math.floor((today - siteVisit) / (1000 * 60 * 60 * 24));

            // Alert if site visit was >= 0 days ago (project started) and payment still pending
            if (daysSinceSiteVisit >= 0) {
              const isOverdue = daysSinceSiteVisit > 7; // flag as overdue after 7 days from site visit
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

    if (alerts.length === 0) {
      return Response.json({ success: true, notified: 0, message: 'No pending milestones due today' });
    }

    // Group alerts by sales rep email
    const byRep = {};
    for (const alert of alerts) {
      const repEmail = alert.quote.sales_rep_email;
      if (!repEmail) continue;
      if (!byRep[repEmail]) byRep[repEmail] = { repName: alert.quote.sales_rep_name || repEmail, alerts: [] };
      byRep[repEmail].alerts.push(alert);
    }

    // Also always notify admins
    const adminEmails = users.filter(u => u.role === 'admin').map(u => u.email).filter(Boolean);

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('outlook');

    const formatCurrency = (v) => `$${(v || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    let notified = 0;

    // Send per-rep emails
    for (const [repEmail, { repName, alerts: repAlerts }] of Object.entries(byRep)) {
      const rows = repAlerts.map(a => `
        <tr style="border-bottom:1px solid #e5e7eb;">
          <td style="padding:10px 12px;font-weight:600;">${a.quote.quote_number || '—'}</td>
          <td style="padding:10px 12px;">${a.quote.customer_name}</td>
          <td style="padding:10px 12px;">${a.milestone.label}</td>
          <td style="padding:10px 12px;font-weight:600;">${formatCurrency(a.milestone.amount)}</td>
          <td style="padding:10px 12px;">${a.siteVisitDate}</td>
          <td style="padding:10px 12px;">
            <span style="padding:3px 8px;border-radius:999px;font-size:12px;font-weight:600;background:${a.isOverdue ? '#fef2f2' : '#fefce8'};color:${a.isOverdue ? '#dc2626' : '#d97706'};">
              ${a.isOverdue ? `Overdue (${a.daysSinceSiteVisit}d)` : 'Due'}
            </span>
          </td>
        </tr>
      `).join('');

      const body = `
        <div style="font-family:Inter,sans-serif;max-width:700px;margin:0 auto;color:#1e293b;">
          <div style="background:#1e3a5f;padding:24px 32px;border-radius:12px 12px 0 0;">
            <h1 style="color:#fff;margin:0;font-size:20px;">Payment Milestone Alert</h1>
            <p style="color:#94a3b8;margin:6px 0 0;font-size:14px;">${todayStr}</p>
          </div>
          <div style="background:#fff;padding:24px 32px;border:1px solid #e5e7eb;border-top:none;">
            <p style="margin:0 0 16px;">Hi ${repName},</p>
            <p style="margin:0 0 20px;color:#64748b;">The following payment milestones are pending or overdue on your sold quotes:</p>
            <table style="width:100%;border-collapse:collapse;font-size:14px;">
              <thead>
                <tr style="background:#f8fafc;">
                  <th style="text-align:left;padding:10px 12px;color:#64748b;font-weight:600;border-bottom:2px solid #e5e7eb;">Quote #</th>
                  <th style="text-align:left;padding:10px 12px;color:#64748b;font-weight:600;border-bottom:2px solid #e5e7eb;">Customer</th>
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

      const recipients = [repEmail, ...adminEmails.filter(e => e !== repEmail)];
      const message = {
        subject: `⚠️ Payment Milestone Alert — ${repAlerts.length} pending payment(s)`,
        body: { contentType: 'HTML', content: body },
        toRecipients: recipients.map(email => ({ emailAddress: { address: email } })),
      };

      await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      });

      notified++;
    }

    // If there are alerts but no rep emails, just notify admins
    if (Object.keys(byRep).length === 0 && adminEmails.length > 0 && alerts.length > 0) {
      const rows = alerts.map(a => `
        <tr style="border-bottom:1px solid #e5e7eb;">
          <td style="padding:10px 12px;font-weight:600;">${a.quote.quote_number || '—'}</td>
          <td style="padding:10px 12px;">${a.quote.customer_name}</td>
          <td style="padding:10px 12px;">${a.quote.sales_rep_name || '—'}</td>
          <td style="padding:10px 12px;">${a.milestone.label}</td>
          <td style="padding:10px 12px;">${formatCurrency(a.milestone.amount)}</td>
          <td style="padding:10px 12px;"><span style="padding:3px 8px;border-radius:999px;font-size:12px;background:${a.isOverdue ? '#fef2f2' : '#fefce8'};color:${a.isOverdue ? '#dc2626' : '#d97706'};">${a.isOverdue ? 'Overdue' : 'Due'}</span></td>
        </tr>
      `).join('');

      const body = `<div style="font-family:Inter,sans-serif;max-width:700px;margin:0 auto;"><table style="width:100%;border-collapse:collapse;font-size:14px;"><thead><tr><th style="text-align:left;padding:10px;border-bottom:2px solid #e5e7eb;">Quote #</th><th style="text-align:left;padding:10px;border-bottom:2px solid #e5e7eb;">Customer</th><th style="text-align:left;padding:10px;border-bottom:2px solid #e5e7eb;">Rep</th><th style="text-align:left;padding:10px;border-bottom:2px solid #e5e7eb;">Milestone</th><th style="text-align:left;padding:10px;border-bottom:2px solid #e5e7eb;">Amount</th><th style="text-align:left;padding:10px;border-bottom:2px solid #e5e7eb;">Status</th></tr></thead><tbody>${rows}</tbody></table></div>`;
      const message = {
        subject: `⚠️ Payment Milestone Alert — ${alerts.length} pending payment(s)`,
        body: { contentType: 'HTML', content: body },
        toRecipients: adminEmails.map(email => ({ emailAddress: { address: email } })),
      };
      await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      });
      notified++;
    }

    return Response.json({ success: true, notified, alertCount: alerts.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});