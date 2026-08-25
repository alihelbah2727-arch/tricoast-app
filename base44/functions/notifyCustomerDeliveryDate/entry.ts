import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';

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

    const { quoteId, deliveryDate } = await req.json();
    if (!quoteId || !deliveryDate) {
      return Response.json({ error: 'Missing quoteId or deliveryDate' }, { status: 400 });
    }

    const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    const deliveryFormatted = formatDate(deliveryDate);
    const startDateText = quote.job_start_date ? formatDate(quote.job_start_date) : 'Not yet set';
    const orderMaterialsBy = quote.job_start_date ? subtractDays(quote.job_start_date, 3) : 'TBD once start date set';

    // Sync the customer delivery date onto all material orders linked to this quote
    // so the Purchasing hub's "Expected" delivery date is populated automatically.
    let syncedOrders = 0;
    try {
      const linkedOrders = await base44.asServiceRole.entities.MaterialOrder.filter({ quote_id: quoteId });
      if (linkedOrders && linkedOrders.length) {
        const toUpdate = linkedOrders.filter(o => (o.delivery_date || '') !== deliveryDate);
        if (toUpdate.length) {
          await base44.asServiceRole.entities.MaterialOrder.bulkUpdate(
            toUpdate.map(o => ({ id: o.id, delivery_date: deliveryDate }))
          );
          syncedOrders = toUpdate.length;
        }
      }
    } catch (syncErr) {
      console.error('notifyCustomerDeliveryDate: material order sync failed:', syncErr);
    }

    const [poOrderers, admins] = await Promise.all([
      base44.asServiceRole.entities.User.filter({ role: 'po_orderer' }),
      base44.asServiceRole.entities.User.filter({ role: 'admin' }),
    ]);
    const recipientSet = new Set();
    [...poOrderers, ...admins].forEach(u => { if (u.email) recipientSet.add(u.email); });
    const ccEmails = await getNotificationCCEmails(base44);
    ccEmails.forEach(e => recipientSet.add(e));
    const recipients = [...recipientSet];

    if (recipients.length === 0) {
      return Response.json({ success: true, message: 'No purchasing recipients configured.', notified: 0 });
    }

    const message = `📅 Customer delivery date set for ${quote.customer_name || '—'} (${quote.quote_number || quoteId}): ${deliveryFormatted}. Job start: ${startDateText}.`;
    const subject = `📦 Customer Delivery Date Set — ${quote.customer_name || '—'} (${quote.quote_number || quoteId}) due ${deliveryFormatted}`;
    const emailBody = `
    <div style="font-family:Arial,sans-serif;max-width:650px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
        <h2 style="color:white;margin:0;font-size:18px;">📦 Customer Delivery Date Set</h2>
        <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Purchasing notification — Tri Coast Renovations</p>
      </div>
      <div style="background:#fff8ed;padding:14px 28px;border-bottom:2px solid #f97316;">
        <p style="margin:0;font-size:14px;color:#b45309;">
          <strong>Heads up:</strong> Scheduling has captured a customer-requested delivery date of <strong>${deliveryFormatted}</strong>.
          Please plan material purchasing accordingly so materials are on-site ahead of the job start.
        </p>
      </div>
      <div style="background:white;padding:20px 28px;">
        <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;font-size:13px;">
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;width:40%;">Quote #</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;">${quote.quote_number || quoteId}</td></tr>
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Customer</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${quote.customer_name || '—'}</td></tr>
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Address</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${quote.customer_address || '—'}</td></tr>
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#fffbeb;color:#b45309;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Customer Delivery Date</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#fffbeb;color:#b45309;font-weight:600;">${deliveryFormatted}</td></tr>
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Job Start Date</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${startDateText}</td></tr>
          <tr><td style="padding:8px 12px;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Order Materials By</td><td style="padding:8px 12px;font-weight:600;">${orderMaterialsBy}</td></tr>
        </table>
      </div>
      <div style="background:#f8f9fa;padding:14px 28px;border-radius:0 0 8px 8px;border-top:1px solid #e5e7eb;font-size:11px;color:#999;text-align:center;">
        Tri Coast Renovations • Automated Purchasing Notification
      </div>
    </div>`;

    await Promise.all([
      ...recipients.map(u =>
        base44.asServiceRole.entities.Notification.create({
          user_email: u,
          quote_id: quoteId,
          quote_number: quote.quote_number,
          type: 'po_message',
          message,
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
      success: true,
      message: `Purchasing notified of customer delivery date (${deliveryFormatted}) — ${recipients.length} recipient(s).`,
      notified: recipients.length,
      syncedMaterialOrders: syncedOrders,
    });
  } catch (error) {
    console.error('notifyCustomerDeliveryDate error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}