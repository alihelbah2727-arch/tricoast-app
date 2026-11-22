import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // Get all pending custom line items
    const pendingLines = await base44.asServiceRole.entities.ServiceLineItem.filter({ 
      is_custom: true, 
      approval_status: 'Pending' 
    }, '-created_date', 500);

    if (!pendingLines.length) {
      return Response.json({ message: 'No pending custom line items' });
    }

    // Check for items pending longer than 48 hours
    const now = new Date();
    const staleLines = pendingLines.filter(line => {
      const createdDate = new Date(line.created_date);
      const hoursDiff = (now - createdDate) / (1000 * 60 * 60);
      return hoursDiff > 48;
    });

    if (staleLines.length === 0) {
      return Response.json({ message: 'No stale custom line items' });
    }

    // De-duplicate: only notify about items that haven't already had a notification sent today
    const todayStr = now.toISOString().split('T')[0];
    const alreadyNotifiedToday = staleLines.filter(line => {
      if (!line.stale_notified_at) return false;
      return line.stale_notified_at.startsWith(todayStr);
    });
    const toNotify = staleLines.filter(line => {
      if (!line.stale_notified_at) return true;
      return !line.stale_notified_at.startsWith(todayStr);
    });

    if (toNotify.length === 0) {
      return Response.json({ message: 'Already notified today for all stale items', skipped: alreadyNotifiedToday.length });
    }

    // Mark each item as notified today to prevent duplicate sends
    await Promise.all(toNotify.map(line =>
      base44.asServiceRole.entities.ServiceLineItem.update(line.id, { stale_notified_at: now.toISOString() })
    ));

    // Get quotes for context
    const quoteIds = [...new Set(toNotify.map(l => l.quote_id))];
    const quotes = await base44.asServiceRole.entities.Quote.filter({}, '-created_date', 500);
    const quotesMap = {};
    quotes.forEach(q => { quotesMap[q.id] = q; });

    // Get admin and manager users
    const allUsers = await base44.asServiceRole.entities.User.list();
    const recipients = allUsers.filter(u => ['admin', 'estimator', 'sales_manager'].includes(u.role));
    const recipientEmails = recipients.map(u => u.email).filter(Boolean);

    if (recipientEmails.length === 0) {
      return Response.json({ message: 'No manager emails found' });
    }

    // Create in-app notifications
    await Promise.all(recipients.map(u =>
      base44.asServiceRole.entities.Notification.create({
        user_email: u.email,
        type: 'alert',
        message: `${toNotify.length} custom line item(s) waiting over 48 hours for approval.`,
        read: false,
      })
    ));

    // Send email alert
    const subject = `⚠️ Custom Line Items Pending Approval – ${toNotify.length} Item(s) Over 48 Hours`;
    const itemsList = toNotify.map(line => {
      const quote = quotesMap[line.quote_id];
      const createdDate = new Date(line.created_date);
      const hoursDiff = Math.round((now - createdDate) / (1000 * 60 * 60));
      return `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;">
            <strong style="color:#374151;">${line.line_item_name}</strong>
            <div style="font-size:12px;color:#6b7280;margin-top:4px;">${quote?.customer_name || 'Unknown'} — Quote ${quote?.quote_number || '—'}</div>
          </td>
          <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;text-align:center;color:#ea580c;font-weight:600;">${hoursDiff}h</td>
        </tr>
      `;
    }).join('');

    const body = `
      <div style="font-family:Inter,sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
        <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
          <h2 style="color:white;margin:0;font-size:18px;">⚠️ Custom Line Items – Approval Overdue</h2>
          <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Tri Coast Renovations — Immediate Action Needed</p>
        </div>
        <div style="background:white;padding:24px 28px;border:1px solid #e5e7eb;border-top:none;">
          <p style="margin:0 0 16px;font-size:14px;color:#374151;">${staleLines.length} custom line item(s) have been waiting longer than 48 hours for approval:</p>
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
              <tr style="background:#f9fafb;border-bottom:1px solid #e5e7eb;">
                <th style="padding:10px 12px;text-align:left;color:#6b7280;font-weight:600;">Line Item</th>
                <th style="padding:10px 12px;text-align:center;color:#6b7280;font-weight:600;">Waiting</th>
              </tr>
            </thead>
            <tbody>
              ${itemsList}
            </tbody>
          </table>
          <p style="margin:20px 0 0;font-size:13px;color:#6b7280;"><a href="https://tricoast-os.com/approvals" style="color:#ea580c;font-weight:600;text-decoration:none;">Go to Approvals Dashboard →</a></p>
        </div>
        <div style="background:#f8f9fa;padding:12px 28px;border-radius:0 0 8px 8px;border:1px solid #e5e7eb;border-top:none;font-size:11px;color:#9ca3af;text-align:center;">
          Tri Coast Renovations • Automated Alert
        </div>
      </div>
    `;

    await Promise.all(recipientEmails.map(email =>
      base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
        to: email,
        subject,
        body,
      })
    ));

    return Response.json({ success: true, staleCount: toNotify.length, notified: recipientEmails.length, alreadySkipped: alreadyNotifiedToday.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});