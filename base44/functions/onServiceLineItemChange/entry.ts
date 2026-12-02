import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';

const TRACKED_FIELDS = ['line_item_name', 'description', 'unit_price', 'quantity', 'total_price', 'category', 'service_type', 'is_optional', 'is_hidden_from_subcontractor'];
const FIELD_LABELS = {
  line_item_name: 'Name', description: 'Description', unit_price: 'Unit Price',
  quantity: 'Quantity', total_price: 'Total Price', category: 'Category',
  service_type: 'Service Type', is_optional: 'Optional', is_hidden_from_subcontractor: 'Hidden from Sub',
};

// The QuoteActivityLog.action enum only allows these values. Earlier versions used
// 'service_line_added'/'service_line_deleted'/'service_line_updated' which were not
// in the enum and silently failed (or cluttered the activity feed).
const AUDIT_ACTION = 'services_updated';

function isRateLimitError(e: any): boolean {
  const m = String(e?.message || e || '').toLowerCase();
  return m.includes('rate limit') || m.includes('too many') || m.includes('429');
}

async function safeAuthMe(base44: any): Promise<any> {
  try {
    return await base44.auth.me();
  } catch (e) {
    if (isRateLimitError(e)) throw e;
    // Workflow/entity-trigger runs have no user session — treat actor as system.
    return null;
  }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();

    // Entity-trigger payload is passed through as `event` by the workflow step args.
    // Support both shapes (nested under `event` or top-level) for resiliency.
    const trigger = body?.event || body;
    // A migrated entity-trigger automation delivers the event as
    // { event: { type, entity_name, entity_id }, data, old_data } — the event type
    // sits under `type`, not `event_type`. Reading only `event_type` made every
    // run exit as a no-op, so custom items were submitted for approval and no
    // approver was ever alerted. Both shapes are accepted here.
    const eventType: string | undefined =
      trigger?.event_type || body?.event_type || trigger?.type || body?.type;
    const data: any = trigger?.data || body?.data;
    const oldData: any = trigger?.old_data || body?.old_data;

    // Nothing meaningful to do without event metadata or a record to inspect.
    if (!eventType || !data) return Response.json({ ok: true });

    const quoteId = data.quote_id;
    if (!quoteId) return Response.json({ ok: true });

    const lineItemName = data.line_item_name || 'Unknown item';

    // saveQuote deletes & recreates every service line on each save (delete + create
    // pair per line). Logging those generated events would double the audit log with
    // identical entries and flood the entity-event API (the cause of the rate-limit
    // cascade). Only the genuine 'update' event is informative for the audit trail;
    // saveQuoteLineItems already writes its own services_updated audit entry separately.
    const diffs: Record<string, { old: any; new: any }> = {};
    if (eventType === 'update' && oldData) {
      for (const field of TRACKED_FIELDS) {
        if (String(oldData[field] ?? '') !== String(data[field] ?? '')) {
          diffs[field] = { old: oldData[field], new: data[field] };
        }
      }
      if (Object.keys(diffs).length > 0) {
        const user = await safeAuthMe(base44);
        const actorEmail = user?.email || 'system';
        const actorName = user?.full_name || actorEmail;
        const changedLabels = Object.keys(diffs).map((f) => FIELD_LABELS[f] || f);
        try {
          await base44.asServiceRole.entities.QuoteActivityLog.create({
            quote_id: quoteId,
            actor_email: actorEmail,
            actor_name: actorName,
            action: AUDIT_ACTION,
            description: `Service line "${lineItemName}" updated: ${changedLabels.join(', ')}`,
          });
        } catch (e) {
          if (isRateLimitError(e)) {
            console.warn('onServiceLineItemChange audit: rate-limited, skipping');
            return Response.json({ ok: true, skipped: 'rate_limited' });
          }
          throw e;
        }
      }
    }

    // --- Custom item approval logic ---
    if (!data?.is_custom) return Response.json({ ok: true });

    // The delete event for already-approved custom items carries approval_status='Approved'
    // (from saveQuote's delete-and-recreate pattern). Skip it so reps don't get
    // re-notified "your custom item has been approved" on every save.
    if (eventType === 'delete') {
      return Response.json({ ok: true, skipped: 'delete event — skip approval notify' });
    }

    const newStatus = data?.approval_status;
    const oldStatus = oldData?.approval_status;

    const user = await safeAuthMe(base44);
    const actorEmail = user?.email || 'system';
    const actorName = user?.full_name || actorEmail;

    // Lazy fetch: the custom-item paths need the quote context.
    let quote: any = null;
    let quoteNumber: string = quoteId;
    try {
      quote = await base44.asServiceRole.entities.Quote.get(quoteId);
      quoteNumber = quote?.quote_number || quoteId;
    } catch (e) {
      if (isRateLimitError(e)) {
        console.warn('onServiceLineItemChange: rate-limited on Quote.get, skipping');
        return Response.json({ ok: true, skipped: 'rate_limited' });
      }
      // Non-fatal: use quoteId as fallback number.
    }

    if (!quote) return Response.json({ ok: false, error: 'Quote not found' });
    const salesRepEmail = quote.sales_rep_email;

    // --- Custom item edited (approval_status unchanged) → notify the rep ---
    // Fires when an admin updates a tracked field on a custom line item without
    // changing its approval status. Skipped if the actor IS the rep (self-edit)
    // or there are no tracked-field diffs.
    if (eventType === 'update' && newStatus === oldStatus) {
      const changedFields = Object.keys(diffs);
      if (changedFields.length > 0 && salesRepEmail && actorEmail !== salesRepEmail) {
        const changedLabels = changedFields.map((f) => FIELD_LABELS[f] || f);
        try {
          await base44.asServiceRole.entities.Notification.create({
            user_email: salesRepEmail,
            quote_id: quoteId,
            quote_number: quoteNumber,
            service_line_item_id: data.id,
            line_item_name: lineItemName,
            type: 'custom_item_updated',
            message: `Your custom item "${lineItemName}" on Quote #${quoteNumber} was edited by ${actorName} (${changedLabels.join(', ')}).`,
            read: false,
          });
        } catch (e) {
          if (isRateLimitError(e)) return Response.json({ ok: true, skipped: 'rate_limited' });
          throw e;
        }
      }
      return Response.json({ ok: true, skipped: 'status unchanged' });
    }
    if (eventType === 'create' && newStatus !== 'Pending') {
      return Response.json({ ok: true, skipped: 'not pending on create' });
    }

    if (newStatus === 'Pending') {
      let rule: any = null;
      try {
        const rules = await base44.asServiceRole.entities.NotificationRule.filter({ notification_key: 'custom_line_item_pending' });
        rule = rules?.[0];
      } catch (e) {
        if (isRateLimitError(e)) return Response.json({ ok: true, skipped: 'rate_limited' });
        // Continue with defaults below.
      }
      const enabledRoles = (rule && rule.enabled !== false)
        ? (rule.enabled_roles || ['admin', 'estimator'])
        : [];

      let allUsers: any[] = [];
      try {
        allUsers = await base44.asServiceRole.entities.User.list('-created_date', 200);
      } catch (e) {
        if (isRateLimitError(e)) return Response.json({ ok: true, skipped: 'rate_limited' });
      }
      const targets = allUsers.filter((u) => enabledRoles.includes(u.role));

      for (const u of targets) {
        // The in-app alert and the email are separate deliveries: a rejected or
        // rate-limited notification write must never stop the approver from getting
        // the email, and one recipient's failure must not skip the remaining ones.
        try {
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
        } catch (e) {
          console.warn('onServiceLineItemChange: pending alert failed for', u.email, (e as Error)?.message);
        }

        try {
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
        } catch (e) {
          if (isRateLimitError(e)) {
            console.warn('onServiceLineItemChange: rate-limited sending pending approval email');
            break;
          }
          console.warn('onServiceLineItemChange: pending approval email failed for', u.email, (e as Error)?.message);
        }
      }
    } else if (newStatus === 'Approved' || newStatus === 'Rejected') {
      if (salesRepEmail) {
        // Same rule as above: the rep's alert and email are independent, so a failed
        // alert write still lets the decision email reach the rep.
        try {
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
        } catch (e) {
          console.warn('onServiceLineItemChange: decision alert failed for', salesRepEmail, (e as Error)?.message);
        }

        const approvedPrice = data.approved_unit_price || data.unit_price || 0;
        const priceNote = newStatus === 'Approved'
          ? `<p><strong>Approved Unit Price:</strong> $${approvedPrice.toFixed(2)}</p>`
          : '';

        try {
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
        } catch (e) {
          if (isRateLimitError(e)) {
            console.warn('onServiceLineItemChange: rate-limited sending decision email');
          } else {
            console.warn('onServiceLineItemChange: decision email failed for', salesRepEmail, (e as Error)?.message);
          }
        }
      }
    }

    return Response.json({ ok: true });
  } catch (error) {
    // Swallow rate-limit errors so the workflow run does NOT fail and pile up the
    // 50-consecutive-failures cascade. Other errors still surface as 500s.
    if (isRateLimitError(error)) {
      console.warn('onServiceLineItemChange: rate-limited, swallowing to break workflow cascade', (error as Error).message);
      return Response.json({ ok: true, skipped: 'rate_limited' });
    }
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
});