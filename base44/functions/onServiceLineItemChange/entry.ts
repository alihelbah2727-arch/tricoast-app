import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';

const TRACKED_FIELDS = ['line_item_name', 'description', 'unit_price', 'quantity', 'total_price', 'category', 'service_type', 'is_optional', 'is_hidden_from_subcontractor'];
const FIELD_LABELS = {
  line_item_name: 'Name', description: 'Description', unit_price: 'Unit Price',
  quantity: 'Quantity', total_price: 'Total Price', category: 'Category',
  service_type: 'Service Type', is_optional: 'Optional', is_hidden_from_subcontractor: 'Hidden from Sub',
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    const body = await req.json();
    const { event, data, old_data } = body;

    if (!data) return Response.json({ ok: true });

    const quoteId = data.quote_id;
    if (!quoteId) return Response.json({ ok: true });

    const actorEmail = user?.email || 'unknown';
    const actorName = user?.full_name || actorEmail;
    const lineItemName = data.line_item_name || 'Unknown item';

    // The workflow trigger payload uses top-level `event_type` / `entity_name`,
    // not a nested `event` object — fall back to those so the create/update
    // guards below actually work (otherwise approved custom items get
    // re-notified on every save, since saveQuote deletes & recreates lines).
    const eventType = event?.type || body.event_type;
    const _entityName = event?.entity_name || body.entity_name;

    // Fetch quote number for logging
    let quoteNumber = quoteId;
    let quote = null;
    try {
      quote = await base44.asServiceRole.entities.Quote.get(quoteId);
      quoteNumber = quote?.quote_number || quoteId;
    } catch {}

    // --- Audit trail for ALL service line item changes ---
    if (eventType === 'create') {
      await base44.asServiceRole.entities.QuoteActivityLog.create({
        quote_id: quoteId, quote_number: quoteNumber,
        actor_email: actorEmail, actor_name: actorName,
        action: 'service_line_added',
        description: `Service line "${lineItemName}" was added`,
      });
    } else if (eventType === 'delete') {
      await base44.asServiceRole.entities.QuoteActivityLog.create({
        quote_id: quoteId, quote_number: quoteNumber,
        actor_email: actorEmail, actor_name: actorName,
        action: 'service_line_deleted',
        description: `Service line "${lineItemName}" was deleted`,
      });
    } else if (eventType === 'update' && old_data) {
      const diffs = {};
      for (const field of TRACKED_FIELDS) {
        if (String(old_data[field] ?? '') !== String(data[field] ?? '')) {
          diffs[field] = { old: old_data[field], new: data[field] };
        }
      }
      if (Object.keys(diffs).length > 0) {
        const changedLabels = Object.keys(diffs).map(f => FIELD_LABELS[f] || f);
        await base44.asServiceRole.entities.QuoteActivityLog.create({
          quote_id: quoteId, quote_number: quoteNumber,
          actor_email: actorEmail, actor_name: actorName,
          action: 'service_line_updated',
          description: `Service line "${lineItemName}" updated: ${changedLabels.join(', ')}`,
        });
      }
    }

    // --- Custom item approval logic (unchanged) ---
    if (!data?.is_custom) {
      return Response.json({ ok: true });
    }

    const newStatus = data?.approval_status;
    const oldStatus = old_data?.approval_status;

    if (eventType === 'update' && newStatus === oldStatus) {
      return Response.json({ ok: true, skipped: 'status unchanged' });
    }
    if (eventType === 'create' && newStatus !== 'Pending') {
      return Response.json({ ok: true, skipped: 'not pending on create' });
    }
    // saveQuote deletes-and-recreates lines on every save; the delete event carries
    // data with approval_status == 'Approved' for already-approved custom items.
    // Without this guard the function re-fires the "approved" notification/email on
    // every save, making the user receive "your custom item has been approved"
    // notifications each time they re-open the quote.
    if (eventType === 'delete') {
      return Response.json({ ok: true, skipped: 'delete event — skip approval notify' });
    }

    if (!quote) return Response.json({ ok: false, error: 'Quote not found' });
    const salesRepEmail = quote.sales_rep_email;

    if (newStatus === 'Pending') {
      const rules = await base44.asServiceRole.entities.NotificationRule.filter({ notification_key: 'custom_line_item_pending' });
      const rule = rules[0];
      const enabledRoles = (rule && rule.enabled !== false)
        ? (rule.enabled_roles || ['admin', 'estimator'])
        : [];

      const allUsers = await base44.asServiceRole.entities.User.list('-created_date', 200);
      const targets = allUsers.filter(u => enabledRoles.includes(u.role));

      for (const u of targets) {
        await base44.asServiceRole.entities.Notification.create({
          user_email: u.email,
          quote_id: quoteId,
          quote_number: quoteNumber,
          service_line_item_id: data.id,
          line_item_name: lineItemName,
          type: 'pending_approval',
          message: `Custom item "${lineItemName}" on Quote #${quoteNumber} is awaiting your approval.`,
          read: false,
        });

        await base44.asServiceRole.integrations.Core.SendEmail({
          to: u.email,
          subject: `Custom Line Item Pending Approval – Quote #${quoteNumber}`,
          body: `
            <p>Hi ${u.full_name || 'there'},</p>
            <p>Custom line item <strong>"${lineItemName}"</strong> on Quote <strong>#${quoteNumber}</strong> (${quote.customer_name || '—'}) has been submitted by ${actorName} and is awaiting your approval.</p>
            <p>Renovation type: ${quote.renovation_type || '—'}</p>
            <p>Please review and approve or reject it in the Approvals dashboard.</p>
            <p>Thanks,<br/>The Approvals Team</p>
          `,
        });
      }
    } else if (newStatus === 'Approved' || newStatus === 'Rejected') {
      // Approval action already logged above in the general audit trail

      if (salesRepEmail) {
        await base44.asServiceRole.entities.Notification.create({
          user_email: salesRepEmail,
          quote_id: quoteId,
          quote_number: quoteNumber,
          service_line_item_id: data.id,
          line_item_name: lineItemName,
          type: newStatus === 'Approved' ? 'approved' : 'rejected',
          message: `Custom item "${lineItemName}" on Quote #${quoteNumber} has been ${newStatus.toLowerCase()}.`,
          read: false,
        });

        const approvedPrice = data.approved_unit_price || data.unit_price || 0;
        const priceNote = newStatus === 'Approved'
          ? `<p><strong>Approved Unit Price:</strong> $${approvedPrice.toFixed(2)}</p>`
          : '';

        await base44.asServiceRole.integrations.Core.SendEmail({
          to: salesRepEmail,
          subject: `Custom Line Item ${newStatus} – Quote #${quoteNumber}`,
          body: `
            <p>Hi ${quote.sales_rep_name || 'there'},</p>
            <p>Your custom line item <strong>"${lineItemName}"</strong> on Quote <strong>#${quoteNumber}</strong> (${quote.customer_name}) has been <strong>${newStatus.toLowerCase()}</strong>.</p>
            ${priceNote}
            <p>You can view the quote in the system to continue your work.</p>
            <p>Thanks,<br/>The Approvals Team</p>
          `,
        });
      }
    }

    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});