import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    // Use service role to get accurate system-wide counts regardless of RLS
    const allQuotes = await base44.asServiceRole.entities.Quote.filter({ is_active: { $ne: false } });

    const statusCounts = {};
    for (const q of allQuotes) {
      const s = q.status || 'Unknown';
      statusCounts[s] = (statusCounts[s] || 0) + 1;
    }

    const sold = allQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
    const soldPaidInFull = allQuotes.filter(q => q.status === 'Sold Paid in Full');
    const active = allQuotes.filter(q => q.status !== 'Cancelled' && q.status !== 'Merged');

    return Response.json({
      total: allQuotes.length,
      total_active: active.length,
      sold_total: sold.length,
      sold_paid_in_full: soldPaidInFull.length,
      by_status: statusCounts,
    });
  } catch (error) {
    console.error('getQuoteStats error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}