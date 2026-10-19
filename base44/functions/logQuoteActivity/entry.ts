import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

// ── Field-change tracking config ───────────────────────────────────────────
// Milestone fields trigger a specific named action when they change.
// Detail fields are batched into a single `field_updated` entry per update.

const MILESTONE_FIELDS = [
  // Approval flow
  { field: 'approval_status', action: null, describe: (o, n) => {
    if (n === 'pending_approval') return { action: 'approval_requested', desc: 'Approval requested' };
    if (n === 'approved') return { action: 'approval_approved', desc: 'Quote approved' };
    if (n === 'rejected') return { action: 'approval_rejected', desc: 'Quote rejected' };
    return null;
  }},
  // Contract sending
  { field: 'last_sent_at', action: 'contract_sent', describe: () => 'Contract/quote sent to customer', when: (o, n) => !o && n },
  // Signatures
  { field: 'customer_signature', action: 'contract_signed', describe: () => 'Customer signed the contract', when: (o, n) => !o && n },
  { field: 'customer_signature_date', action: 'contract_signed', describe: () => 'Customer signed the contract', when: (o, n) => !o && n },
  { field: 'rep_signature', action: 'rep_signed', describe: () => 'Sales rep signed the contract', when: (o, n) => !o && n },
  { field: 'rep_signature_date', action: 'rep_signed', describe: () => 'Sales rep signed the contract', when: (o, n) => !o && n },
  { field: 'signed_contract_url', action: 'contract_uploaded', describe: () => 'Signed contract uploaded', when: (o, n) => !o && n },
  // Scheduling
  { field: 'job_start_date', action: 'job_scheduled', describe: (o, n) => `Job start date set: ${n}`, when: (o, n) => !o && n },
  { field: 'customer_delivery_date', action: 'delivery_date_set', describe: (o, n) => `Delivery date set: ${n}`, when: (o, n) => !o && n },
  { field: 'site_visit_date', action: 'site_visit_set', describe: (o, n) => `Site visit date set: ${n}`, when: (o, n) => !o && n },
  { field: 'scheduling_ready', action: 'scheduling_ready_set', describe: () => 'Quote marked ready for scheduling', when: (o, n) => !o && n === true },
  { field: 'contractor_acceptance_verified', action: 'acceptance_verified', describe: () => 'Contractor acceptance verified', when: (o, n) => !o && n === true },
  // Archival / lifecycle
  { field: 'manually_archived', action: 'quote_archived', describe: () => 'Job archived from scheduling', when: (o, n) => !o && n === true },
  { field: 'is_deleted', action: 'quote_deleted', describe: () => 'Quote archived (soft-deleted)', when: (o, n) => !o && n === true },
  { field: 'pinned', action: 'quote_pinned', describe: () => 'Quote pinned', when: (o, n) => !o && n === true },
  // Documentation
  { field: 'documentation_status', action: 'documentation_status_changed', describe: (o, n) => `Documentation status: ${o || '—'} → ${n}` },
  // Financial
  { field: 'commission_percent', action: 'commission_updated', describe: (o, n) => `Commission %: ${o ?? 0} → ${n}` },
  { field: 'manual_total_override', action: 'manual_total_set', describe: (o, n) => n == null ? 'Manual total override cleared' : `Manual total set: $${n}`, when: (o, n) => o !== n },
  { field: 'consultant_paid', action: 'consultant_paid', describe: () => 'Consultant marked paid', when: (o, n) => !o && n === true },
  { field: 'commission_override_by_finance', action: 'commission_overridden', describe: () => 'Commission overridden by finance', when: (o, n) => !o && n === true },
  // Scope change
  { field: 'scope_change_for_scheduling', action: 'scope_change_flagged', describe: () => 'Scope change flagged for scheduling', when: (o, n) => !o && n === true },
];

// Detail fields → batched into one `field_updated` entry
const DETAIL_FIELDS = [
  'customer_name', 'customer_email', 'customer_phone', 'customer_address',
  'customer_city', 'customer_postal_code', 'renovation_type', 'property_type',
  'quote_label', 'sales_rep_name', 'sales_rep_email', 'sales_rep_phone',
  'store_number', 'store_name', 'district', 'region',
  'project_manager_name', 'senior_project_manager_name',
  'management_fee_enabled', 'management_fee',
  'condo_charge_enabled', 'condo_charge',
  'permit_enabled', 'permit_amount',
  'contingency_enabled', 'contingency_amount',
  'materials_markup_pct', 'tax_rate',
  'is_private', 'afs_pricing_visible',
  'projected_duration', 'cancellation_reason',
];

// Fields whose value change is logged as a note update
const NOTE_FIELDS = ['notes', 'after_sold_notes'];

// Object/map fields — log a generic change entry
const MAP_FIELDS = [
  { field: 'trade_contractors', action: 'trade_assigned', desc: 'Trade contractor assignments changed' },
  { field: 'trade_start_dates', action: 'job_scheduled', desc: 'Trade start dates updated' },
  { field: 'project_manager_name', action: 'pm_assigned', desc: 'Project manager assigned' },
];

function resolveActor(base44, rawEmail) {
  let actorEmail = rawEmail || 'system';
  const isServiceAccount = typeof actorEmail === 'string' &&
    (actorEmail.includes('@no-reply.base44.com') || actorEmail.startsWith('service+'));
  if (isServiceAccount) actorEmail = 'system';
  let actorName = actorEmail;
  if (actorEmail === 'system') {
    actorName = 'System';
  } else {
    try {
      // Note: this is sync-ish in Deno but we return a promise; caller awaits
    } catch (_) {}
  }
  return { actorEmail, actorName, needsLookup: actorEmail !== 'system' };
}

async function lookupActorName(base44, actorEmail) {
  if (!actorEmail || actorEmail === 'system') return 'System';
  try {
    const users = await base44.asServiceRole.entities.User.filter({ email: actorEmail });
    if (users.length > 0) return users[0].full_name || actorEmail;
  } catch (_) {}
  return actorEmail;
}

async function createLog(base44, entry) {
  await base44.asServiceRole.entities.QuoteActivityLog.create(entry);
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { event, data, old_data } = await req.json();

    const entityName = event?.entity_name;
    const eventType = event?.type;

    // ── Quote changes ──────────────────────────────────────────────────────
    if (entityName === 'Quote') {
      const quoteId = data?.id || event?.entity_id;
      if (!quoteId) return Response.json({ ok: true, skipped: 'no quote id' });

      let actorEmail = data?.updated_by || data?.created_by || 'system';
      const isServiceAccount = typeof actorEmail === 'string' &&
        (actorEmail.includes('@no-reply.base44.com') || actorEmail.startsWith('service+'));
      if (isServiceAccount) actorEmail = 'system';
      const actorName = await lookupActorName(base44, actorEmail);

      if (eventType === 'create') {
        await createLog(base44, {
          quote_id: quoteId,
          quote_number: data.quote_number || '',
          actor_email: actorEmail,
          actor_name: actorName,
          action: 'quote_created',
          description: `Quote created for ${data.customer_name || 'unknown customer'}`,
        });
        return Response.json({ ok: true });
      }

      if (eventType === 'update') {
        const quoteNumber = data.quote_number || '';
        const logBase = { quote_id: quoteId, quote_number: quoteNumber, actor_email: actorEmail, actor_name: actorName };

        // Status change (existing)
        if (old_data?.status && data.status && old_data.status !== data.status) {
          await createLog(base44, {
            ...logBase,
            action: 'status_changed',
            description: `Status changed from "${old_data.status}" to "${data.status}"`,
            old_value: old_data.status,
            new_value: data.status,
          });
        }

        // Materials-complete flag (existing)
        if (!old_data?.scheduling_notified && data.scheduling_notified) {
          await createLog(base44, {
            ...logBase,
            actor_email: 'system',
            actor_name: 'System',
            action: 'materials_complete',
            description: 'All materials completed — quote moved to Ready for Scheduling',
          });
        }

        // Milestone field changes
        for (const mf of MILESTONE_FIELDS) {
          const oldVal = old_data?.[mf.field];
          const newVal = data?.[mf.field];
          if (oldVal === newVal) continue;
          if (mf.when && !mf.when(oldVal, newVal)) continue;

          let result;
          if (mf.describe) {
            result = mf.describe(oldVal, newVal);
          } else {
            result = { action: mf.action, desc: `${mf.field} changed` };
          }
          if (!result) continue;

          await createLog(base44, {
            ...logBase,
            action: result.action,
            description: result.desc,
            old_value: oldVal != null ? String(oldVal).slice(0, 500) : '',
            new_value: newVal != null ? String(newVal).slice(0, 500) : '',
            field_name: mf.field,
          });
        }

        // Map/object field changes
        for (const mpf of MAP_FIELDS) {
          const oldVal = old_data?.[mpf.field];
          const newVal = data?.[mpf.field];
          if (JSON.stringify(oldVal || {}) === JSON.stringify(newVal || {})) continue;
          // Skip if already captured by a milestone field (e.g. project_manager_name)
          if (MILESTONE_FIELDS.some(mf => mf.field === mpf.field)) continue;
          await createLog(base44, {
            ...logBase,
            action: mpf.action,
            description: mpf.desc,
            field_name: mpf.field,
          });
        }

        // Note fields
        for (const nf of NOTE_FIELDS) {
          const oldVal = old_data?.[nf];
          const newVal = data?.[nf];
          if (oldVal === newVal) continue;
          if (!newVal && !oldVal) continue;
          await createLog(base44, {
            ...logBase,
            action: 'note_updated',
            description: `${nf === 'after_sold_notes' ? 'After-sold notes' : 'Notes'} updated`,
            field_name: nf,
            old_value: oldVal ? String(oldVal).slice(0, 300) : '',
            new_value: newVal ? String(newVal).slice(0, 300) : '',
          });
        }

        // Detail fields → batch into one field_updated entry
        const changedDetails = [];
        for (const f of DETAIL_FIELDS) {
          const oldVal = old_data?.[f];
          const newVal = data?.[f];
          if (oldVal === newVal) continue;
          // Skip fields already captured by milestone or map tracking
          if (MILESTONE_FIELDS.some(mf => mf.field === f)) continue;
          if (MAP_FIELDS.some(mpf => mpf.field === f)) continue;
          changedDetails.push(f);
        }
        if (changedDetails.length > 0) {
          await createLog(base44, {
            ...logBase,
            action: 'field_updated',
            description: `Updated: ${changedDetails.join(', ')}`,
            field_name: changedDetails.join(', '),
          });
        }
      }
    }

    // ── MaterialLineItem changes ───────────────────────────────────────────
    if (entityName === 'MaterialLineItem' && data?.quote_id) {
      const quoteId = data.quote_id;
      let actorEmail = data.created_by || 'system';
      const isServiceAccount = typeof actorEmail === 'string' &&
        (actorEmail.includes('@no-reply.base44.com') || actorEmail.startsWith('service+'));
      if (isServiceAccount) actorEmail = 'system';
      const actorName = await lookupActorName(base44, actorEmail);

      let quote = null;
      try {
        quote = await base44.asServiceRole.entities.Quote.get(quoteId);
      } catch (_) {}

      const materialName = data.material || 'material';
      const action = eventType === 'create' ? 'added' : 'updated';
      await createLog(base44, {
        quote_id: quoteId,
        quote_number: quote?.quote_number || '',
        actor_email: actorEmail,
        actor_name: actorName,
        action: 'materials_updated',
        description: `Material "${materialName}" was ${action}`,
      });
    }

    // ── ServiceLineItem changes (custom items only) ────────────────────────
    if (entityName === 'ServiceLineItem' && data?.is_custom && data?.quote_id) {
      const quoteId = data.quote_id;
      let actorEmail = data.created_by || 'system';
      const isServiceAccount = typeof actorEmail === 'string' &&
        (actorEmail.includes('@no-reply.base44.com') || actorEmail.startsWith('service+'));
      if (isServiceAccount) actorEmail = 'system';
      const actorName = await lookupActorName(base44, actorEmail);

      let quote = null;
      try {
        quote = await base44.asServiceRole.entities.Quote.get(quoteId);
      } catch (_) {}

      const lineItemName = data.line_item_name || 'custom item';
      const newStatus = data.approval_status;
      const oldStatus = old_data?.approval_status;

      const isReSaveOfApprovedState = eventType === 'create' && (newStatus === 'Approved' || newStatus === 'Rejected');
      if (!isReSaveOfApprovedState && (newStatus !== oldStatus || eventType === 'create')) {
        const actionMap = {
          Pending: 'custom_item_pending',
          Approved: 'custom_item_approved',
          Rejected: 'custom_item_rejected',
        };
        const action = actionMap[newStatus];
        if (action) {
          await createLog(base44, {
            quote_id: quoteId,
            quote_number: quote?.quote_number || '',
            actor_email: actorEmail,
            actor_name: actorName,
            action,
            description: `Custom item "${lineItemName}" ${newStatus?.toLowerCase()}`,
            old_value: oldStatus,
            new_value: newStatus,
          });
        }
      }
    }

    return Response.json({ ok: true });
  } catch (error) {
    console.error('logQuoteActivity error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});