import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, Legend } from 'recharts';
import { MapPin } from 'lucide-react';
import { getDisplayRegion } from '@/lib/regionUtils';

const REGION_COLORS = {
  'Alberta': '#F26522',
  'Ontario': '#1B2A4A',
  'British Columbia': '#0ea5e9',
  'Other': '#94a3b8',
};

function getColor(region) {
  return REGION_COLORS[region] || REGION_COLORS['Other'];
}

function fmt(val) {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(0)}K`;
  return `$${val.toFixed(0)}`;
}

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border rounded-lg shadow-lg p-3 text-sm">
      <p className="font-semibold mb-1">{label}</p>
      {payload.map(p => (
        <p key={p.name} style={{ color: p.fill }} className="font-medium">
          {p.name}: ${Number(p.value).toLocaleString('en-CA', { minimumFractionDigits: 0 })}
        </p>
      ))}
    </div>
  );
};

// `regions` narrows the chart to the regions the viewer may report on (a sales
// manager's managed regions). null/empty = every region.
export default function RegionalRevenueChart({ regions = null, storeNumber = 'all' }) {
  const regionKey = (regions || []).join('|');
  const { data: quotes = [], isLoading } = useQuery({
    queryKey: ['finance-regional-revenue', regionKey, storeNumber],
    queryFn: () => base44.entities.Quote.filter(
      {
        status: 'Sold',
        ...(regions?.length ? { region: { $in: regions } } : {}),
        ...(storeNumber !== 'all' ? { store_number: storeNumber } : {}),
      },
      '-created_date',
      1000
    ),
  });

  const { chartData, albertaTotal, otherTotal, grandTotal } = useMemo(() => {
    const regionMap = {};
    quotes.forEach(q => {
      if (q.is_active === false) return;
      const region = getDisplayRegion(q.region) || 'Other';
      if (!regionMap[region]) regionMap[region] = 0;
      regionMap[region] += q.subtotal || q.total || 0;
    });

    const chartData = Object.entries(regionMap)
      .map(([region, total]) => ({ region, total: Math.round(total) }))
      .sort((a, b) => b.total - a.total);

    const albertaTotal = regionMap['Alberta'] || 0;
    const otherTotal = Object.entries(regionMap)
      .filter(([r]) => r !== 'Alberta')
      .reduce((s, [, v]) => s + v, 0);
    const grandTotal = albertaTotal + otherTotal;

    return { chartData, albertaTotal, otherTotal, grandTotal };
  }, [quotes]);

  const albertaPct = grandTotal > 0 ? ((albertaTotal / grandTotal) * 100).toFixed(1) : 0;

  if (isLoading) {
    return (
      <Card className="p-6 mb-6">
        <div className="h-48 flex items-center justify-center">
          <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-6 mb-6">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-primary/10">
            <MapPin className="w-4 h-4 text-primary" />
          </div>
          <div>
            <h3 className="font-semibold text-base">Sales Revenue by Region</h3>
            <p className="text-xs text-muted-foreground">Sold quotes — pre-tax revenue</p>
          </div>
        </div>

        {/* Alberta highlight */}
        <div className="flex gap-4 text-sm">
          <div className="text-center">
            <div className="text-xs text-muted-foreground mb-0.5">Alberta</div>
            <div className="font-bold text-primary">{fmt(albertaTotal)}</div>
            <div className="text-xs text-muted-foreground">{albertaPct}% of total</div>
          </div>
          <div className="w-px bg-border" />
          <div className="text-center">
            <div className="text-xs text-muted-foreground mb-0.5">Other Regions</div>
            <div className="font-bold">{fmt(otherTotal)}</div>
            <div className="text-xs text-muted-foreground">{grandTotal > 0 ? (100 - Number(albertaPct)).toFixed(1) : 0}% of total</div>
          </div>
          <div className="w-px bg-border" />
          <div className="text-center">
            <div className="text-xs text-muted-foreground mb-0.5">Grand Total</div>
            <div className="font-bold">{fmt(grandTotal)}</div>
          </div>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="h-48 flex items-center justify-center text-muted-foreground text-sm">No sold quotes found</div>
      ) : (
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={chartData} margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="region" tick={{ fontSize: 12 }} />
            <YAxis tickFormatter={fmt} tick={{ fontSize: 11 }} width={56} />
            <Tooltip content={<CustomTooltip />} />
            <Bar dataKey="total" name="Revenue" radius={[4, 4, 0, 0]}>
              {chartData.map(entry => (
                <Cell key={entry.region} fill={getColor(entry.region)} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}

      {/* Legend */}
      <div className="flex flex-wrap gap-3 mt-3 justify-center">
        {chartData.map(entry => (
          <div key={entry.region} className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="w-3 h-3 rounded-sm inline-block" style={{ background: getColor(entry.region) }} />
            {entry.region}
          </div>
        ))}
      </div>
    </Card>
  );
}