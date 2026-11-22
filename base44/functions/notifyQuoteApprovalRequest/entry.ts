import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    let { quote_id, quote_number, customer_name, sales_rep_name, sales_rep_email, region } = await req.json();

    // Always hydrate from the quote record so the email is never sent with
    // "undefined" fields (older workflow versions fired this with empty args;
    // the Quote itself is the source of truth for display values).
    if (quote_id) {
      try {
        const q = await base44.asServiceRole.entities.Quote.get(quote_id);
        if (q) {
          quote_number = q.quote_number || quote_number;
          customer_name = q.customer_name || customer_name;
          sales_rep_name = q.sales_rep_name || sales_rep_name;
          sales_rep_email = q.sales_rep_email || sales_rep_email;
          region = q.region || region;
        }
      } catch (e) {
        console.error('notifyQuoteApprovalRequest: failed to load quote fields:', e);
      }
    }

    // Refuse to send a notification populated with "undefined" — the subject
    // and body both interpolate these, so a missing quote/rep would reach the
    // admin inbox as literal "undefined" text. Surface the problem instead.
    if (!quote_number || !customer_name) {
      console.error('notifyQuoteApprovalRequest: missing quote_number/customer_name — aborting send', { quote_id, quote_number, customer_name });
      return Response.json({ error: 'Missing quote details — no email sent.' }, { status: 400 });
    }

    // Get all admins and sales managers
    const [admins, salesManagers] = await Promise.all([
      base44.asServiceRole.entities.User.filter({ role: 'admin' }),
      base44.asServiceRole.entities.User.filter({ role: 'sales_manager' }),
    ]);

    // Admins always get notified; sales managers only if the quote region is in their managed_regions
    // (if managed_regions is empty, they manage all regions)
    const relevantManagers = salesManagers.filter(m => {
      const managed = m.managed_regions || [];
      if (managed.length === 0) return true; // manages all regions
      if (!region) return true; // no region on quote — notify all managers
      return managed.includes(region);
    });

    const recipients = [...admins, ...relevantManagers];
    const eligibleRecipients = await filterRecipientsByNotificationRule(base44, 'quote_approval_request', recipients);

    const quoteUrl = `${req.headers.get('origin') || 'https://app.base44.com'}/quote-preview/${quote_id}`;

    const emailBody = `
      <div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#333;">
        <h2 style="color:#1B2A4A;">Quote Approval Required</h2>
        <p><strong>${sales_rep_name}</strong> (${sales_rep_email}) has requested approval to send a quote to a customer.</p>
        <table style="border-collapse:collapse;width:100%;margin:16px 0;">
          <tr><td style="padding:6px 12px;background:#f6f7f8;font-weight:600;width:40%;">Quote Number</td><td style="padding:6px 12px;">${quote_number}</td></tr>
          <tr><td style="padding:6px 12px;background:#f6f7f8;font-weight:600;">Customer</td><td style="padding:6px 12px;">${customer_name}</td></tr>
          <tr><td style="padding:6px 12px;background:#f6f7f8;font-weight:600;">Sales Rep</td><td style="padding:6px 12px;">${sales_rep_name}</td></tr>
          ${region ? `<tr><td style="padding:6px 12px;background:#f6f7f8;font-weight:600;">Region</td><td style="padding:6px 12px;">${region}</td></tr>` : ''}
        </table>
        <div style="text-align:center;margin:24px 0;">
          <a href="${quoteUrl}" style="display:inline-block;padding:12px 28px;background:#F26522;color:white;text-decoration:none;border-radius:8px;font-weight:700;font-size:15px;">
            Review & Approve Quote
          </a>
        </div>
        <p style="font-size:12px;color:#888;">Log in to the Tri Coast app to approve or reject this quote.</p>
      </div>
    `;

    await Promise.all(eligibleRecipients.map(async (recipient) => {
      if (!recipient.email) return;
      await Promise.all([
        base44.asServiceRole.integrations.Core.SendEmail({
          to: recipient.email,
          subject: `Quote Approval Request — ${quote_number} (${customer_name})`,
          body: emailBody,
        }),
        base44.asServiceRole.entities.Notification.create({
          user_email: recipient.email,
          type: 'approval',
          message: `${sales_rep_name} requested approval to send quote ${quote_number} to ${customer_name}.`,
          quote_id,
          quote_number,
          read: false,
        }),
      ]);
    }));

    return Response.json({ success: true, notified: eligibleRecipients.length });
  } catch (error) {
    console.error('notifyQuoteApprovalRequest error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});