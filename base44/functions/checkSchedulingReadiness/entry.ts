import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

/**
 * Checks if a "Sold" quote is ready for scheduling.
 * Verifies: signed contract, scope line items, and quote attachments.
 * Creates Notification records for the scheduling team or the sales rep.
 *
 * Can be called:
 *  - Automatically via entity automation (payload: { event, data })
 *  - Manually from the frontend (payload: { quote_id })
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();

    // Support both automation payloads and manual invocations
    const quoteId = body.quote_id || body.event?.entity_id || body.data?.id;
    if (!quoteId) {
      return Response.json({ error: 'quote_id is required' }, { status: 400 });
    }

    // Fetch quote, service line items, attachments, and material line items in parallel
    const [quote, serviceItems, attachments, materialItems] = await Promise.all([
      base44.asServiceRole.entities.Quote.filter({ id: quoteId }).then(r => r[0]),
      base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quoteId }),
      base44.asServiceRole.entities.QuoteAttachment.filter({ quote_id: quoteId }),
      base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quoteId }),
    ]);

    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    // ── Readiness checks ──────────────────────────────────────────────────────
    const onlineItems = materialItems.filter(m => m.source === 'Online');
    const allOnlineHaveETA = onlineItems.length === 0 || onlineItems.every(m => !!m.eta);

    const checks = {
      has_signed_contract: !!(quote.signed_contract_url || quote.customer_signature || quote.customer_printed_name),
      has_scope_items: serviceItems.length > 0,
      has_attachments: attachments.length > 0,
      online_materials_have_eta: allOnlineHaveETA,
    };

    const missing = [];
    if (!checks.has_signed_contract) missing.push('signed contract');
    if (!checks.has_scope_items) missing.push('scope line items');
    if (!checks.has_attachments) missing.push('site photos or drawings');
    if (!checks.online_materials_have_eta) missing.push(`ETA missing for ${onlineItems.filter(m => !m.eta).length} online material(s)`);

    const isReady = missing.length === 0;

    // ── Update quote with readiness flag ──────────────────────────────────────
    await base44.asServiceRole.entities.Quote.update(quoteId, {
      scheduling_ready: isReady,
      scheduling_ready_checked_at: new Date().toISOString(),
      scheduling_ready_missing: missing.join(', ') || null,
    });

    // ── Create notifications ──────────────────────────────────────────────────
    if (isReady) {
      // Notify scheduling team
      await base44.asServiceRole.entities.Notification.create({
        user_email: 'scheduling',   // scheduling role broadcast
        quote_id: quoteId,
        quote_number: quote.quote_number,
        type: 'scheduling',
        message: `✅ ${quote.customer_name} (${quote.quote_number}) is ready to schedule — all documents are in place.`,
        read: false,
      });
      console.log(`[checkSchedulingReadiness] Quote ${quoteId} is READY for scheduling.`);
    } else {
      // Notify the sales rep that docs are incomplete
      if (quote.sales_rep_email) {
        await base44.asServiceRole.entities.Notification.create({
          user_email: quote.sales_rep_email,
          quote_id: quoteId,
          quote_number: quote.quote_number,
          type: 'scheduling',
          message: `⚠️ ${quote.customer_name} (${quote.quote_number}) is missing: ${missing.join(', ')}. Scheduling cannot proceed until these are uploaded.`,
          read: false,
        });
      }
      console.log(`[checkSchedulingReadiness] Quote ${quoteId} is NOT ready. Missing: ${missing.join(', ')}`);
    }

    return Response.json({
      quote_id: quoteId,
      is_ready: isReady,
      checks,
      missing,
    });
  } catch (error) {
    console.error('[checkSchedulingReadiness] Error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});