import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';

// Fires when a RoughMaterialList flips to "approved". Alerts purchasing
// (po_orderer role) with an in-app notification AND an email.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { event, data, old_data } = await req.json();

    if (event?.type !== 'update' || event?.entity_name !== 'RoughMaterialList') {
      return Response.json({ skipped: 'Not a RoughMaterialList update' });
    }
    // Only on the unapproved -> approved transition.
    if (data?.status !== 'approved' || old_data?.status === 'approved') {
      return Response.json({ skipped: 'Not a new approval' });
    }

    const listId = data?.id || event?.entity_id;
    const quoteNumber = data.quote_number || '';
    const customerName = data.customer_name || 'Customer';
    const approvedBy = data.approved_by || 'a Project Manager';
    const isDelta = !!data.is_delta;
    const itemCount = data.item_count || 0;

    let quoteId = data.quote_id || null;
    if (!quoteId && quoteNumber) {
      const qs = await base44.asServiceRole.entities.Quote.filter({ quote_number: quoteNumber });
      quoteId = qs[0]?.id || null;
    }

    const recipients = await base44.asServiceRole.entities.User.filter({ role: 'po_orderer' });

    const message = `Rough materials ${isDelta ? '(scope-change delta) ' : ''}approved for ${customerName}${quoteNumber ? ` (${quoteNumber})` : ''} by ${approvedBy} — ready to order`;

    await Promise.all(recipients.map((u: any) =>
      base44.asServiceRole.entities.Notification.create({
        user_email: u.email,
        type: 'po_message',
        message,
        quote_id: quoteId || undefined,
        quote_number: quoteNumber,
        read: false,
      }).catch((e: Error) => console.error('Notification error:', e.message))
    ));

    const appUrl = 'https://tricoast-os.com';
    const subject = `Rough Materials Approved — ${quoteNumber} (${customerName})`;
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: #1B2A4A; padding: 20px; border-radius: 8px 8px 0 0;">
          <h1 style="color: white; margin: 0; font-size: 20px;">Rough Materials Approved</h1>
          <p style="color: #93c5fd; margin: 5px 0 0 0; font-size: 14px;">Ready for purchasing · ${quoteNumber}</p>
        </div>
        <div style="background: #f8fafc; padding: 24px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 8px 8px;">
          <p style="color: #374151; font-size: 15px;">
            The rough materials list${isDelta ? ' (scope-change delta)' : ''} for <strong>${customerName}</strong> has been approved by <strong>${approvedBy}</strong> and is ready to be ordered.
          </p>
          <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">
            <table style="width: 100%; border-collapse: collapse;">
              <tr><td style="padding: 6px 0; color: #6b7280; font-size: 14px;"><strong>Customer:</strong></td><td style="padding: 6px 0; font-size: 14px;">${customerName}</td></tr>
              <tr><td style="padding: 6px 0; color: #6b7280; font-size: 14px;"><strong>Quote #:</strong></td><td style="padding: 6px 0; font-size: 14px; font-family: monospace;">${quoteNumber}</td></tr>
              <tr><td style="padding: 6px 0; color: #6b7280; font-size: 14px;"><strong>Items:</strong></td><td style="padding: 6px 0; font-size: 14px;">${itemCount}</td></tr>
              <tr><td style="padding: 6px 0; color: #6b7280; font-size: 14px;"><strong>Approved by:</strong></td><td style="padding: 6px 0; font-size: 14px;">${approvedBy}</td></tr>
            </table>
          </div>
          <div style="text-align: center; margin: 24px 0;">
            <a href="${appUrl}/purchasing" style="display: inline-block; padding: 12px 28px; background: #F26522; color: white; text-decoration: none; border-radius: 6px; font-weight: 700; font-size: 14px;">
              Open Purchasing Dashboard
            </a>
          </div>
        </div>
      </div>`;

    await Promise.all(recipients.map((u: any) =>
      base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
        to: u.email,
        subject,
        body: html,
      }).catch((e: Error) => console.error('Email error:', e.message))
    ));

    const ccEmails = await getNotificationCCEmails(base44);
    await Promise.all(ccEmails.map((email: string) =>
      base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
        to: email,
        subject: `[CC] ${subject}`,
        body: html,
      }).catch((e: Error) => console.error('CC email error:', e.message))
    ));

    return Response.json({ success: true, list_id: listId, notified: recipients.length });
  } catch (error) {
    console.error('notifyPurchasingRoughMaterialsApproved error:', error);
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
});