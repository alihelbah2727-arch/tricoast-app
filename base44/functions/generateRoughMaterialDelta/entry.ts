import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';
import { lookupPrice, coercePrice } from '../../shared/homeDepotPriceLookup.ts';
import { deriveConfidence, validateRoughMaterialsList } from '../../shared/roughMaterialConfidence.ts';
import { refreshOrderTotal } from '../../shared/materialOrderTotal.ts';

// Scope-change delta generator. Triggered by the "Regenerate Rough Materials on
// Scope Change" workflow when an after-sale scope change sets
// scope_change_for_scheduling_at on a sold Quote. Instead of regenerating the
// full rough materials list, this compares the current scope + photos against
// the most recent saved (non-delta) list and produces ONLY the additional
// materials required by the change — appended to the job's MaterialOrder
// without removing the baseline's rough line items. Notifies the assigned PM.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({} as any)) || {};
    const quoteId = body?.quote_id;
    if (!quoteId) {
      return Response.json({ error: 'quote_id is required' }, { status: 400 });
    }

    const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    const quoteNumber = quote.quote_number || '';
    const customerName = quote.customer_name || 'Customer';
    const renovationType = quote.renovation_type || '';
    const pmEmail = quote.project_manager_email;
    const pmName = quote.project_manager_name || 'Project Manager';
    const scopeNote = quote.scope_change_for_scheduling_note || quote.after_sold_notes || '';
    const scopeChangedAt = quote.scope_change_for_scheduling_at;

    if (!quoteNumber) {
      return Response.json({ error: 'Quote has no quote_number' }, { status: 400 });
    }

    // Baseline = most recent non-delta list for this quote.
    const lists = await base44.asServiceRole.entities.RoughMaterialList.filter(
      { quote_id: quoteId },
      '-created_date',
      20
    );
    const baseline = lists.find((l: any) => !l.is_delta) || lists[0];
    if (!baseline) {
      return Response.json({
        skipped: 'No existing rough materials list to delta against — run a full generation first',
      });
    }

    // Duplicate guard: if a delta was already produced for this scope change, skip.
    if (scopeChangedAt) {
      const changedMs = new Date(scopeChangedAt).getTime();
      const already = lists.some(
        (l: any) => l.is_delta && new Date(l.created_date).getTime() >= changedMs
      );
      if (already) {
        return Response.json({ skipped: 'Delta already generated for this scope change' });
      }
    }

    // Gather context for the delta decision.
    const serviceLines = await base44.asServiceRole.entities.ServiceLineItem.filter(
      { quote_id: quoteId },
      'sort_order',
      200
    );
    const scopeText = serviceLines
      .map((s: any) => `- ${s.service_name || ''}: ${s.description || ''}`)
      .join('\n')
      .slice(0, 8000);

    let photoContext = '';
    try {
      const interp = await base44.asServiceRole.functions.invoke('interpretQuoteAttachments', {
        quote_id: quoteId,
      });
      if (interp?.interpretations?.length) {
        photoContext = interp.interpretations
          .map((i: any) => `- [${i.attachment_type || 'photo'}] ${i.interpretation || ''}`)
          .join('\n')
          .slice(0, 4000);
      }
    } catch (e) {
      console.log('interpretQuoteAttachments unavailable:', e.message);
    }

    let learningNotes = '';
    try {
      const notes = await base44.asServiceRole.entities.AgentLearningNote.filter(
        { agent_name: 'rough_materials_advisor', is_active: true },
        '-created_date',
        20
      );
      if (notes.length) {
        learningNotes = notes.map((n: any) => `- ${n.note}`).join('\n').slice(0, 3000);
      }
    } catch {
      /* best-effort */
    }

    const baselineItems = await base44.asServiceRole.entities.RoughMaterialItem.filter(
      { list_id: baseline.id },
      'sort_order',
      500
    );
    const baselineText =
      baselineItems
        .map(
          (it: any, i: number) =>
            `${i + 1}. ${it.description || ''} | SKU ${it.sku || '—'} | store ${it.store_qty || 0} shop ${it.shop_qty || 0} | ${it.unit || ''} | $${it.unit_price || 0}${it.colour ? ' | ' + it.colour : ''}`
        )
        .join('\n') || '(empty)';

    const prompt =
      `You are the TriCoast Rough Materials Advisor operating in DELTA MODE. A sold job's after-sale scope changed and a full rough materials list already exists. Produce ONLY the additional rough materials required by the change that are NOT already covered by the existing list — do NOT repeat materials already present in sufficient quantity.\n\n` +
      `Renovation type: ${renovationType}\n\n` +
      `EXISTING SAVED ROUGH MATERIALS LIST (baseline — do not re-output these):\n${baselineText}\n\n` +
      `CURRENT SCOPE OF WORK (ServiceLineItem descriptions):\n${scopeText || '(none)'}\n\n` +
      `SCOPE CHANGE NOTE (what changed after sale):\n${scopeNote || '(see after_sold_notes)'}\n\n` +
      `PHOTO / DRAWING INTERPRETATIONS:\n${photoContext || '(none)'}\n\n` +
      `ACTIVE LEARNING NOTES (apply where relevant):\n${learningNotes || '(none)'}\n\n` +
      `KEY RULES: Classify shower base (tiled → sand mix + 2x4 curb + construction screws, NO spray foam; prefab → Sika Boom, NO sand mix). DensShield needs backer-board screws (20/sheet) + mesh tape. Vapour barrier ONLY when exterior wall opened. Walls unsanded grout, floors sanded grout. Tile edge 96in/piece. 2x framing → construction screws; plywood → flooring screws; drywall → drywall screws. Include clear + white silicone. If a SKU is not from the workbook, leave unit_price at 0 (the system prices it from the Home Depot cache) and note "SKU REQUIRED" if unsure. Do not invent prices.\n\n` +
      `Return JSON: { "delta_summary": "<short human summary like '+2 sand mix, +1 DensShield sheet'>", "materials": [ { "description": "", "sku": "", "store_qty": 0, "shop_qty": 0, "colour": "", "unit": "", "notes": "" } ] }. If no additional materials are needed, return an empty materials array and delta_summary "No additional materials required".`;

    const llmRes = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt,
      model: 'claude_sonnet_4_6',
      response_json_schema: {
        type: 'object',
        properties: {
          delta_summary: { type: 'string' },
          materials: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                description: { type: 'string' },
                sku: { type: 'string' },
                store_qty: { type: 'number' },
                shop_qty: { type: 'number' },
                colour: { type: 'string' },
                unit: { type: 'string' },
                notes: { type: 'string' },
              },
              required: ['description'],
            },
          },
        },
        required: ['delta_summary', 'materials'],
      },
    });
    const llmData = (llmRes as any)?.data ?? llmRes;
    const materials: any[] = Array.isArray(llmData?.materials) ? llmData.materials : [];
    const deltaSummary: string = llmData?.delta_summary || '';

    if (!materials.length) {
      if (pmEmail) {
        try {
          await base44.asServiceRole.integrations.Core.SendEmail({
            to: pmEmail,
            subject: `Scope Change Review — No New Materials: ${quoteNumber} (${customerName})`,
            body: `Hi ${pmName},\n\nThe after-sale scope changed for ${customerName} (${quoteNumber}). The Rough Materials Advisor reviewed the change against the existing list and found NO additional rough materials are required.\n\nScope change note: ${scopeNote || '(see quote)'}\n\nNo action needed unless you disagree.`,
          });
        } catch {
          /* best-effort */
        }
      }
      return Response.json({
        success: true,
        delta_summary: deltaSummary || 'No additional materials required',
        materials_added: 0,
        baseline_list_id: baseline.id,
      });
    }

    // Coerce + backfill prices via the price cache (fast on repeat SKUs).
    for (const m of materials) {
      if (m.unit_price == null || typeof m.unit_price !== 'number') {
        m.unit_price = coercePrice(m.unit_price) ?? 0;
      }
    }
    const needPrice = materials.filter(
      (m) => (!m.unit_price || m.unit_price <= 0) && (m.sku || m.description)
    );
    if (needPrice.length) {
      const queue = [...needPrice];
      const CONCURRENCY = 5;
      const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
        while (queue.length) {
          const m = queue.shift();
          if (!m) break;
          try {
            const r = await lookupPrice(base44, m.sku || m.description, { timeoutMs: 30000 });
            if (r?.unit_price && r.unit_price > 0) {
              m.unit_price = r.unit_price;
            } else if (!m.notes) {
              m.notes = 'PRICE NOT FOUND — SKU REQUIRED';
            }
          } catch {
            /* skip */
          }
        }
      });
      await Promise.all(workers);
    }

    // Create the delta list header.
    const deltaList = await base44.asServiceRole.entities.RoughMaterialList.create({
      quote_id: quoteId,
      quote_number: quoteNumber,
      customer_name: customerName,
      created_by: 'Scope Change Delta (auto)',
      date_created: new Date().toISOString().split('T')[0],
      status: 'final',
      item_count: materials.length,
      is_delta: true,
      delta_summary: deltaSummary,
      delta_of_list_id: baseline.id,
    });

    const roughItems = materials.map((m, idx) => {
      const c = deriveConfidence(m);
      return {
        list_id: deltaList.id,
        description: m.description || '',
        sku: m.sku || '',
        store_qty: Number(m.store_qty) || 0,
        shop_qty: Number(m.shop_qty) || 0,
        colour: m.colour || '',
        unit: m.unit || '',
        unit_price: Number(m.unit_price) || 0,
        notes: m.notes || '',
        confidence: c.confidence,
        confidence_reason: c.reason,
        sort_order: idx,
      };
    });
    for (let i = 0; i < roughItems.length; i += 25) {
      await base44.asServiceRole.entities.RoughMaterialItem.bulkCreate(roughItems.slice(i, i + 25));
    }

    // Append delta line items to the existing MaterialOrder (never remove originals).
    let orderLinked = false;
    try {
      const orders = await base44.asServiceRole.entities.MaterialOrder.filter({ quote_id: quoteId });
      const order = orders[0];
      if (order) {
        const lineItems = materials.map((m) => {
          const c = deriveConfidence(m);
          const qty = (Number(m.store_qty) || 0) + (Number(m.shop_qty) || 0) || 1;
          const up = Number(m.unit_price) || 0;
          return {
            material_order_id: order.id,
            material_type: 'Rough',
            rough_material_list_id: deltaList.id,
            material: m.description || '',
            description: m.notes || '',
            sku: m.sku || '',
            colour: m.colour || '',
            quantity: qty,
            unit_price: up,
            material_allowance: up,
            total_allowance: up * qty,
            source: 'Stock',
            needs_review: c.confidence === 'low',
            review_reason: c.confidence === 'low' ? c.reason : '',
          };
        });
        for (let i = 0; i < lineItems.length; i += 25) {
          await base44.asServiceRole.entities.MaterialLineItem.bulkCreate(lineItems.slice(i, i + 25));
        }
        await refreshOrderTotal(base44, order.id); // M05: keep the saved total in step with the lines
        orderLinked = true;
      }
    } catch (e) {
      console.log('MaterialOrder append skipped:', e.message);
    }

    const validation = validateRoughMaterialsList(materials, renovationType);

    // Notify the PM.
    if (pmEmail) {
      try {
        const appUrl = 'https://tricoast-os.com';
        const advisorUrl = `${appUrl}/rough-materials-advisor`;
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: pmEmail,
          subject: `Scope Change — Rough Materials Delta Ready: ${quoteNumber} (${customerName})`,
          body: `Hi ${pmName},\n\nThe after-sale scope changed for ${customerName} (${quoteNumber} — ${renovationType}). The Rough Materials Advisor generated a DELTA list of only the additional materials needed for the change.\n\nDelta: ${deltaSummary}\nItems added: ${materials.length}\n\nReview and approve before the PO goes out:\n${advisorUrl}\n\nScope change note: ${scopeNote || '(see quote)'}`,
        });
        await base44.asServiceRole.entities.EmailLog.create({
          type: 'general',
          quote_id: quote.id,
          quote_number: quoteNumber,
          customer_name: customerName,
          recipient_email: pmEmail,
          recipients: pmEmail,
          subject: `Scope Change — Rough Materials Delta Ready: ${quoteNumber} (${customerName})`,
          sent_by_email: 'system',
          status: 'success',
          details: `Rough materials delta auto-generated on after-sold scope change: ${deltaSummary}`,
        });
      } catch (e) {
        console.error('PM delta email failed:', e.message);
      }
    }

    return Response.json({
      success: true,
      delta_list_id: deltaList.id,
      baseline_list_id: baseline.id,
      delta_summary: deltaSummary,
      materials_added: materials.length,
      order_linked: orderLinked,
      validation,
      pm_notified: !!pmEmail,
    });
  } catch (error) {
    console.error('generateRoughMaterialDelta error:', error);
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
});