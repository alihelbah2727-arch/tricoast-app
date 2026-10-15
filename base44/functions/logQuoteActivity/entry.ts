import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { event, data, old_data } = await req.json();

    const entityName = event?.entity_name;
    const eventType = event?.type;

    // ── Quote changes ──────────────────────────────────────────────────────────
    if (entityName === 'Quote') {
      const quoteId = data?.id || event?.entity_id;
      if (!quoteId) return Response.json({ ok: true, skipped: 'no quote id' });

      let actorEmail = data?.updated_by || data?.created_by || 'system';
      // Service-role backend functions (saveQuoteLineItems, workflows, etc.) write
      // via asServiceRole, so the entity event carries the platform service account
      // email (service+<id>@no-reply.base44.com) instead of the real user. The real
      // caller is already captured by the explicit audit log those functions write
      // (e.g. line_items_saved), so here we surface "System" rather than the raw
      // base44 email on the activity feed.
      const isServiceAccount = typeof actorEmail === 'string' && (actorEmail.includes('@no-reply.base44.com') || actorEmail.startsWith('service+'));
      if (isServiceAccount) actorEmail = 'system';

      // Resolve actor name
      let actorName = actorEmail;
      if (actorEmail === 'system') {
        actorName = 'System';
      } else {
        try {
          const users = await base44.asServiceRole.entities.User.filter({ email: actorEmail });
          if (users.length > 0) actorName = users[0].full_name || actorEmail;
        } catch (_) {}
      }

      if (eventType === 'create') {
        await base44.asServiceRole.entities.QuoteActivityLog.create({
          quote_id: quoteId,
          quote_number: data.quote_number || '',
          actor_email: actorEmail,
          actor_name: actorName,
          action: 'quote_created',
          description: `Quote created for ${data.customer_name || 'unknown customer'}`,
        });
      } else if (eventType === 'update') {
        // Status change
        if (old_data?.status && data.status && old_data.status !== data.status) {
          await base44.asServiceRole.entities.QuoteActivityLog.create({
            quote_id: quoteId,
            quote_number: data.quote_number || '',
            actor_email: actorEmail,
            actor_name: actorName,
            action: 'status_changed',
            description: `Status changed from "${old_data.status}" to "${data.status}"`,
            old_value: old_data.status,
            new_value: data.status,
          });
        }

        // Check if materials-complete flag was set (scheduling_notified flipped to true)
        if (!old_data?.scheduling_notified && data.scheduling_notified) {
          await base44.asServiceRole.entities.QuoteActivityLog.create({
            quote_id: quoteId,
            quote_number: data.quote_number || '',
            actor_email: 'system',
            actor_name: 'System',
            action: 'materials_complete',
            description: 'All materials completed — quote moved to Ready for Scheduling',
          });
        }
      }
    }

    // ── MaterialLineItem changes ───────────────────────────────────────────────
    if (entityName === 'MaterialLineItem' && data?.quote_id) {
      const quoteId = data.quote_id;
      let actorEmail = data.created_by || 'system';
      const isServiceAccount = typeof actorEmail === 'string' && (actorEmail.includes('@no-reply.base44.com') || actorEmail.startsWith('service+'));
      if (isServiceAccount) actorEmail = 'system';
      let actorName = actorEmail;
      if (actorEmail === 'system') {
        actorName = 'System';
      } else {
        try {
          const users = await base44.asServiceRole.entities.User.filter({ email: actorEmail });
          if (users.length > 0) actorName = users[0].full_name || actorEmail;
        } catch (_) {}
      }

      let quote = null;
      try {
        quote = await base44.asServiceRole.entities.Quote.get(quoteId);
      } catch (_) {}

      const materialName = data.material || 'material';
      const action = eventType === 'create' ? 'added' : 'updated';
      await base44.asServiceRole.entities.QuoteActivityLog.create({
        quote_id: quoteId,
        quote_number: quote?.quote_number || '',
        actor_email: actorEmail,
        actor_name: actorName,
        action: 'materials_updated',
        description: `Material "${materialName}" was ${action}`,
      });
    }

    // ── ServiceLineItem changes (custom items only) ────────────────────────────
    if (entityName === 'ServiceLineItem' && data?.is_custom && data?.quote_id) {
      const quoteId = data.quote_id;
      let actorEmail = data.created_by || 'system';
      const isServiceAccount = typeof actorEmail === 'string' && (actorEmail.includes('@no-reply.base44.com') || actorEmail.startsWith('service+'));
      if (isServiceAccount) actorEmail = 'system';
      let actorName = actorEmail;
      if (actorEmail === 'system') {
        actorName = 'System';
      } else {
        try {
          const users = await base44.asServiceRole.entities.User.filter({ email: actorEmail });
          if (users.length > 0) actorName = users[0].full_name || actorEmail;
        } catch (_) {}
      }

      let quote = null;
      try {
        quote = await base44.asServiceRole.entities.Quote.get(quoteId);
      } catch (_) {}

      const lineItemName = data.line_item_name || 'custom item';
      const newStatus = data.approval_status;
      const oldStatus = old_data?.approval_status;

      // saveQuote deletes-and-recreates every line on each save. A "create" event for a
      // line that was already Approved/Rejected by the user (or their bypass-approval
      // role) is just a re-save — it's NOT a fresh approval action — so don't log it as
      // custom_item_approved/custom_item_rejected. Only genuine transitions (update)
      // and brand-new Pending items (create) produce meaningful history entries.
      const isReSaveOfApprovedState = eventType === 'create' && (newStatus === 'Approved' || newStatus === 'Rejected');
      if (!isReSaveOfApprovedState && (newStatus !== oldStatus || eventType === 'create')) {
        const actionMap = {
          Pending: 'custom_item_pending',
          Approved: 'custom_item_approved',
          Rejected: 'custom_item_rejected',
        };
        const action = actionMap[newStatus];
        if (action) {
          await base44.asServiceRole.entities.QuoteActivityLog.create({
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