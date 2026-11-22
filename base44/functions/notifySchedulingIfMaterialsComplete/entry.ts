import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const { event, data } = await req.json();

        if (!data || !data.quote_id) {
            return Response.json({ status: 'skipped', message: 'No quote_id in data.' });
        }

        const quoteId = data.quote_id;

        // Fetch the quote
        const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
        if (!quote) {
            return Response.json({ status: 'skipped', message: 'Quote not found.' });
        }

        // Only notify for Sold quotes
        if (quote.status !== 'Sold') {
            return Response.json({ status: 'skipped', message: 'Notification only sent for Sold quotes.' });
        }

        // Skip if already notified
        if (quote.scheduling_notified) {
            return Response.json({ status: 'skipped', message: 'Scheduling already notified for this quote.' });
        }

        // Fetch all material line items for this quote
        const materials = await base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quoteId });

        if (!materials || materials.length === 0) {
            return Response.json({ status: 'skipped', message: 'No materials found.' });
        }

        // Check that ALL materials have a material name, SKU, and unit_price > 0
        const allComplete = materials.every(m =>
            m.material && m.material.trim() !== '' &&
            m.sku && m.sku.trim() !== '' &&
            m.unit_price > 0
        );

        if (!allComplete) {
            return Response.json({ status: 'skipped', message: 'Not all materials have name, SKU, and unit price.' });
        }

        // Fetch service line items
        const services = await base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quoteId });

        // Mark scheduling-ready (materials complete) without changing the sold status.
        // Signed jobs stay "Sold" / "Sold Paid in Full"; readiness is tracked on scheduling_ready.
        await base44.asServiceRole.entities.Quote.update(quoteId, {
            scheduling_ready: true,
            scheduling_notified: true,
        });

        // Find all scheduling, PO orderer, and admin users
        const allUsers = await base44.asServiceRole.entities.User.list();
        const relevantUsers = allUsers.filter(u => ['scheduling', 'po_orderer', 'admin'].includes(u.role));

        if (!relevantUsers || relevantUsers.length === 0) {
            return Response.json({ status: 'success', message: 'Quote updated but no relevant users to notify.' });
        }

        const eligibleUsers = await filterRecipientsByNotificationRule(base44, 'scheduling_if_materials_complete', relevantUsers);
        if (eligibleUsers.length === 0) {
            return Response.json({ status: 'success', message: 'Quote updated; scheduling-complete notification disabled by notification rules.' });
        }

        const message = `Material list has been completed for ${quote.customer_name} — ${quote.sales_rep_name || 'Sales Rep'}. Quote #${quote.quote_number} is ready for scheduling.`;

        // Build email HTML
        const materialsRows = materials.map(m => `
            <tr>
                <td style="padding:8px;border:1px solid #e2e8f0;">${m.material || '—'}</td>
                <td style="padding:8px;border:1px solid #e2e8f0;">${m.sku || '—'}</td>
                <td style="padding:8px;border:1px solid #e2e8f0;">${m.quantity || 1}</td>
                <td style="padding:8px;border:1px solid #e2e8f0;">$${(m.unit_price || 0).toFixed(2)}</td>
                <td style="padding:8px;border:1px solid #e2e8f0;">${m.source || '—'}</td>
                <td style="padding:8px;border:1px solid #e2e8f0;">$${((m.unit_price || 0) * (m.quantity || 1)).toFixed(2)}</td>
            </tr>
        `).join('');

        const serviceRows = services.map(s => `
            <tr>
                <td style="padding:8px;border:1px solid #e2e8f0;">${s.category || '—'}</td>
                <td style="padding:8px;border:1px solid #e2e8f0;">${s.line_item_name || '—'}</td>
                <td style="padding:8px;border:1px solid #e2e8f0;">${s.quantity || 1}</td>
                <td style="padding:8px;border:1px solid #e2e8f0;">$${(s.unit_price || 0).toFixed(2)}</td>
                <td style="padding:8px;border:1px solid #e2e8f0;">$${(s.total_price || 0).toFixed(2)}</td>
            </tr>
        `).join('');

        const emailBody = `
<!DOCTYPE html>
<html>
<body style="font-family:Inter,sans-serif;background:#f8fafc;padding:24px;">
  <div style="max-width:700px;margin:0 auto;background:white;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
    <div style="background:#1e3a5f;padding:24px 32px;">
      <h1 style="color:white;margin:0;font-size:20px;">📋 Quote Ready for Scheduling</h1>
      <p style="color:rgba(255,255,255,0.7);margin:6px 0 0;font-size:14px;">All materials have been completed</p>
    </div>
    <div style="padding:32px;">
      
      <h2 style="font-size:16px;color:#1e293b;margin-bottom:16px;">Customer Information</h2>
      <table style="width:100%;border-collapse:collapse;margin-bottom:24px;">
        <tr><td style="padding:6px 12px;background:#f8fafc;font-weight:600;width:40%;color:#64748b;font-size:13px;">Quote Number</td><td style="padding:6px 12px;font-size:13px;">${quote.quote_number || '—'}</td></tr>
        <tr><td style="padding:6px 12px;background:#f8fafc;font-weight:600;color:#64748b;font-size:13px;">Customer Name</td><td style="padding:6px 12px;font-size:13px;">${quote.customer_name || '—'}</td></tr>
        <tr><td style="padding:6px 12px;background:#f8fafc;font-weight:600;color:#64748b;font-size:13px;">Customer Email</td><td style="padding:6px 12px;font-size:13px;">${quote.customer_email || '—'}</td></tr>
        <tr><td style="padding:6px 12px;background:#f8fafc;font-weight:600;color:#64748b;font-size:13px;">Customer Phone</td><td style="padding:6px 12px;font-size:13px;">${quote.customer_phone || '—'}</td></tr>
        <tr><td style="padding:6px 12px;background:#f8fafc;font-weight:600;color:#64748b;font-size:13px;">Customer Address</td><td style="padding:6px 12px;font-size:13px;">${quote.customer_address || '—'}</td></tr>
        <tr><td style="padding:6px 12px;background:#f8fafc;font-weight:600;color:#64748b;font-size:13px;">Renovation Type</td><td style="padding:6px 12px;font-size:13px;">${quote.renovation_type || '—'}</td></tr>
        <tr><td style="padding:6px 12px;background:#f8fafc;font-weight:600;color:#64748b;font-size:13px;">Sales Rep</td><td style="padding:6px 12px;font-size:13px;">${quote.sales_rep_name || '—'} (${quote.sales_rep_email || '—'})</td></tr>
        <tr><td style="padding:6px 12px;background:#f8fafc;font-weight:600;color:#64748b;font-size:13px;">Region</td><td style="padding:6px 12px;font-size:13px;">${quote.region || '—'}</td></tr>
        <tr><td style="padding:6px 12px;background:#f8fafc;font-weight:600;color:#64748b;font-size:13px;">Quote Date</td><td style="padding:6px 12px;font-size:13px;">${quote.quote_date || '—'}</td></tr>
      </table>

      <h2 style="font-size:16px;color:#1e293b;margin-bottom:12px;">Services</h2>
      <table style="width:100%;border-collapse:collapse;margin-bottom:24px;font-size:13px;">
        <thead>
          <tr style="background:#f1f5f9;">
            <th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">Category</th>
            <th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">Line Item</th>
            <th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">Qty</th>
            <th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">Unit Price</th>
            <th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">Total</th>
          </tr>
        </thead>
        <tbody>${serviceRows || '<tr><td colspan="5" style="padding:8px;text-align:center;color:#94a3b8;">No services</td></tr>'}</tbody>
      </table>

      <h2 style="font-size:16px;color:#1e293b;margin-bottom:12px;">Materials</h2>
      <table style="width:100%;border-collapse:collapse;margin-bottom:24px;font-size:13px;">
        <thead>
          <tr style="background:#f1f5f9;">
            <th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">Material</th>
            <th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">SKU</th>
            <th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">Qty</th>
            <th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">Unit Price</th>
            <th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">Source</th>
            <th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">Row Total</th>
          </tr>
        </thead>
        <tbody>${materialsRows}</tbody>
      </table>

      <h2 style="font-size:16px;color:#1e293b;margin-bottom:12px;">Totals</h2>
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <tr><td style="padding:8px 12px;background:#f8fafc;font-weight:600;color:#64748b;">Services Total</td><td style="padding:8px 12px;text-align:right;">$${(quote.service_total || 0).toFixed(2)}</td></tr>
        <tr><td style="padding:8px 12px;background:#f8fafc;font-weight:600;color:#64748b;">Materials Total</td><td style="padding:8px 12px;text-align:right;">$${(quote.material_total || 0).toFixed(2)}</td></tr>
        <tr><td style="padding:8px 12px;background:#f8fafc;font-weight:600;color:#64748b;">Subtotal</td><td style="padding:8px 12px;text-align:right;">$${(quote.subtotal || 0).toFixed(2)}</td></tr>
        <tr><td style="padding:8px 12px;background:#f8fafc;font-weight:600;color:#64748b;">Tax (${quote.tax_rate || 0}%)</td><td style="padding:8px 12px;text-align:right;">$${(quote.tax_amount || 0).toFixed(2)}</td></tr>
        <tr style="background:#1e3a5f;color:white;"><td style="padding:10px 12px;font-weight:700;">Total</td><td style="padding:10px 12px;text-align:right;font-weight:700;">$${(quote.total || 0).toFixed(2)}</td></tr>
      </table>

    </div>
    <div style="padding:20px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8;">
      This notification was sent automatically by Tri Coast OS.
    </div>
  </div>
</body>
</html>`;

        // Notify each relevant user (scheduling, po_orderer, admin)
        for (const user of eligibleUsers) {
            // In-app notification
            await base44.asServiceRole.entities.Notification.create({
                user_email: user.email,
                type: 'scheduling',
                message,
                quote_id: quoteId,
                quote_number: quote.quote_number,
                read: false,
            });

            // Email notification via Resend
            const resendKey = Deno.env.get('RESEND_API_KEY');
            if (resendKey && user.email) {
                await fetch('https://api.resend.com/emails', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${resendKey}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        from: 'Tri Coast OS <notifications@tricoastrenovations.ca>',
                        to: user.email,
                        subject: `Ready for Scheduling — Quote #${quote.quote_number} — ${quote.customer_name}`,
                        html: emailBody,
                    }),
                });
            }
        }

        // Send to global CC emails
        const ccEmails = await getNotificationCCEmails(base44);
        const resendKey2 = Deno.env.get('RESEND_API_KEY');
        if (resendKey2 && ccEmails.length > 0) {
            await Promise.all(ccEmails.map(ccEmail =>
                fetch('https://api.resend.com/emails', {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${resendKey2}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        from: 'Tri Coast OS <notifications@tricoastrenovations.ca>',
                        to: ccEmail,
                        subject: `[CC] Ready for Scheduling — Quote #${quote.quote_number} — ${quote.customer_name}`,
                        html: `<p>${message}</p><p style="color:#888;font-size:12px;">This is a CC copy of an automated Tri Coast notification.</p>`,
                    }),
                }).catch(e => console.error('CC email error:', e.message))
            ));
        }

        return Response.json({
            status: 'success',
            message: `Notified ${eligibleUsers.length} eligible user(s) for quote ${quote.quote_number}.`,
        });

    } catch (error) {
        console.error('notifySchedulingIfMaterialsComplete error:', error);
        return Response.json({ status: 'error', message: error.message }, { status: 500 });
    }
});