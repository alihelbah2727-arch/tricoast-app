import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const TRADE_MAPPING = {
  'electric': 'Electrical',
  'electrical': 'Electrical',
  'electrician': 'Electrical',
  'electric for jones': 'Electrical',
  'plumber': 'Plumbing',
  'plumbing': 'Plumbing',
  'general': 'Labour',
  'general contractor': 'Labour',
  'general contractors': 'Labour',
  'general installer': 'Labour',
  'delivery driver': 'Labour',
  'painter': 'Painting',
  'glass': 'Glass',
  'countertop': 'Countertops',
  'remediation': 'Remediation',
  'tub reglazing': 'Remediation',
};

const VALID_TRADES = ['Carpentry', 'Countertops', 'Electrical', 'Glass', 'HVAC', 'Labour', 'Multiple', 'Painting', 'Plumbing', 'Remediation', 'Tile'];

function normalizeTrade(trade) {
  if (!trade) return null;
  const normalized = trade.trim().toLowerCase();
  if (TRADE_MAPPING[normalized]) {
    return TRADE_MAPPING[normalized];
  }
  if (VALID_TRADES.includes(trade)) {
    return trade;
  }
  return null;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    }
    if (user.role !== 'admin') {
      return new Response(JSON.stringify({ error: 'Admin access required' }), { status: 403 });
    }

    // Walk the whole roster page by page so a larger collection is never cut off.
    const subcontractors: any[] = [];
    let cursor: string | undefined;
    for (;;) {
      const page: any = await base44.asServiceRole.entities.Subcontractor.list({
        limit: 500,
        ...(cursor ? { cursor } : {}),
      });
      const items = page?.items || [];
      subcontractors.push(...items);
      cursor = page?.next_cursor || undefined;
      if (!cursor || items.length === 0) break;
    }

    const updates = [];
    const results = {
      total: subcontractors.length,
      updated: 0,
      unchanged: 0,
      errors: [],
    };

    for (const sub of subcontractors) {
      const newTrade = normalizeTrade(sub.trade);
      if (newTrade && newTrade !== sub.trade) {
        updates.push({
          id: sub.id,
          trade: newTrade,
        });
      } else if (!newTrade && sub.trade) {
        results.errors.push(`ID: ${sub.id}, Name: ${sub.name}, Current Trade: ${sub.trade}`);
      } else {
        results.unchanged++;
      }
    }

    if (updates.length > 0) {
      // bulkUpdate takes at most 500 records per call.
      for (let i = 0; i < updates.length; i += 500) {
        await base44.asServiceRole.entities.Subcontractor.bulkUpdate(updates.slice(i, i + 500));
      }
      results.updated = updates.length;
    }

    return new Response(JSON.stringify(results), { status: 200 });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  }
});