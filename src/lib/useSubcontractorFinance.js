import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

const nameKey = (value) => String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();

// Loads every subcontractor payout row (paged, so nothing is cut off by the
// record cap) so the finance report can show what has actually been released.
async function loadPayouts() {
  const rows = [];
  let cursor = null;
  for (let page = 0; page < 20; page += 1) {
    const res = await base44.entities.SubcontractorPayout.filter(
      {},
      { sort: '-payout_date', limit: 500, cursor }
    );
    const items = res?.items || [];
    rows.push(...items);
    if (!res?.has_more || !res?.next_cursor) break;
    cursor = res.next_cursor;
  }
  return rows;
}

/**
 * Subcontractor finance figures for the sold-quote set currently on screen:
 * contracted cost (the trade pricing saved on the job's scope lines), what has
 * been paid out against those jobs, and the balance still owing.
 */
export default function useSubcontractorFinance(serviceLines = [], soldQuoteIds) {
  const { data: payouts = [] } = useQuery({
    queryKey: ['subcontractor-finance-payouts'],
    queryFn: loadPayouts,
    staleTime: 60000,
  });

  const rows = useMemo(() => {
    const map = {};
    const ensure = (name) => {
      const key = nameKey(name);
      if (!key) return null;
      if (!map[key]) {
        map[key] = { name: String(name).trim(), trades: {}, jobs: new Set(), contracted: 0, paid: 0, extras: 0, lastPayout: null };
      }
      return map[key];
    };

    // Contracted cost — same pricing the subcontractor costs card has always used.
    serviceLines.forEach((s) => {
      if (!s.quote_id || !s.assigned_contractor_name) return;
      const row = ensure(s.assigned_contractor_name);
      if (!row) return;
      const trade = s.assigned_contractor_trade || 'General';
      const cost = (Number((s.scope_labour_prices || {})[trade]) || 0) * (Number(s.quantity) || 1);
      row.trades[trade] = (row.trades[trade] || 0) + cost;
      row.contracted += cost;
      row.jobs.add(s.quote_id);
    });

    // Money released, limited to the jobs in the current filter.
    payouts.forEach((p) => {
      if (!p.quote_id || (soldQuoteIds && !soldQuoteIds.has(p.quote_id))) return;
      const row = ensure(p.subcontractor_name);
      if (!row) return;
      row.paid += Number(p.payout_amount) || 0;
      row.extras += Number(p.extras_amount) || 0;
      if (p.quote_id) row.jobs.add(p.quote_id);
      if (p.payout_date && (!row.lastPayout || p.payout_date > row.lastPayout)) row.lastPayout = p.payout_date;
    });

    return Object.values(map)
      .map((row) => ({
        name: row.name,
        trades: row.trades,
        jobCount: row.jobs.size,
        contracted: row.contracted,
        paid: row.paid,
        extras: row.extras,
        lastPayout: row.lastPayout,
        balance: Math.max(0, row.contracted - row.paid),
      }))
      .sort((a, b) => b.balance - a.balance || b.contracted - a.contracted);
  }, [serviceLines, payouts, soldQuoteIds]);

  const totals = useMemo(() => ({
    contracted: rows.reduce((sum, r) => sum + r.contracted, 0),
    paid: rows.reduce((sum, r) => sum + r.paid, 0),
    balance: rows.reduce((sum, r) => sum + r.balance, 0),
    count: rows.length,
    owingCount: rows.filter(r => r.balance > 0).length,
  }), [rows]);

  return { rows, totals };
}