import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();

    // Support both direct invocation and entity automation payload
    const quote_id = body.quote_id || body.event?.entity_id || body.data?.id;
    const documentation_status = body.documentation_status || body.data?.documentation_status;
    const documentation_notes = body.documentation_notes || body.data?.documentation_notes || '';

    if (!quote_id || documentation_status !== 'flagged') {
      return Response.json({ skipped: true });
    }

    const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quote_id });
    const quote = quotes[0];
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    // Get all admin users
    const allUsers = await base44.asServiceRole.entities.User.list();
    const adminUsers = allUsers.filter(u => u.role === 'sales_manager' || u.role === 'finance' || u.role === 'contract_admin');
    const eligibleAdminUsers = await filterRecipientsByNotificationRule(base44, 'documentation_flagged', adminUsers);

    const quoteLabel = `${quote.quote_number} – ${quote.customer_name}`;
    const notesText = documentation_notes ? `\n\nNotes: ${documentation_notes}` : '';
    const DOC_REASON_TEXT = {
      'missing Drawing/Photo attachment': 'Missing a Drawing/Photo attachment',
      'material line item missing SKU': "One or more finished material line items missing a SKU",
    };
    const friendlyReasons = (notes) => {
      const m = notes ? notes.match(/Documentation incomplete:\s*(.*)\.$/) : null;
      const list = m ? m[1].split(';').map(s => s.trim()).filter(Boolean) : [];
      if (list.length === 0) return 'Missing a drawing or photo attachment';
      return list.map(r => DOC_REASON_TEXT[r] || r).join('; ');
    };
    const reasonSummary = friendlyReasons(documentation_notes);
    const message = `Documentation flagged for quote ${quoteLabel}. Missing: ${reasonSummary}. Commission will NOT be paid until resolved or overridden by admin.${notesText}`;
    const subject = `⚠️ Documentation Flagged — ${quoteLabel}`;
    const htmlBody = `
      <p>The following quote has been flagged for incomplete documentation:</p>
      <p><strong>Quote:</strong> ${quoteLabel}<br/>
      <strong>Sales Rep:</strong> ${quote.sales_rep_name || ''} (${quote.sales_rep_email || ''})<br/>
      <strong>Reason(s):</strong> ${reasonSummary}.</p>
      <p style="color:#b45309;font-weight:600;">⚠️ Commission will NOT be paid until documentation is complete or an admin overrides this flag.</p>
      ${documentation_notes ? `<p><strong>Notes:</strong> ${documentation_notes}</p>` : ''}
    `;

    const recipientEmails = new Set();

    // Notify sales rep
    if (quote.sales_rep_email) {
      recipientEmails.add(quote.sales_rep_email);
    }

    // Admins, sales managers, finance and contract admins stay on the in-app
    // notification list only — a flagged documentation status no longer emails
    // them.
    for (const u of eligibleAdminUsers) {
      if (u.email) recipientEmails.add(u.email);
    }

    const emailRecipients = quote.sales_rep_email ? [quote.sales_rep_email] : [];

    // Send emails via Resend
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    for (const email of emailRecipients) {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'Tri Coast Renovations <noreply@tricoast-os.com>',
          to: [email],
          subject,
          html: htmlBody,
        }),
      });
    }

    // Create in-app notifications
    for (const email of recipientEmails) {
      await base44.asServiceRole.entities.Notification.create({
        user_email: email,
        quote_id,
        quote_number: quote.quote_number,
        type: 'scheduling',
        message,
        read: false,
      });
    }

    return Response.json({ success: true, notified: [...recipientEmails], emailed: emailRecipients });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});