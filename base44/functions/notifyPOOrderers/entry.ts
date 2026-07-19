import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const { event, data } = await req.json();

        if (!data || !['create', 'update', 'delete'].includes(event.type)) {
            return Response.json({ status: 'skipped', message: 'Irrelevant event.' });
        }

        const quoteId = data.quote_id || null;
        if (!quoteId) {
            return Response.json({ status: 'skipped', message: 'No quote_id on material line item.' });
        }

        // Fetch quote — only act on sold quotes with a confirmed start date
        const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
        const soldStatuses = ['Sold', 'Sold Paid in Full', 'Ready for Scheduling'];
        if (!quote || !soldStatuses.includes(quote.status)) {
            return Response.json({ status: 'skipped', message: `Quote status is "${quote?.status}" — not a sold quote.` });
        }

        // Only notify PO orderers once a confirmed start date has been set
        if (!quote.called_confirmed_start && !quote.job_start_date) {
            return Response.json({ status: 'skipped', message: 'No confirmed start date yet — skipping PO notification.' });
        }

        const materialName = data.material || 'Unknown material';
        const quoteNumber = quote.quote_number || quoteId;
        const customerName = quote.customer_name || '';
        const inAppMessage = event.type === 'create'
            ? `New material added to sold quote ${quoteNumber} (${customerName}): "${materialName}"`
            : event.type === 'delete'
            ? `Material "${materialName}" removed from sold quote ${quoteNumber} (${customerName})`
            : `Material "${materialName}" updated on sold quote ${quoteNumber} (${customerName})`;

        // Send in-app notifications only — email is handled by daily digest
        const recipients = await base44.asServiceRole.entities.User.filter({ role: 'po_orderer' });
        await Promise.all(
            recipients.map(u =>
                base44.asServiceRole.entities.Notification.create({
                    user_email: u.email,
                    type: 'po_message',
                    message: inAppMessage,
                    quote_id: quoteId,
                    quote_number: quoteNumber,
                    line_item_name: materialName,
                    read: false,
                })
            )
        );

        return Response.json({ status: 'success', message: `In-app notifications sent to ${recipients.length} recipient(s). Email queued for daily digest.` });

    } catch (error) {
        console.error('notifyPOOrderers error:', error);
        return Response.json({ status: 'error', message: error.message }, { status: 500 });
    }
});