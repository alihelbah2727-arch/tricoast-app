import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { event, data, old_data } = await req.json();

    if (!data || !data.is_custom || data.approval_status !== 'Pending') {
      return Response.json({ message: 'Not a pending custom line item, skipped' });
    }

    // For update events, only notify if status changed TO Pending (e.g., approved -> pending)
    if (event.type === 'update') {
      const oldApprovalStatus = old_data?.approval_status;
      if (oldApprovalStatus === 'Pending') {
        return Response.json({ message: 'Already was Pending, skipped' });
      }
    }

    // Fetch the quote details
    const quote = await base44.asServiceRole.entities.Quote.filter({ id: data.quote_id }).then(r => r[0]);
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    // Log the activity
    await base44.asServiceRole.entities.QuoteActivityLog.create({
      quote_id: data.quote_id,
      quote_number: quote.quote_number,
      actor_email: 'system',
      actor_name: 'System',
      action: 'custom_item_pending',
      description: `Custom line item "${data.line_item_name}" submitted for approval`,
    });

    // Get all admin users
    const allUsers = await base44.asServiceRole.entities.User.list();
    const recipients = allUsers.filter(u => u.role === 'admin' || u.role === 'sales_manager');
    const recipientEmails = recipients.map(u => u.email).filter(Boolean);

    if (recipientEmails.length === 0) {
      return Response.json({ message: 'No admin emails found' });
    }

    // Send in-app notifications. 'pending_approval' is the Notification type that
    // actually exists in the entity schema (the old 'approval' value was rejected,
    // which used to abort the handler before any email went out). Delivery is
    // best-effort per recipient so one failure can never stop the others or the email.
    await Promise.allSettled(recipients.map(u =>
      base44.asServiceRole.entities.Notification.create({
        user_email: u.email,
        type: 'pending_approval',
        message: `Custom line item "${data.line_item_name}" on quote ${quote.quote_number} (${quote.customer_name}) is pending your approval.`,
        quote_id: data.quote_id,
        quote_number: quote.quote_number,
        read: false,
      })
    ).map((p) => p.catch((e) => console.warn('Pending approval notification failed:', e?.message))));

    // Send email notification
    const subject = `Custom Line Item Pending Approval – ${quote.quote_number}`;
    const body = `
      <div style="font-family:Inter,sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
        <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
          <h2 style="color:white;margin:0;font-size:18px;">Custom Line Item Pending Approval</h2>
          <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Tri Coast Renovations — Action Required</p>
        </div>
        <div style="background:white;padding:24px 28px;border:1px solid #e5e7eb;border-top:none;">
          <p style="margin:0 0 16px;font-size:14px;color:#374151;">A custom line item has been added to a quote and requires your approval:</p>
          <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;">
            <tr style="background:#f9fafb;"><td style="padding:8px 12px;color:#6b7280;font-weight:600;width:40%;">Quote Number</td><td style="padding:8px 12px;">${quote.quote_number || '—'}</td></tr>
            <tr><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Customer</td><td style="padding:8px 12px;">${quote.customer_name || '—'}</td></tr>
            <tr style="background:#f9fafb;"><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Renovation Type</td><td style="padding:8px 12px;">${quote.renovation_type || '—'}</td></tr>
            <tr><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Line Item</td><td style="padding:8px 12px;font-weight:700;color:#ea580c;">${data.line_item_name || '—'}</td></tr>
            ${data.description ? `<tr style="background:#f9fafb;"><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Description</td><td style="padding:8px 12px;">${data.description}</td></tr>` : ''}
            ${data.unit_price ? `<tr><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Quoted Price</td><td style="padding:8px 12px;">$${Number(data.unit_price).toFixed(2)}</td></tr>` : ''}
            <tr style="background:#f9fafb;"><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Sales Rep</td><td style="padding:8px 12px;">${quote.sales_rep_name || '—'}</td></tr>
          </table>
          <p style="margin:20px 0 0;font-size:13px;color:#6b7280;"><a href="https://tricoast-os.com/approvals" style="color:#ea580c;font-weight:600;text-decoration:none;">Go to Approvals Dashboard →</a></p>
        </div>
        <div style="background:#f8f9fa;padding:12px 28px;border-radius:0 0 8px 8px;border:1px solid #e5e7eb;border-top:none;font-size:11px;color:#9ca3af;text-align:center;">
          Tri Coast Renovations • Automated Notification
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

    // Send to global CC emails
    const ccEmails = await getNotificationCCEmails(base44);
    await Promise.all(ccEmails.map(email =>
      base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
        to: email,
        subject: `[CC] ${subject}`,
        body: `<p>Custom line item "${data.line_item_name}" on quote ${quote.quote_number} (${quote.customer_name}) is pending approval.</p><p style="color:#888;font-size:12px;">This is a CC copy of an automated Tri Coast notification.</p>`,
      }).catch(e => console.error('CC email error:', e.message))
    ));

    return Response.json({ success: true, notified: recipientEmails.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});