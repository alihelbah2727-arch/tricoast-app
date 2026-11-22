import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const user = await base44.auth.me();
        if (!user) {
            return Response.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { quote_id } = await req.json();
        if (!quote_id) {
            return Response.json({ error: 'quote_id is required' }, { status: 400 });
        }

        // Fetch quote, materials, and attachments
        const [quote, materials, attachments] = await Promise.all([
            base44.asServiceRole.entities.Quote.get(quote_id),
            base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id }),
            base44.asServiceRole.entities.QuoteAttachment.filter({ quote_id }),
        ]);

        if (!quote) {
            return Response.json({ error: 'Quote not found' }, { status: 404 });
        }

        // Check all materials have name, SKU, and a price
        const allMaterialsComplete = materials.length > 0 && materials.every(m =>
            m.material && m.sku && ((m.unit_price || 0) > 0 || (m.material_allowance || 0) > 0)
        );

        // Check at least one drawing or photo
        const hasDrawingOrPhoto = attachments.some(a =>
            a.attachment_type === 'Drawing' || a.attachment_type === 'Photo'
        );

        if (!allMaterialsComplete) {
            return Response.json({ error: 'Not all materials have a name, SKU, and price/allowance.' }, { status: 400 });
        }
        if (!hasDrawingOrPhoto) {
            return Response.json({ error: 'At least one Drawing or Photo attachment is required.' }, { status: 400 });
        }

        // Fetch all PO orderers
        const poOrderers = await base44.asServiceRole.entities.User.filter({ role: 'po_orderer' });
        const eligiblePoOrderers = await filterRecipientsByNotificationRule(base44, 'materials_complete', poOrderers);
        if (eligiblePoOrderers.length === 0) {
            return Response.json({ success: true, notified: 0, message: 'Materials-complete notification disabled by notification rules.' });
        }

        const quoteNumber = quote.quote_number || quote_id;
        const customerName = quote.customer_name || '';
        const message = `Materials complete for quote ${quoteNumber} — ${customerName}. All materials have name, SKU, and pricing. Ready for purchase order.`;

        // Send in-app notifications + emails
        await Promise.all(eligiblePoOrderers.map(async (u) => {
            // In-app notification
            await base44.asServiceRole.entities.Notification.create({
                user_email: u.email,
                type: 'materials_complete',
                message,
                quote_id,
                quote_number: quoteNumber,
                read: false,
            });

            // Email notification
            await base44.asServiceRole.integrations.Core.SendEmail({
                to: u.email,
                subject: `Materials Complete – Quote ${quoteNumber} (${customerName})`,
                body: `
                    <div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#333;">
                        <h2 style="color:#1B2A4A;">Materials Ready for Purchase Order</h2>
                        <p>${message}</p>
                        <table style="border-collapse:collapse;width:100%;margin-top:16px;">
                            <tr><td style="padding:6px 12px;background:#f6f7f8;font-weight:600;width:140px;">Quote #</td><td style="padding:6px 12px;border-bottom:1px solid #eee;">${quoteNumber}</td></tr>
                            <tr><td style="padding:6px 12px;background:#f6f7f8;font-weight:600;">Customer</td><td style="padding:6px 12px;border-bottom:1px solid #eee;">${customerName}</td></tr>
                            <tr><td style="padding:6px 12px;background:#f6f7f8;font-weight:600;">Renovation</td><td style="padding:6px 12px;border-bottom:1px solid #eee;">${quote.renovation_type || '—'}</td></tr>
                            <tr><td style="padding:6px 12px;background:#f6f7f8;font-weight:600;">Materials</td><td style="padding:6px 12px;border-bottom:1px solid #eee;">${materials.length} line item(s)</td></tr>
                            <tr><td style="padding:6px 12px;background:#f6f7f8;font-weight:600;">Alerted by</td><td style="padding:6px 12px;">${user.full_name || user.email}</td></tr>
                        </table>
                        <p style="margin-top:20px;color:#888;font-size:12px;">Please log in to the app to view the full materials list and create a purchase order.</p>
                    </div>
                `,
            });
        }));

        // Mark quote as notified
        await base44.asServiceRole.entities.Quote.update(quote_id, { materials_completion_notified: true });

        // Send to global CC emails
        const ccEmails = await getNotificationCCEmails(base44);
        for (const ccEmail of ccEmails) {
            await base44.asServiceRole.integrations.Core.SendEmail({
                to: ccEmail,
                subject: `[CC] Materials Complete – Quote ${quoteNumber} (${customerName})`,
                body: `<p>${message}</p><p style="color:#888;font-size:12px;">This is a CC copy of an automated Tri Coast notification.</p>`,
            }).catch(e => console.error('CC email error:', e.message));
        }

        return Response.json({ success: true, notified: eligiblePoOrderers.length });

    } catch (error) {
        console.error('notifyMaterialsCompletion error:', error);
        return Response.json({ error: error.message }, { status: 500 });
    }
});