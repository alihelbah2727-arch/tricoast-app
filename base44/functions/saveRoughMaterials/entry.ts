import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { lookupPrice, coercePrice } from '../../shared/homeDepotPriceLookup.ts';
import { deriveConfidence, validateRoughMaterialsList } from '../../shared/roughMaterialConfidence.ts';
import { sortByTemplateOrder } from '../../shared/roughTemplateOrder.ts';
import { notifyPmRoughMaterialsSaved } from '../../shared/pmRoughMaterialsNotify.ts';
import { refreshOrderTotal } from '../../shared/materialOrderTotal.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { customer_name, quote_id, quote_number, created_by, date_created } = body;
    let materials = body.materials;
    // Order items to match the Excel template: sections in sheet order, rows in sheet order within each.
    if (Array.isArray(materials)) materials = await sortByTemplateOrder(base44, materials);

    // Coerce unit_price from numeric strings (LLMs often pass "35.44" instead of a number).
    for (const m of materials) {
      if (m.unit_price == null || typeof m.unit_price !== 'number') {
        const coerced = coercePrice(m.unit_price);
        m.unit_price = coerced != null ? coerced : 0;
      }
    }

    // Server-side backfill: for any item missing a valid unit_price, look up the
    // price from homedepot.ca so the field is never left empty. Try the SKU first,
    // then fall back to the description. Concurrency-limited to avoid rate limits.
    const needLookup = materials.filter(m => (!m.unit_price || m.unit_price <= 0) && (m.sku || m.description));
    if (needLookup.length) {
      console.log(`Backfilling unit prices for ${needLookup.length} items via homedepot.ca lookup.`);
      const lookupOne = async (m) => {
        const q = m.sku || m.description;
        let r = await lookupPrice(base44, q, { timeoutMs: 40000 });
        if ((!r.unit_price || r.unit_price <= 0) && m.description && m.description !== q) {
          r = await lookupPrice(base44, m.description, { timeoutMs: 40000 });
        }
        return { m, r };
      };
      const queue = [...needLookup];
      const CONCURRENCY = 5;
      const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
        const out = [];
        while (queue.length) {
          const item = queue.shift();
          if (!item) break;
          out.push(await lookupOne(item));
        }
        return out;
      });
      const settled = (await Promise.all(workers)).flat();
      let filled = 0;
      for (const { m, r } of settled) {
        if (r && typeof r.unit_price === 'number' && r.unit_price > 0) {
          m.unit_price = r.unit_price;
          if (r.product_name && !m.sku) m.sku = r.sku || m.sku;
          filled++;
        } else {
          if (!m.notes) m.notes = '';
          if (!/PRICE NOT FOUND — SKU REQUIRED/i.test(m.notes)) {
            m.notes = (m.notes ? m.notes + ' | ' : '') + 'PRICE NOT FOUND — SKU REQUIRED';
          }
        }
      }
      console.log(`Backfilled ${filled}/${needLookup.length} unit prices.`);
    }

    if (!customer_name) {
      return Response.json({ error: 'customer_name is required' }, { status: 400 });
    }
    if (!materials || !Array.isArray(materials) || materials.length === 0) {
      return Response.json({ error: 'materials array is required and must not be empty' }, { status: 400 });
    }

    // Renovation type drives the validation rules; fetch from the quote when available.
    let renoType = '';
    let quote: any = null;
    if (quote_id) {
      try {
        quote = await base44.asServiceRole.entities.Quote.get(quote_id);
        if (quote?.renovation_type) renoType = quote.renovation_type;
      } catch { /* best-effort */ }
    }

    // Snapshot the advisor's original output (post-backfill, pre-PM-edit) so the
    // feedback loop can later diff the PM's edited version against it.
    const originalSnapshot = JSON.stringify(materials.map((m) => {
      const c = deriveConfidence(m);
      return {
        description: m.description || '',
        sku: m.sku || '',
        store_qty: typeof m.store_qty === 'number' ? m.store_qty : 0,
        shop_qty: typeof m.shop_qty === 'number' ? m.shop_qty : 0,
        colour: m.colour || '',
        unit: m.unit || '',
        unit_price: typeof m.unit_price === 'number' ? m.unit_price : 0,
        notes: m.notes || '',
        confidence: (m.confidence === 'high' || m.confidence === 'medium' || m.confidence === 'low') ? m.confidence : c.confidence,
        confidence_reason: m.confidence_reason || c.reason,
      };
    }));

    // 1. Create the rough material list header (for Advisor display)
    const list = await base44.asServiceRole.entities.RoughMaterialList.create({
      quote_id: quote_id || '',
      quote_number: quote_number || '',
      customer_name,
      created_by: created_by || user.full_name || user.email,
      date_created: date_created || new Date().toISOString().split('T')[0],
      status: 'final',
      item_count: materials.length,
      original_snapshot: originalSnapshot,
    });

    console.log(`Created RoughMaterialList ${list.id} for ${customer_name}`);

    // 2. Bulk create RoughMaterialItem records (for Advisor display)
    const roughItems = materials.map((m, idx) => {
      const c = deriveConfidence(m);
      const confidence = (m.confidence === 'high' || m.confidence === 'medium' || m.confidence === 'low') ? m.confidence : c.confidence;
      return {
        list_id: list.id,
        description: m.description || '',
        sku: m.sku || '',
        store_qty: typeof m.store_qty === 'number' ? m.store_qty : 0,
        shop_qty: typeof m.shop_qty === 'number' ? m.shop_qty : 0,
        colour: m.colour || '',
        unit: m.unit || '',
        unit_price: typeof m.unit_price === 'number' ? m.unit_price : 0,
        notes: m.notes || '',
        confidence,
        confidence_reason: m.confidence_reason || c.reason,
        sort_order: idx,
      };
    });

    for (let i = 0; i < roughItems.length; i += 25) {
      await base44.asServiceRole.entities.RoughMaterialItem.bulkCreate(roughItems.slice(i, i + 25));
    }

    console.log(`Created ${materials.length} RoughMaterialItem records for list ${list.id}`);

    // Pre-save validation report (bathroom system mix, DensShield fasteners, grout vs
    // surface, vapour-barrier justification, pricing & SKU coverage) + confidence tally.
    const validation = validateRoughMaterialsList(materials, renoType);
    let materialOrderId: string | null = null;

    // 3. If we have a quote_id, find or create the MaterialOrder for this quote,
    //    then save rough materials as MaterialLineItem records linked to it.
    if (quote_id && quote_number) {
      // Find existing MaterialOrder by quote_id first (most reliable), then fall back to order_number
      let materialOrders = await base44.asServiceRole.entities.MaterialOrder.filter({ quote_id });
      let materialOrder = materialOrders[0] || null;

      if (!materialOrder) {
        // Also try matching by order_number as fallback
        const byOrderNumber = await base44.asServiceRole.entities.MaterialOrder.filter({ order_number: quote_number });
        materialOrder = byOrderNumber[0] || null;
      }

      if (!materialOrder) {
        // Create a new MaterialOrder linked to the quote
        materialOrder = await base44.asServiceRole.entities.MaterialOrder.create({
          order_number: quote_number,
          quote_id,
          customer_name,
          order_date: new Date().toISOString().split('T')[0],
          status: 'Incomplete',
          total_amount: 0,
        });
        console.log(`Created MaterialOrder ${materialOrder.id} for quote ${quote_number}`);
      }

      // Remove previously saved rough material items for this order to avoid duplication
      const existingItems = await base44.asServiceRole.entities.MaterialLineItem.filter({ material_order_id: materialOrder.id });
      const roughExisting = existingItems.filter(item => item.material_type === 'Rough');
      for (const item of roughExisting) {
        await base44.asServiceRole.entities.MaterialLineItem.delete(item.id);
      }

      // Save rough materials as MaterialLineItem records with material_type: 'Rough'
      // NOTE: do NOT set quote_id here — that would cause them to appear in the finished materials tab.
      // They are linked only via material_order_id (the rough materials section).
      const lineItems = materials.map((m, idx) => {
        const c = deriveConfidence(m);
        const confidence = (m.confidence === 'high' || m.confidence === 'medium' || m.confidence === 'low') ? m.confidence : c.confidence;
        return {
          material_order_id: materialOrder.id,
          material_type: 'Rough',
          rough_material_list_id: list.id,
          material: m.description || '',
          description: m.notes || '',
          sku: m.sku || '',
          colour: m.colour || '',
          quantity: (typeof m.store_qty === 'number' ? m.store_qty : 0) + (typeof m.shop_qty === 'number' ? m.shop_qty : 0) || 1,
          unit_price: typeof m.unit_price === 'number' ? m.unit_price : 0,
          material_allowance: typeof m.unit_price === 'number' ? m.unit_price : 0,
          total_allowance: (typeof m.unit_price === 'number' ? m.unit_price : 0) * ((typeof m.store_qty === 'number' ? m.store_qty : 0) + (typeof m.shop_qty === 'number' ? m.shop_qty : 0) || 1),
          source: 'Stock',
          needs_review: confidence === 'low',
          review_reason: confidence === 'low' ? (m.confidence_reason || c.reason) : '',
        };
      });

      for (let i = 0; i < lineItems.length; i += 25) {
        await base44.asServiceRole.entities.MaterialLineItem.bulkCreate(lineItems.slice(i, i + 25));
      }

      console.log(`Saved ${lineItems.length} Rough MaterialLineItems to MaterialOrder ${materialOrder.id}`);
      // M05: the order was created at $0; save the real total of its lines so the Purchasing Hub
      // and the $5,000 approval see it (same rule as the Edit PO page).
      await refreshOrderTotal(base44, materialOrder.id);
      materialOrderId = materialOrder.id;
    }

    // The quote is marked as having a rough materials list. This is the only place the mark is
    // written, and only once the list has actually landed — so a run that failed or timed out
    // leaves no mark behind and the next gate (Payment 1 or documentation) can still start the
    // list, while a quote that already has one is never generated twice.
    if (quote?.id && !quote.rough_materials_generated_at) {
      await base44.asServiceRole.entities.Quote
        .update(quote.id, { rough_materials_generated_at: new Date().toISOString() })
        .catch((e) => console.error('Failed to mark quote as rough-materials generated:', e?.message || e));
    }

    // Tell the PM the list is ready — or the admins, when no PM is assigned yet. Sent here, at the
    // moment the list exists, rather than when the run starts, so nobody is ever told about a list
    // that was never written.
    const notify = quote
      ? await notifyPmRoughMaterialsSaved({ base44, quote, listId: list.id, itemCount: materials.length })
      : null;
    if (notify) console.log(`Rough materials ready notification for ${quote_number}:`, JSON.stringify(notify));

    return Response.json({
      success: true,
      list_id: list.id,
      ...(materialOrderId ? { material_order_id: materialOrderId } : {}),
      materials_written: materials.length,
      validation,
      message: materialOrderId
        ? `Saved ${materials.length} rough material items for ${customer_name}`
        : `Saved ${materials.length} rough material items for ${customer_name} (no MaterialOrder linked)`,
      notify,
    });
  } catch (error) {
    console.error('saveRoughMaterials error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});