import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { computeNetMaterialCost, MATERIAL_COST_THRESHOLD, subtotalBeforeMarkup } from '../../shared/materialCostCalc.ts';

const SOLD_STATUSES = ['Sold', 'Sold Paid in Full'];

/**
 * Returns all active sold quotes whose NET material cost (raw cost before the
 * 55% retail markup) exceeds 30% of the job subtotal. Powers the Finance Hub
 * "Material Cost Flags" tab. Same math as notifyHighMaterialCost so the list
 * and the alert always agree.
 *
 * Access: finance, contract_admin, admin.
 */
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'finance' && user.role !== 'contract_admin' && user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Pull all active sold quotes.
    const [sold, soldPif] = await Promise.all([
      base44.asServiceRole.entities.Quote.filter({ status: 'Sold' }, '-updated_date', 2000),
      base44.asServiceRole.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-updated_date', 1000),
    ]);
    const quotes = [...sold, ...soldPif].filter(q => q.is_active !== false);
    if (quotes.length === 0) {
      return Response.json({ flagged: [], threshold_pct: MATERIAL_COST_THRESHOLD * 100 });
    }

    const quoteIds = quotes.map(q => q.id);

    // Fetch all material line items for these quotes in one pass and group them.
    // MaterialLineItem has no RLS, so service-role reads everything.
    const allLineItems = await base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: { $in: quoteIds } });
    const itemsByQuote = new Map<string, any[]>();
    for (const m of allLineItems) {
      const arr = itemsByQuote.get(m.quote_id) || [];
      arr.push(m);
      itemsByQuote.set(m.quote_id, arr);
    }

    const flagged = [];
    for (const q of quotes) {
      const denom = subtotalBeforeMarkup(q);
      if (denom <= 0) continue;
      const { netMaterialCost } = computeNetMaterialCost(itemsByQuote.get(q.id) || []);
      const ratio = netMaterialCost / denom;
      if (ratio <= MATERIAL_COST_THRESHOLD) continue;
      flagged.push({
        quote_id: q.id,
        quote_number: q.quote_number || '',
        customer_name: q.customer_name || '',
        sales_rep_name: q.sales_rep_name || '',
        renovation_type: q.renovation_type || '',
        status: q.status,
        subtotal_before_markup: denom,
        net_material_cost: netMaterialCost,
        retail_material_total: q.material_total || 0,
        total: q.total || 0,
        material_pct: Number((ratio * 100).toFixed(1)),
      });
    }

    // Highest ratio first.
    flagged.sort((a, b) => b.material_pct - a.material_pct);

    return Response.json({
      flagged,
      count: flagged.length,
      threshold_pct: MATERIAL_COST_THRESHOLD * 100,
    });
  } catch (error) {
    console.error('getHighMaterialCostQuotes error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}