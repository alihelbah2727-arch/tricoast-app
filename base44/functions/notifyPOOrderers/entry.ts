import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';

// Retry transient rate-limit errors with exponential backoff so bursts of
// material change events don't fail PO/admin notifications.
async function withRetry(fn, attempts = 5) {
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i === attempts - 1) throw e;
      const msg = (e?.message || '').toLowerCase();
      if (msg.includes('rate limit') || msg.includes('429') || msg.includes('too many requests')) {
        await new Promise(r => setTimeout(r, 200 * Math.pow(2, i)));
        continue;
      }
      throw e;
    }
  }
}

Deno.serve(async (req) => {
  try {
        const base44 = createClientFromRequest(req);
        const { event, data, old_data } = await req.json();

        if (!data || !['create', 'update', 'delete'].includes(event.type)) {
            return Response.json({ status: 'skipped', message: 'Irrelevant event.' });
        }

        const quoteId = data.quote_id || null;
        if (!quoteId) {
            return Response.json({ status: 'skipped', message: 'No quote_id on material line item.' });
        }

        // Only alert on human (consultant / sales) edits — skip automated/system material generation.
        // Applies to both the add-on path and the sold-quote path below.
        const actorEmail = (data.updated_by || data.created_by || '').trim();
        if (!actorEmail || actorEmail === 'system' || actorEmail.endsWith('@no-reply.base44.com')) {
            return Response.json({ status: 'skipped', message: 'Automated/system material change — skipping PO notification.' });
        }

        const quote = await withRetry(() => base44.asServiceRole.entities.Quote.get(quoteId));
        const soldStatuses = ['Sold', 'Sold Paid in Full', 'Ready for Scheduling'];

        // ── Add-on path: material line item on a child add-on quote ──
        // Alert PO orderers regardless of the add-on's own status (it's usually
        // Pending), with both in-app notifications AND an immediate email so
        // purchasing knows materials on the add-on need ordering.
        const isAddon = !!(quote && quote.parent_quote_id && quote.renovation_type !== 'AFS Add-on');
        if (isAddon) {
            // Dedupe: on update, skip if no meaningful material field changed
            if (event.type === 'update' && old_data) {
                const fields = ['material','sku','vendor_id','vendor_name','store','source','online_order_status','eta','quantity','qty_unit','unit_price','material_allowance','retail','price_per_unit_sold','total_allowance','is_required','received_on_site'];
                const changed = fields.some(f => JSON.stringify(old_data?.[f] ?? null) !== JSON.stringify(data?.[f] ?? null));
                if (!changed) {
                    return Response.json({ status: 'skipped', message: 'Material update with no meaningful field change — skipping.' });
                }
            }

            let parentQuote = null;
            try {
                const pr = await withRetry(() => base44.asServiceRole.entities.Quote.filter({ id: quote.parent_quote_id }));
                parentQuote = (pr && pr[0]) || null;
            } catch {}

            const materialName = data.material || 'Unknown material';
            const addonNumber = quote.quote_number || quoteId;
            const parentNumber = parentQuote?.quote_number || quote.parent_quote_id || '';
            const customerName = parentQuote?.customer_name || quote.customer_name || '';
            const verb = event.type === 'create' ? 'added to' : event.type === 'delete' ? 'removed from' : 'updated on';
            const addonInAppMessage = `Material "${materialName}" ${verb} add-on ${addonNumber} (parent ${parentNumber}${customerName ? `, ${customerName}` : ''})`;

            const recipients = await withRetry(() => base44.asServiceRole.entities.User.filter({ role: 'po_orderer' }));
            await Promise.all(
                recipients.map(u =>
                    withRetry(() => base44.asServiceRole.entities.Notification.create({
                        user_email: u.email,
                        type: 'po_message',
                        message: addonInAppMessage,
                        quote_id: quoteId,
                        quote_number: addonNumber,
                        line_item_name: materialName,
                        read: false,
                    }).catch(() => {}))
                )
            );

            const subject = `[Material Add-on] Parent ${parentNumber} → Add-on ${addonNumber} — material ${event.type}`;
            const body = buildAddonMaterialEmail(parentQuote, quote, materialName, event.type);
            await Promise.all(
                recipients.map(u =>
                    withRetry(() => base44.asServiceRole.integrations.Core.SendEmail({
                        from_name: 'Tri Coast Renovations',
                        to: u.email,
                        subject,
                        body,
                    }).catch(() => {}))
                )
            );

            const ccEmails = await getNotificationCCEmails(base44);
            await Promise.all(
                ccEmails.map(email =>
                    base44.asServiceRole.integrations.Core.SendEmail({
                        from_name: 'Tri Coast Renovations',
                        to: email,
                        subject: `[CC] ${subject}`,
                        body: `<p>${addonInAppMessage}</p>${body}`,
                    }).catch(() => {})
                )
            );

            return Response.json({ status: 'success', message: `Add-on PO alert sent to ${recipients.length} recipient(s).` });
        }

        // ── Parent sold-quote path: alert on any Sold / Sold Paid in Full / Ready for Scheduling quote ──
        // In-app notifications only — email is handled by the daily digest.
        if (!quote || !soldStatuses.includes(quote.status)) {
            return Response.json({ status: 'skipped', message: `Quote status is "${quote?.status}" — not a sold quote.` });
        }

        const materialName = data.material || 'Unknown material';
        const quoteNumber = quote.quote_number || quoteId;
        const customerName = quote.customer_name || '';
        const soldInAppMessage = event.type === 'create'
            ? `New material added to sold quote ${quoteNumber} (${customerName}): "${materialName}"`
            : event.type === 'delete'
            ? `Material "${materialName}" removed from sold quote ${quoteNumber} (${customerName})`
            : `Material "${materialName}" updated on sold quote ${quoteNumber} (${customerName})`;

        const recipients = await withRetry(() => base44.asServiceRole.entities.User.filter({ role: 'po_orderer' }));
        await Promise.all(
            recipients.map(u =>
                withRetry(() => base44.asServiceRole.entities.Notification.create({
                    user_email: u.email,
                    type: 'po_message',
                    message: soldInAppMessage,
                    quote_id: quoteId,
                    quote_number: quoteNumber,
                    line_item_name: materialName,
                    read: false,
                }))
            )
        );

        return Response.json({ status: 'success', message: `In-app notifications sent to ${recipients.length} recipient(s). Email queued for daily digest.` });

    } catch (error) {
        console.error('notifyPOOrderers error:', error);
        return Response.json({ status: 'error', message: error.message }, { status: 500 });
    }
});

function buildAddonMaterialEmail(parentQuote, quote, materialName, eventType) {
    const verb = eventType === 'create' ? 'added to' : eventType === 'delete' ? 'removed from' : 'updated on';
    const addonNumber = quote?.quote_number || '';
    const parentNumber = parentQuote?.quote_number || quote?.parent_quote_id || '';
    const rows = [
        ['Parent Quote', parentNumber || '—'],
        ['Add-on Quote', addonNumber || '—'],
        ['Customer', parentQuote?.customer_name || quote?.customer_name || '—'],
        ['Material', String(materialName || '—')],
        ['Renovation Type', quote?.renovation_type || parentQuote?.renovation_type || '—'],
        ['Region', parentQuote?.region || quote?.region || '—'],
        ['Sales Rep', parentQuote?.sales_rep_name || quote?.sales_rep_name || '—'],
    ];
    return `<div style="font-family:Inter,sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
  <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
    <h2 style="color:white;margin:0;font-size:18px;">Material Add-on — PO Ordering Action Needed</h2>
    <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Tri Coast Renovations — Purchasing Notification</p>
  </div>
  <div style="background:white;padding:24px 28px;border:1px solid #e5e7eb;border-top:none;">
    <p style="margin:0 0 16px;font-size:14px;color:#374151;">A material was <strong>${verb}</strong> an add-on quote for a job — purchasing should review whether a PO is needed:</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;">
      ${rows.map((r, i) => `<tr style="${i % 2 ? 'background:#f9fafb;' : ''}"><td style="padding:8px 12px;color:#6b7280;font-weight:600;width:40%;">${r[0]}</td><td style="padding:8px 12px;">${r[1]}</td></tr>`).join('')}
    </table>
    <p style="margin:20px 0 0;font-size:13px;color:#6b7280;"><a href="https://tricoast-os.com/material-orders" style="color:#ea580c;font-weight:600;text-decoration:none;">Go to Material Orders →</a></p>
  </div>
  <div style="background:#f8f9fa;padding:12px 28px;border-radius:0 0 8px 8px;border:1px solid #e5e7eb;border-top:none;font-size:11px;color:#9ca3af;text-align:center;">Tri Coast Renovations • Automated Notification</div>
</div>`;
}