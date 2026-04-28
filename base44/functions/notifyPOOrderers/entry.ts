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

        let message = '';
        if (event.type === 'create') {
            message = `New material line item added: "${materialName}".`;
        } else {
            // Build a human-readable change summary
            const skipFields = ['updated_date', 'created_date', 'id', 'created_by'];
            const changes = [];
            if (old_data) {
                for (const key of Object.keys(data)) {
                    if (!skipFields.includes(key) && JSON.stringify(data[key]) !== JSON.stringify(old_data[key])) {
                        changes.push(`${key}: ${old_data[key]} → ${data[key]}`);
                    }
                }
            }
            message = `Material line item "${materialName}" was updated.`;
            if (changes.length > 0) {
                message += ` Changes: ${changes.join('; ')}.`;
            }
        }

        if (quoteId) {
            message += ` (Quote ID: ${quoteId})`;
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