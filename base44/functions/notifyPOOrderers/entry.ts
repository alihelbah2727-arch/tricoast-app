import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const { event, data, old_data } = await req.json();

        if (!data || !['create', 'update'].includes(event.type)) {
            return Response.json({ status: 'skipped', message: 'Irrelevant event.' });
        }

        const quoteId = data.quote_id || null;
        if (!quoteId) {
            return Response.json({ status: 'skipped', message: 'No quote_id on material line item.' });
        }

        // Fetch quote — only notify for Sold quotes
        const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
        const soldStatuses = ['Sold', 'Sold Paid in Full', 'Ready for Scheduling'];
        if (!quote || !soldStatuses.includes(quote.status)) {
            return Response.json({ status: 'skipped', message: `Quote status is "${quote?.status}" — not a sold quote.` });
        }

        // Get PO orderers and admins
        const [poOrderers, admins] = await Promise.all([
            base44.asServiceRole.entities.User.filter({ role: 'po_orderer' }),
            base44.asServiceRole.entities.User.filter({ role: 'admin' }),
        ]);

        const recipients = [...poOrderers, ...admins].filter(
            (u, i, arr) => arr.findIndex(x => x.email === u.email) === i
        );

        if (recipients.length === 0) {
            return Response.json({ status: 'success', message: 'No recipients to notify.' });
        }

        const isCreate = event.type === 'create';
        const materialName = data.material || 'Unknown material';
        const quoteNumber = quote.quote_number || quoteId;
        const customerName = quote.customer_name || '';

        // Build change details
        const qty = data.quantity ?? 1;
        const oldQty = old_data?.quantity ?? null;
        const unitPrice = data.unit_price ?? 0;
        const oldUnitPrice = old_data?.unit_price ?? null;
        const allowance = data.material_allowance ?? 0;
        const oldAllowance = old_data?.material_allowance ?? null;
        const vendor = data.vendor_name || '';
        const sku = data.sku || '';
        const source = data.source || '';
        const eta = data.eta || '';
        const description = data.description || '';

        // In-app notification message
        const inAppMessage = isCreate
            ? `New material added to sold quote ${quoteNumber} (${customerName}): "${materialName}"`
            : `Material "${materialName}" updated on sold quote ${quoteNumber} (${customerName})`;

        // Email HTML body
        const changeRows = isCreate ? `
            <tr><td style="padding:6px 12px;color:#555;">Material</td><td style="padding:6px 12px;font-weight:600;">${materialName}</td></tr>
            ${description ? `<tr><td style="padding:6px 12px;color:#555;">Description</td><td style="padding:6px 12px;">${description}</td></tr>` : ''}
            ${vendor ? `<tr><td style="padding:6px 12px;color:#555;">Vendor</td><td style="padding:6px 12px;">${vendor}</td></tr>` : ''}
            ${sku ? `<tr><td style="padding:6px 12px;color:#555;">SKU</td><td style="padding:6px 12px;">${sku}</td></tr>` : ''}
            ${source ? `<tr><td style="padding:6px 12px;color:#555;">Source</td><td style="padding:6px 12px;">${source}</td></tr>` : ''}
            ${eta ? `<tr><td style="padding:6px 12px;color:#555;">ETA</td><td style="padding:6px 12px;">${eta}</td></tr>` : ''}
            <tr><td style="padding:6px 12px;color:#555;">Quantity</td><td style="padding:6px 12px;">${qty}</td></tr>
            <tr><td style="padding:6px 12px;color:#555;">Unit Price</td><td style="padding:6px 12px;">$${Number(unitPrice).toFixed(2)}</td></tr>
            <tr><td style="padding:6px 12px;color:#555;">Allowance</td><td style="padding:6px 12px;">$${Number(allowance).toFixed(2)}</td></tr>
        ` : `
            <tr><td style="padding:6px 12px;color:#555;">Material</td><td style="padding:6px 12px;font-weight:600;">${materialName}</td></tr>
            ${description ? `<tr><td style="padding:6px 12px;color:#555;">Description</td><td style="padding:6px 12px;">${description}</td></tr>` : ''}
            ${vendor ? `<tr><td style="padding:6px 12px;color:#555;">Vendor</td><td style="padding:6px 12px;">${vendor}</td></tr>` : ''}
            ${sku ? `<tr><td style="padding:6px 12px;color:#555;">SKU</td><td style="padding:6px 12px;">${sku}</td></tr>` : ''}
            ${source ? `<tr><td style="padding:6px 12px;color:#555;">Source</td><td style="padding:6px 12px;">${source}</td></tr>` : ''}
            ${eta ? `<tr><td style="padding:6px 12px;color:#555;">ETA</td><td style="padding:6px 12px;">${eta}</td></tr>` : ''}
            <tr>
                <td style="padding:6px 12px;color:#555;">Quantity</td>
                <td style="padding:6px 12px;">${oldQty !== null && oldQty !== qty ? `<span style="text-decoration:line-through;color:#aaa;margin-right:6px;">${oldQty}</span>` : ''}${qty}</td>
            </tr>
            <tr>
                <td style="padding:6px 12px;color:#555;">Unit Price</td>
                <td style="padding:6px 12px;">${oldUnitPrice !== null && oldUnitPrice !== unitPrice ? `<span style="text-decoration:line-through;color:#aaa;margin-right:6px;">$${Number(oldUnitPrice).toFixed(2)}</span>` : ''}$${Number(unitPrice).toFixed(2)}</td>
            </tr>
            <tr>
                <td style="padding:6px 12px;color:#555;">Allowance</td>
                <td style="padding:6px 12px;">${oldAllowance !== null && oldAllowance !== allowance ? `<span style="text-decoration:line-through;color:#aaa;margin-right:6px;">$${Number(oldAllowance).toFixed(2)}</span>` : ''}$${Number(allowance).toFixed(2)}</td>
            </tr>
        `;

        const actionLabel = isCreate ? 'Material Added' : 'Material Updated';
        const badgeColor = isCreate ? '#16a34a' : '#1B6CA8';

        const emailBody = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
            <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
                <h2 style="color:white;margin:0;font-size:18px;">Material Line Item ${actionLabel}</h2>
                <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Sold Quote Notification — Tri Coast Renovations</p>
            </div>
            <div style="background:#f8f9fa;padding:16px 28px;border-bottom:1px solid #e5e7eb;">
                <span style="background:${badgeColor};color:white;padding:3px 10px;border-radius:20px;font-size:12px;font-weight:700;">${actionLabel}</span>
                <span style="margin-left:10px;font-size:13px;color:#555;">Quote: <strong>${quoteNumber}</strong> — ${customerName}</span>
            </div>
            <div style="background:white;padding:20px 28px;">
                <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;">
                    <thead>
                        <tr style="background:#f1f5f9;">
                            <th style="padding:8px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#888;letter-spacing:0.5px;width:40%;">Field</th>
                            <th style="padding:8px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#888;letter-spacing:0.5px;">Value</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr><td style="padding:6px 12px;color:#555;">Quote Number</td><td style="padding:6px 12px;font-weight:600;">${quoteNumber}</td></tr>
                        <tr style="background:#f9fafb;"><td style="padding:6px 12px;color:#555;">Customer</td><td style="padding:6px 12px;">${customerName}</td></tr>
                        <tr><td style="padding:6px 12px;color:#555;">Quote Status</td><td style="padding:6px 12px;">${quote.status}</td></tr>
                        <tr style="background:#f9fafb;">${changeRows}</tr>
                    </tbody>
                </table>
            </div>
            <div style="background:#f8f9fa;padding:14px 28px;border-radius:0 0 8px 8px;border-top:1px solid #e5e7eb;font-size:11px;color:#999;text-align:center;">
                Tri Coast Renovations • Automated notification
            </div>
        </div>`;

        // Send in-app notifications + emails to all recipients
        const emailTo = recipients.map(u => u.email);

        await Promise.all([
            ...recipients.map(u =>
                base44.asServiceRole.entities.Notification.create({
                    user_email: u.email,
                    type: 'po_message',
                    message: inAppMessage,
                    quote_id: quoteId,
                    quote_number: quoteNumber,
                    line_item_name: materialName,
                    read: false,
                })
            ),
            base44.asServiceRole.integrations.Core.SendEmail({
                from_name: 'Tri Coast Renovations',
                to: emailTo[0],
                subject: `[${actionLabel}] ${quoteNumber} — ${customerName}`,
                body: emailBody,
            }),
            ...emailTo.slice(1).map(email =>
                base44.asServiceRole.integrations.Core.SendEmail({
                    from_name: 'Tri Coast Renovations',
                    to: email,
                    subject: `[${actionLabel}] ${quoteNumber} — ${customerName}`,
                    body: emailBody,
                })
            ),
        ]);

        return Response.json({ status: 'success', message: `Notified ${recipients.length} recipient(s).` });

    } catch (error) {
        console.error('notifyPOOrderers error:', error);
        return Response.json({ status: 'error', message: error.message }, { status: 500 });
    }
});