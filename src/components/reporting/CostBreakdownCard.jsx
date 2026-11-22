import React, { useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { formatCurrency } from '@/lib/reportingCurrency';

const SCOPE_COLORS = [
  'bg-amber-400', 'bg-blue-400', 'bg-emerald-400', 'bg-purple-400',
  'bg-cyan-400', 'bg-rose-400', 'bg-orange-400', 'bg-indigo-400',
  'bg-teal-400', 'bg-pink-400',
];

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
    <Card className="p-6">
      <h3 className="text-sm font-semibold mb-4">Cost Breakdown by Renovation Type (Sold Quotes)</h3>
      <div className="space-y-2.5 mt-2 max-h-80 overflow-y-auto pr-1">
        {allItems.map((item, idx) => {
          const pct = grandTotal > 0 ? ((item.value / grandTotal) * 100).toFixed(1) : '0';
          const color = item.isMeta
            ? (item.label.includes('Materials') ? 'bg-slate-400' : 'bg-red-400')
            : SCOPE_COLORS[idx % SCOPE_COLORS.length];
          return (
            <div key={item.label}>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-muted-foreground truncate max-w-[55%]">{item.label}</span>
                <span className="font-medium shrink-0 ml-2">
                  {formatCurrency(item.value)}
                  <span className="text-muted-foreground ml-1">({pct}%)</span>
                </span>
              </div>
              <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                <div className={`h-full ${color} rounded-full`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      {categoryBreakdown.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-4">No scope cost data found for sold quotes.</p>
      )}
    </Card>
  );
}