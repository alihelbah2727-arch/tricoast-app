import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';
import { filterRecipientsByQuoteDistrict } from '../../shared/districtRecipients.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const isAuthenticated = await base44.auth.isAuthenticated();
    if (!isAuthenticated) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { data, old_data } = body;

    const newEta = data?.eta;
    const oldEta = old_data?.eta;

    // Only proceed if eta actually changed and there was a previous eta set
    if (!newEta || !oldEta || newEta === oldEta) {
      return Response.json({ skipped: true, reason: 'No meaningful ETA change' });
    }

    const reason = data?.reason || data?.eta_change_reason;
    const materialName = data?.material || 'Unknown material';
    const quoteId = data?.quote_id;

    // Get quote details for context
    let quoteContext = '';
    let quoteNumber = '';
    let customerName = '';
    let etaQuote = null;
    if (quoteId) {
      const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
      const quote = quotes[0];
      etaQuote = quote || null;
      if (quote) {
        quoteNumber = quote.quote_number || '';
        customerName = quote.customer_name || '';
        quoteContext = ` for quote ${quoteNumber} (${customerName})`;
      }
    }

    const formatDate = (d) => {
      try {
        return new Date(d + 'T12:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
      } catch { return d; }
    };

    const oldFormatted = formatDate(oldEta);
    const newFormatted = formatDate(newEta);
    const reasonText = reason ? `"${reason}"` : 'No reason provided';

    const notificationMessage = `📦 Online order ETA changed for "${materialName}"${quoteContext}. Previous ETA: ${oldFormatted} → New ETA: ${newFormatted}. Reason: ${reasonText}`;

    // Get all scheduling and admin users
    const allUsers = await base44.asServiceRole.entities.User.list();
    const schedulingUsers = allUsers.filter(u => u.role === 'scheduling' || u.role === 'admin');
    const ruleFiltered = await filterRecipientsByNotificationRule(base44, 'eta_changed', schedulingUsers);
    const eligibleSchedulingUsers = etaQuote ? filterRecipientsByQuoteDistrict(ruleFiltered, etaQuote) : ruleFiltered;

    // 1. In-app notifications
    const notifications = eligibleSchedulingUsers.map(u =>
      base44.asServiceRole.entities.Notification.create({
        user_email: u.email,
        quote_id: quoteId || null,
        type: 'eta_change',
        message: notificationMessage,
      })
    );
    await Promise.all(notifications);

    // 2. Email notifications via Resend
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    if (RESEND_API_KEY && eligibleSchedulingUsers.length > 0) {
      const emailHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: #f59e0b; padding: 16px 24px; border-radius: 8px 8px 0 0;">
            <h2 style="color: white; margin: 0; font-size: 18px;">⏰ Online Order ETA Changed</h2>
          </div>
          <div style="background: #fffbeb; border: 1px solid #fde68a; border-top: none; padding: 24px; border-radius: 0 0 8px 8px;">
            <p style="margin: 0 0 12px 0; font-size: 15px; font-weight: 600; color: #92400e;">
              ${materialName}
            </p>
            ${quoteNumber ? `<p style="margin: 0 0 12px 0; font-size: 13px; color: #78350f;">Quote: <strong>${quoteNumber}</strong>${customerName ? ` — ${customerName}` : ''}</p>` : ''}
            <div style="background: white; border: 1px solid #fde68a; border-radius: 6px; padding: 12px 16px; margin: 16px 0;">
              <p style="margin: 0 0 6px 0; font-size: 13px; color: #6b7280;">ETA Updated:</p>
              <p style="margin: 0; font-size: 14px;">
                <span style="text-decoration: line-through; color: #d97706;">${oldFormatted}</span>
                &nbsp;→&nbsp;
                <strong style="color: #1f2937;">${newFormatted}</strong>
              </p>
            </div>
            <div style="background: #fef3c7; border-left: 3px solid #f59e0b; padding: 10px 14px; border-radius: 4px;">
              <p style="margin: 0; font-size: 13px; color: #92400e;"><strong>Reason:</strong> ${reason || 'No reason provided'}</p>
            </div>
            <p style="margin: 20px 0 0 0; font-size: 12px; color: #9ca3af;">
              This is an automated notification from Tri Coast OS. Please review the Materials Status page for full details.
            </p>
          </div>
        </div>
      `;

      const emailPromises = eligibleSchedulingUsers
        .filter(u => u.email)
        .map(u =>
          fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${RESEND_API_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: 'Tri Coast OS <noreply@tricoas.ca>',
              to: u.email,
              subject: `ETA Change: ${materialName}${quoteNumber ? ` (${quoteNumber})` : ''}`,
              html: emailHtml,
            }),
          }).then(r => r.json()).catch(e => ({ error: e.message }))
        );

      const emailResults = await Promise.all(emailPromises);
      const emailErrors = emailResults.filter(r => r.error || r.statusCode >= 400);
      if (emailErrors.length > 0) {
        console.warn('Some ETA change emails failed:', JSON.stringify(emailErrors));
      }
    }

    // Send to global CC emails
    const ccEmails = await getNotificationCCEmails(base44);
    if (RESEND_API_KEY && ccEmails.length > 0) {
      await Promise.all(ccEmails.map(ccEmail =>
        fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: 'Tri Coast OS <noreply@tricoas.ca>',
            to: ccEmail,
            subject: `[CC] ETA Change: ${materialName}${quoteNumber ? ` (${quoteNumber})` : ''}`,
            html: `<p>${notificationMessage}</p><p style="color:#888;font-size:12px;">This is a CC copy of an automated Tri Coast notification.</p>`,
          }),
        }).catch(e => console.error('CC email error:', e.message))
      ));
    }

    console.log(`ETA change notified: ${notificationMessage}, recipients: ${schedulingUsers.length}`);
    return Response.json({ success: true, notified: eligibleSchedulingUsers.length });
  } catch (error) {
    console.error('notifyETAChange error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});