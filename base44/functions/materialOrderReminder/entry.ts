import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        // Target date = today + 3 days
        const targetDate = new Date(today);
        targetDate.setDate(targetDate.getDate() + 3);
        const targetDateStr = targetDate.toISOString().split('T')[0];

        // Fetch all active sold quotes
        const soldStatuses = ['Sold', 'Sold Paid in Full', 'Ready for Scheduling'];
        const allQuotes = await base44.asServiceRole.entities.Quote.list('-created_date', 500);

        // Find quotes that have a trade_start_date exactly 3 days from now
        const matchingQuotes = allQuotes.filter(q => {
            if (!soldStatuses.includes(q.status)) return false;
            if (!q.trade_start_dates || typeof q.trade_start_dates !== 'object') return false;
            const dates = Object.values(q.trade_start_dates);
            return dates.some(entry => {
                const dateStr = typeof entry === 'object' ? entry.date : entry;
                return dateStr === targetDateStr;
            });
        });

        if (matchingQuotes.length === 0) {
            return Response.json({ status: 'success', message: 'No projects starting in 3 days.' });
        }

        // Get purchasing team (po_orderer role) and admins
        const [poOrderers, admins] = await Promise.all([
            base44.asServiceRole.entities.User.filter({ role: 'po_orderer' }),
            base44.asServiceRole.entities.User.filter({ role: 'admin' }),
        ]);

        const recipients = [...poOrderers, ...admins].filter(
            (u, i, arr) => arr.findIndex(x => x.email === u.email) === i
        );

        if (recipients.length === 0) {
            return Response.json({ status: 'success', message: 'No recipients configured.' });
        }

        const eligibleRecipients = await filterRecipientsByNotificationRule(base44, 'material_order_reminder', recipients);
        if (eligibleRecipients.length === 0) {
            return Response.json({ status: 'success', message: 'Material order reminder disabled by notification rules.' });
        }

        // Build email summary rows
        const quoteRows = matchingQuotes.map(q => {
            const trades = Object.entries(q.trade_start_dates || {})
                .filter(([, entry]) => {
                    const dateStr = typeof entry === 'object' ? entry.date : entry;
                    return dateStr === targetDateStr;
                })
                .map(([trade]) => trade)
                .join(', ');

            return `
                <tr>
                    <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;">${q.quote_number || q.id}</td>
                    <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${q.customer_name || '—'}</td>
                    <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${q.customer_address || '—'}</td>
                    <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${trades || 'All trades'}</td>
                    <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${targetDateStr}</td>
                </tr>`;
        }).join('');

        const emailBody = `
        <div style="font-family:Arial,sans-serif;max-width:650px;margin:0 auto;color:#1a1a1a;">
            <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
                <h2 style="color:white;margin:0;font-size:18px;">⚠️ Materials Order Reminder</h2>
                <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Projects starting in 3 days — Tri Coast Renovations</p>
            </div>
            <div style="background:#fff8ed;padding:14px 28px;border-bottom:2px solid #f97316;">
                <p style="margin:0;font-size:14px;color:#b45309;">
                    <strong>Action Required:</strong> The following projects are scheduled to start on <strong>${targetDateStr}</strong>. 
                    Please ensure all materials have been ordered and are confirmed for delivery.
                </p>
            </div>
            <div style="background:white;padding:20px 28px;">
                <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;font-size:13px;">
                    <thead>
                        <tr style="background:#f1f5f9;">
                            <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Quote #</th>
                            <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Customer</th>
                            <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Address</th>
                            <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Trades</th>
                            <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Start Date</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${quoteRows}
                    </tbody>
                </table>
            </div>
            <div style="background:#f8f9fa;padding:14px 28px;border-radius:0 0 8px 8px;border-top:1px solid #e5e7eb;font-size:11px;color:#999;text-align:center;">
                Tri Coast Renovations • Automated Purchasing Reminder
            </div>
        </div>`;

        const subject = `[Materials Reminder] ${matchingQuotes.length} project${matchingQuotes.length > 1 ? 's' : ''} starting ${targetDateStr} — Order materials now`;

        // Send in-app notifications + emails
        await Promise.all([
            ...eligibleRecipients.map(u =>
                base44.asServiceRole.entities.Notification.create({
                    user_email: u.email,
                    type: 'po_message',
                    message: `⚠️ ${matchingQuotes.length} project(s) start on ${targetDateStr}. Ensure all materials are ordered.`,
                    read: false,
                })
            ),
            ...eligibleRecipients.map(u =>
                base44.asServiceRole.integrations.Core.SendEmail({
                    from_name: 'Tri Coast Renovations',
                    to: u.email,
                    subject,
                    body: emailBody,
                })
            ),
        ]);

        return Response.json({
            status: 'success',
            message: `Reminded ${eligibleRecipients.length} recipient(s) about ${matchingQuotes.length} project(s) starting on ${targetDateStr}.`,
        });

    } catch (error) {
        console.error('materialOrderReminder error:', error);
        return Response.json({ status: 'error', message: error.message }, { status: 500 });
    }
});