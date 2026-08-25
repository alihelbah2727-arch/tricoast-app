import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
}

function subtractDays(dateStr, days) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
}

function todayStr() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString().split('T')[0];
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const today = todayStr();

    const soldStatuses = ['Sold', 'Sold Paid in Full'];
    const allQuotes = await base44.asServiceRole.entities.Quote.list('-created_date', 500);

    // Include sold jobs that have a customer delivery date and/or job start date,
    // where at least one of those dates is today or in the future (so we keep
    // reminding purchasing every week until the date arrives).
    const upcoming = allQuotes.filter(q => {
      if (!soldStatuses.includes(q.status)) return false;
      const dd = q.customer_delivery_date || '';
      const sd = q.job_start_date || '';
      if (!dd && !sd) return false;
      return dd >= today || sd >= today;
    });

    if (upcoming.length === 0) {
      return Response.json({ status: 'success', message: 'No upcoming customer delivery or job start dates.' });
    }

    upcoming.sort((a, b) => {
      const ae = a.customer_delivery_date || a.job_start_date || '';
      const be = b.customer_delivery_date || b.job_start_date || '';
      return ae.localeCompare(be);
    });

    const [poOrderers, admins] = await Promise.all([
      base44.asServiceRole.entities.User.filter({ role: 'po_orderer' }),
      base44.asServiceRole.entities.User.filter({ role: 'admin' }),
    ]);
    const staffUsers = [...poOrderers, ...admins];
    const eligibleStaffUsers = await filterRecipientsByNotificationRule(base44, 'weekly_delivery_start_reminder', staffUsers);
    const recipientSet = new Set();
    eligibleStaffUsers.forEach(u => { if (u.email) recipientSet.add(u.email); });
    const ccEmails = await getNotificationCCEmails(base44);
    ccEmails.forEach(e => recipientSet.add(e));
    const recipients = [...recipientSet];

    if (recipients.length === 0) {
      return Response.json({ status: 'success', message: 'No recipients configured.' });
    }

    const rows = upcoming.map(q => {
      const dd = formatDate(q.customer_delivery_date);
      const sd = formatDate(q.job_start_date);
      const orderBy = q.job_start_date ? subtractDays(q.job_start_date, 3) : 'TBD';
      return `
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;">${q.quote_number || q.id}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${q.customer_name || '—'}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${q.customer_address || '—'}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#fffbeb;color:#b45309;font-weight:600;">${dd}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${sd}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;">${orderBy}</td>
        </tr>`;
    }).join('');

    const emailBody = `
    <div style="font-family:Arial,sans-serif;max-width:750px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
        <h2 style="color:white;margin:0;font-size:18px;">📅 Weekly Delivery & Start Date Reminder</h2>
        <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Purchasing — Tri Coast Renovations</p>
      </div>
      <div style="background:#fff8ed;padding:14px 28px;border-bottom:2px solid #f97316;">
        <p style="margin:0;font-size:14px;color:#b45309;">
          <strong>Weekly reminder:</strong> The following sold jobs have an upcoming customer delivery date and/or job start date.
          Please ensure all materials are ordered and confirmed on-site ahead of each job start. Materials should be ordered at least 3 days prior to start.
        </p>
      </div>
      <div style="background:white;padding:20px 28px;">
        <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;font-size:13px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Quote #</th>
              <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Customer</th>
              <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Address</th>
              <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Customer Delivery Date</th>
              <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Job Start Date</th>
              <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Order Materials By</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
      <div style="background:#f8f9fa;padding:14px 28px;border-radius:0 0 8px 8px;border-top:1px solid #e5e7eb;font-size:11px;color:#999;text-align:center;">
        Tri Coast Renovations • Weekly Purchasing Reminder
      </div>
    </div>`;

    const subject = `[Weekly Reminder] ${upcoming.length} job(s) with upcoming delivery/start dates — Purchasing`;
    const notifMsg = `📅 ${upcoming.length} job(s) have upcoming customer delivery or start dates. Review material orders.`;

    await Promise.all([
      ...recipients.map(u =>
        base44.asServiceRole.entities.Notification.create({
          user_email: u,
          type: 'po_message',
          message: notifMsg,
          read: false,
        })
      ),
      ...recipients.map(u =>
        base44.asServiceRole.integrations.Core.SendEmail({
          from_name: 'Tri Coast Renovations',
          to: u,
          subject,
          body: emailBody,
        })
      ),
    ]);

    return Response.json({
      status: 'success',
      message: `Reminded ${recipients.length} recipient(s) about ${upcoming.length} upcoming job(s).`,
    });
  } catch (error) {
    console.error('weeklyDeliveryStartReminder error:', error);
    return Response.json({ status: 'error', message: error.message }, { status: 500 });
  }
});