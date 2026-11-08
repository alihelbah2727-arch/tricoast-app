import React, { useMemo } from 'react';
import { formatCurrency } from '@/lib/quoteUtils';

const TRADE_SCOPES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

export default function CostBreakdownCard({ soldQuotes, allServiceLines, combinedRows }) {
  const soldQuoteIdSet = useMemo(() => new Set(soldQuotes.map(q => q.id)), [soldQuotes]);
  const renoTypeMap = useMemo(() => {
    const map = {};
    soldQuotes.forEach(q => { map[q.id] = q.renovation_type || 'Other'; });
    return map;
  }, [soldQuotes]);

  // Group scope costs by renovation type across all sold quote line items
  const categoryBreakdown = useMemo(() => {
    const map = {};

    allServiceLines.forEach(s => {
      if (!soldQuoteIdSet.has(s.quote_id)) return;

      const renoType = renoTypeMap[s.quote_id] || 'Other';
      const prices = s.scope_labour_prices || {};
      const scopeTotal = TRADE_SCOPES.reduce((sum, t) => sum + (prices[t] || 0), 0);
      const cost = scopeTotal > 0 ? scopeTotal : (s.total_price || 0);

      if (!map[renoType]) map[renoType] = 0;
      map[renoType] += cost;
    });

    return Object.entries(map)
      .map(([label, value]) => ({ label, value }))
      .filter(item => item.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [allServiceLines, soldQuoteIdSet, renoTypeMap]);

  const totalServiceCosts = categoryBreakdown.reduce((s, item) => s + item.value, 0);
  const totalFinishedMaterials = combinedRows.reduce((s, r) => s + (r.materialCostPreMarkup || 0), 0);
  const totalRoughMaterials = combinedRows.reduce((s, r) => s + (r.rough_material_cost || 0), 0);
  const totalMaterials = totalFinishedMaterials + totalRoughMaterials;
  const totalHdFee = combinedRows.reduce((s, r) => s + r.hdFee, 0);
  const grandTotal = totalServiceCosts + totalMaterials + totalHdFee;

  const allItems = [
    ...categoryBreakdown,
    { label: 'Finished Materials', value: totalFinishedMaterials, isMeta: true },
    { label: 'Rough Materials', value: totalRoughMaterials, isMeta: true },
    { label: 'HD Fee (12.5%)', value: totalHdFee, isMeta: true },
  ];

  return (
    <div>
      <div style={{ maxHeight: 320, overflowY: 'auto', paddingRight: 4 }}>
        {allItems.map((item) => {
          const pct = grandTotal > 0 ? ((item.value / grandTotal) * 100).toFixed(1) : '0';
          return (
            <div key={item.label}>
              <div className="lgx-row" style={{ borderBottom: 0, paddingBottom: 0 }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
                <b style={{ whiteSpace: 'nowrap' }}>
                  {formatCurrency(item.value)}
                  <span style={{ color: '#5a5348', font: 'italic 13px Georgia, serif', marginLeft: 4 }}>({pct}%)</span>
                </b>
              </div>
              <div className="lgx-bar" style={{ width: `${pct}%`, background: item.isMeta ? '#a4452a' : '#7d8c73' }} />
            </div>
          );
        })}
      </div>
      {categoryBreakdown.length === 0 && (
        <p style={{ font: 'italic 15px Georgia, serif', color: '#5a5348', textAlign: 'center', padding: '16px 0', margin: 0 }}>
          No scope cost data found for sold quotes.
        </p>
      )}
    </div>
  );
}