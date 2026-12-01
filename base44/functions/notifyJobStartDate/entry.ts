import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';
import { buildConfirmedStartDateEmail } from '../../shared/customerStartDateEmail.ts';

// The automatic confirmed start date email is turned off for now. Internal
// notifications (purchasing, finance) still go out, and the customer email can
// still be sent by hand from the scheduling hub's "Send Confirmation Email".
const SEND_CONFIRMED_START_DATE_EMAIL = false;

function formatDate(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
}

function subtractDays(dateStr, days) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { quoteId, startDate, customerOnly } = await req.json();
    if (!quoteId || !startDate) {
      return Response.json({ error: 'Missing quoteId or startDate' }, { status: 400 });
    }

    const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    const startDateFormatted = formatDate(startDate);
    const materialOrderDate = subtractDays(startDate, 3);

    // The automatic customer email is off for now, so saving a start date only
    // notifies the internal teams.
    const customerEmail = String(quote.customer_email || '').trim();
    let customerResult: { sent: boolean; to?: string; reason?: string } = { sent: false, reason: 'disabled' };
    if (SEND_CONFIRMED_START_DATE_EMAIL && customerEmail) {
      // Only a real clock time belongs in the "between …" sentence; a preset
      // label such as "All day" would read wrong, so the template's arrival
      // window is used instead.
      const deliveryWindow = [quote.customer_delivery_time, quote.customer_delivery_time_end]
        .filter((v: unknown) => typeof v === 'string' && v.includes(':'))
        .join(' – ');
      const { subject: customerSubject, body: customerBody } = buildConfirmedStartDateEmail({
        customerName: quote.customer_name,
        startDateStr: startDateFormatted,
        renovationType: quote.renovation_type,
        quoteNumber: quote.quote_number || quoteId,
        timeInterval: deliveryWindow,
        senderName: user.full_name || user.email,
      });
      try {
        await base44.asServiceRole.integrations.Core.SendEmail({
          from_name: 'TriCoast Renovations',
          to: customerEmail,
          subject: customerSubject,
          body: customerBody,
          category: 'transactional',
        });
        customerResult = { sent: true, to: customerEmail };
        try {
          await base44.asServiceRole.entities.EmailLog.create({
            type: 'general',
            direction: 'outbound',
            recipient_email: customerEmail,
            recipients: customerEmail,
            customer_name: quote.customer_name || '',
            subject: customerSubject,
            sent_by_email: user.email,
            status: 'sent',
            sent_at: new Date().toISOString(),
            details: `Confirmed start date ${startDateFormatted} — ${quote.quote_number || quoteId}`,
          });
        } catch (logErr) {
          console.error('Start date email log failed:', logErr);
        }
      } catch (mailErr) {
        console.error('Customer start date email failed:', mailErr);
        customerResult = { sent: false, reason: (mailErr as Error).message };
      }
    }

    const customerNote = customerResult.sent
      ? 'customer emailed'
      : customerResult.reason === 'disabled'
        ? 'customer email turned off'
        : customerResult.reason === 'no_customer_email'
          ? 'no customer email on file'
          : 'customer email failed';

    // Callers that already ran their own internal alerts (the scheduling dialogs
    // notify purchasing and finance per trade) only need the customer email, so
    // they must not trigger a second round of internal notifications.
    if (customerOnly) {
      return Response.json({
        success: true,
        message: `Confirmed start date ${startDateFormatted} — ${customerNote}`,
        notified: 0,
        customer: customerResult,
      });
    }

    const poOrderers = await base44.asServiceRole.entities.User.filter({ role: 'po_orderer' });
    const recipients = poOrderers.filter(
      (u, i, arr) => arr.findIndex(x => x.email === u.email) === i
    );

    // Finance users are also notified when a job start date is set (mirrors the
    // notifyTradeScheduled "Labour" flow from the scope-panel scheduling dialog)
    // so they can verify the 2nd payment. This covers the scheduling-grid column
    // path, which previously only alerted purchasing.
    const financeUsers = await base44.asServiceRole.entities.User.filter({ role: { $in: ['admin', 'finance', 'contract_admin'] } });
    const financeRecipients = financeUsers.filter(
      (u, i, arr) => arr.findIndex(x => x.email === u.email) === i
    );

    if (recipients.length === 0 && financeRecipients.length === 0) {
      return Response.json({ success: true, message: `Start date ${startDateFormatted} saved — ${customerNote}; no internal recipients configured.`, notified: 0, customer: customerResult });
    }

    const eligibleRecipients = await filterRecipientsByNotificationRule(base44, 'job_start_date', recipients);
    const eligibleFinance = await filterRecipientsByNotificationRule(base44, 'job_start_date', financeRecipients);
    if (eligibleRecipients.length === 0 && eligibleFinance.length === 0) {
      return Response.json({ success: true, message: `Start date ${startDateFormatted} saved — ${customerNote}; internal notification disabled by notification rules.`, notified: 0, customer: customerResult });
    }

    const message = `📅 Job start date set for ${quote.customer_name || '—'} (${quote.quote_number || quoteId}): ${startDateFormatted}. Please ensure all materials are ordered by ${materialOrderDate} (3 days prior).`;

    const subject = `📅 Job Start Date Set — ${quote.customer_name || '—'} (${quote.quote_number || quoteId}) starts ${startDateFormatted}`;
    const emailBody = `
    <div style="font-family:Arial,sans-serif;max-width:650px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
        <h2 style="color:white;margin:0;font-size:18px;">📅 Job Start Date Set</h2>
        <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Purchasing notification — Tri Coast Renovations</p>
      </div>
      <div style="background:#fff8ed;padding:14px 28px;border-bottom:2px solid #f97316;">
        <p style="margin:0;font-size:14px;color:#b45309;">
          <strong>Action Required:</strong> A job start date has been set for <strong>${startDateFormatted}</strong>.
          Please ensure all materials are ordered and confirmed for delivery by <strong>${materialOrderDate}</strong> (3 days prior).
        </p>
      </div>
      <div style="background:white;padding:20px 28px;">
        <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;font-size:13px;">
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;width:40%;">Quote #</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;">${quote.quote_number || quoteId}</td></tr>
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Customer</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${quote.customer_name || '—'}</td></tr>
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Address</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${quote.customer_address || '—'}</td></tr>
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Start Date</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;">${startDateFormatted}</td></tr>
          <tr><td style="padding:8px 12px;background:#fffbeb;color:#b45309;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Order Materials By</td><td style="padding:8px 12px;background:#fffbeb;color:#b45309;font-weight:600;">${materialOrderDate}</td></tr>
        </table>
      </div>
      <div style="background:#f8f9fa;padding:14px 28px;border-radius:0 0 8px 8px;border-top:1px solid #e5e7eb;font-size:11px;color:#999;text-align:center;">
        Tri Coast Renovations • Automated Purchasing Notification
      </div>
    </div>`;

    const financeMessage = `💳 Finance: Please verify the 2nd payment for ${quote.customer_name || '—'} (${quote.quote_number || quoteId}). Job is scheduled to start ${startDateFormatted}.`;

    await Promise.all([
      ...eligibleRecipients.map(u =>
        base44.asServiceRole.entities.Notification.create({
          user_email: u.email,
          quote_id: quoteId,
          quote_number: quote.quote_number,
          type: 'po_message',
          message,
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
      ...eligibleFinance.map(u =>
        base44.asServiceRole.entities.Notification.create({
          user_email: u.email,
          quote_id: quoteId,
          quote_number: quote.quote_number,
          type: 'scheduling',
          message: financeMessage,
          read: false,
        })
      ),
    ]);

    return Response.json({
      success: true,
      message: `Start date ${startDateFormatted} saved — ${customerNote}, ${eligibleRecipients.length} purchasing and ${eligibleFinance.length} finance notified.`,
      notified: eligibleRecipients.length + eligibleFinance.length,
      customer: customerResult,
    });
  } catch (error) {
    console.error('notifyJobStartDate error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}