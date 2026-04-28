import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const { event, data, old_data } = await req.json();

        if (!data) {
            return Response.json({ status: 'skipped', message: 'No data provided.' });
        }

        // Only handle create and update
        if (!['create', 'update'].includes(event.type)) {
            return Response.json({ status: 'skipped', message: 'Irrelevant event type.' });
        }

        // Get all users with the 'po_orderer' role
        const poOrderers = await base44.asServiceRole.entities.User.filter({ role: 'po_orderer' });

        if (!poOrderers || poOrderers.length === 0) {
            return Response.json({ status: 'success', message: 'No PO orderer users to notify.' });
        }

        const materialName = data.material || 'Unknown material';
        const quoteId = data.quote_id || null;

        // Fetch quote to get customer name and quote number
        let quoteNumber = null;
        let customerName = null;
        if (quoteId) {
            try {
                const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
                quoteNumber = quote?.quote_number || null;
                customerName = quote?.customer_name || null;
            } catch (_) {}
        }

        const quoteRef = quoteNumber ? `${quoteNumber}` : quoteId ? `Quote ID: ${quoteId}` : null;
        const customerRef = customerName ? ` — ${customerName}` : '';

        let message = '';
        if (event.type === 'create') {
            message = `New material added: "${materialName}"${quoteRef ? ` (${quoteRef}${customerRef})` : ''}.`;
        } else {
            message = `Material "${materialName}" was updated${quoteRef ? ` (${quoteRef}${customerRef})` : ''}.`;
        }

        // Create a notification for each PO orderer
        for (const poOrderer of poOrderers) {
            await base44.asServiceRole.entities.Notification.create({
                user_email: poOrderer.email,
                type: 'po_message',
                message,
                quote_id: quoteId || undefined,
                line_item_name: materialName,
                read: false,
            });
        }

        return Response.json({ status: 'success', message: `Notified ${poOrderers.length} PO orderer(s).` });

    } catch (error) {
        console.error('notifyPOOrderers error:', error);
        return Response.json({ status: 'error', message: error.message }, { status: 500 });
    }
});