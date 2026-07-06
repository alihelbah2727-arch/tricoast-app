import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

function generateQuoteNumber() {
  const now = new Date();
  const year = now.getFullYear().toString().slice(-2);
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(Math.random() * 9000) + 1000;
  return `Q${year}${month}${day}-${rand}`;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { quoteIds } = await req.json();

    if (!quoteIds || quoteIds.length < 2) {
      return Response.json({ error: 'At least 2 quotes are required to merge' }, { status: 400 });
    }

    // Fetch all quotes
    const quotes = await Promise.all(
      quoteIds.map(id => base44.entities.Quote.filter({ id }).then(r => r[0]))
    );

    if (quotes.some(q => !q)) {
      return Response.json({ error: 'One or more quotes not found' }, { status: 404 });
    }

    // Use the first quote as the "primary" for customer/rep info
    const primary = quotes[0];

    // Fetch all service and material line items for all quotes
    const [allServices, allMaterials] = await Promise.all([
      Promise.all(quoteIds.map(id => base44.entities.ServiceLineItem.filter({ quote_id: id }))),
      Promise.all(quoteIds.map(id => base44.entities.MaterialLineItem.filter({ quote_id: id }))),
    ]);

    const combinedServices = allServices.flat();
    const combinedMaterials = allMaterials.flat();

    // Calculate totals from actual line items (not stored header fields which can be stale)
    const service_total = combinedServices
      .filter(s => !s.is_optional)
      .reduce((s, item) => s + (item.total_price || 0), 0);

    const rawMaterialTotal = combinedMaterials.reduce((s, m) => {
      const unitVal = (m.unit_price || 0) > 0 ? (m.unit_price || 0) : (m.material_allowance || 0);
      return s + unitVal * (m.quantity || 1);
    }, 0);
    const material_total = rawMaterialTotal * 1.55;

    // Use management fee, condo charge settings from primary quote
    const management_fee = quotes.some(q => q.management_fee_enabled)
      ? quotes.reduce((s, q) => s + (q.management_fee || 0), 0)
      : 0;
    const condo_charge = quotes.some(q => q.condo_charge_enabled)
      ? quotes.reduce((s, q) => s + (q.condo_charge || 0), 0)
      : 0;
    const materials_markup = 0;

    const tax_rate = primary.tax_rate || 13;
    const subtotal = service_total + material_total + condo_charge + management_fee;
    const tax_amount = subtotal * (tax_rate / 100);
    const total = subtotal + tax_amount;
    const commission_amount = 0; // Will be recalculated when quote is opened

    // Combine notes
    const notes = quotes
      .filter(q => q.notes)
      .map(q => `[${q.quote_number}]: ${q.notes}`)
      .join('\n\n');

    // Create the merged quote
    const mergedQuote = await base44.entities.Quote.create({
      quote_number: generateQuoteNumber(),
      customer_id: primary.customer_id,
      customer_name: primary.customer_name,
      customer_email: primary.customer_email,
      customer_phone: primary.customer_phone,
      customer_address: primary.customer_address,
      store_number: primary.store_number,
      store_name: primary.store_name,
      district: primary.district,
      region: primary.region,
      renovation_type: primary.renovation_type,
      sales_rep_name: primary.sales_rep_name,
      sales_rep_email: primary.sales_rep_email,
      sales_rep_phone: primary.sales_rep_phone,
      quote_date: new Date().toISOString().split('T')[0],
      status: 'New',
      notes,
      management_fee_enabled: quotes.some(q => q.management_fee_enabled),
      condo_charge_enabled: quotes.some(q => q.condo_charge_enabled),
      materials_markup_pct: primary.materials_markup_pct || 0,
      tax_rate,
      service_total,
      material_total,
      management_fee,
      condo_charge,
      materials_markup,
      subtotal,
      tax_amount,
      total,
      commission_amount,
      merged_from_quote_ids: quoteIds,
    });

    // Copy all service line items to merged quote, stamping source renovation type
    for (let qi = 0; qi < quoteIds.length; qi++) {
      const sourceRenovationType = quotes[qi].renovation_type || '';
      for (const s of allServices[qi]) {
        const { id, created_date, updated_date, created_by, ...sData } = s;
        
        // Sanitize scope_description to only include the relevant trade descriptions
        if (sData.scope_description) {
          try {
            const parsed = typeof sData.scope_description === 'string'
              ? JSON.parse(sData.scope_description)
              : sData.scope_description;
            
            // Determine which trade this item belongs to
            const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
            const cat = sData.service_type || sData.category || '';
            let itemTrade = 'Labour';
            
            if (sData.assigned_scopes?.length > 0) {
              itemTrade = sData.assigned_scopes[0];
            } else {
              const prices = sData.scope_labour_prices || {};
              const byPrice = TRADES.filter(t => (prices[t] || 0) > 0)
                .sort((a, b) => (prices[b] || 0) - (prices[a] || 0));
              if (byPrice.length > 0) itemTrade = byPrice[0];
              else if (TRADES.includes(cat)) itemTrade = cat;
            }
            
            // Keep only the description for the determined trade
            if (parsed[itemTrade]) {
              sData.scope_description = { [itemTrade]: parsed[itemTrade] };
            }
          } catch (e) {
            // If parsing fails, leave scope_description as-is
          }
        }
        
        await base44.entities.ServiceLineItem.create({ ...sData, quote_id: mergedQuote.id, source_renovation_type: sourceRenovationType });
      }
    }

    // Copy all material line items to merged quote, stamping source renovation type
    for (let qi = 0; qi < quoteIds.length; qi++) {
      const sourceRenovationType = quotes[qi].renovation_type || '';
      for (const m of allMaterials[qi]) {
        const { id, created_date, updated_date, created_by, ...mData } = m;
        await base44.entities.MaterialLineItem.create({ ...mData, quote_id: mergedQuote.id, source_renovation_type: sourceRenovationType });
      }
    }

    // Mark original quotes as Merged
    await Promise.all(
      quoteIds.map(id => base44.entities.Quote.update(id, { status: 'Merged' }))
    );

    // Merge notifications disabled

    return Response.json({ success: true, mergedQuoteId: mergedQuote.id, mergedQuoteNumber: mergedQuote.quote_number });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});