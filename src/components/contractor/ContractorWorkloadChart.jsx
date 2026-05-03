import React from 'react';
import { Card } from '@/components/ui/card';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { formatCurrency } from '@/lib/quoteUtils';

const TRADE_COLORS = {
  Plumbing: '#3b82f6',
  Electrical: '#f59e0b',
  HVAC: '#10b981',
  General: '#64748b',
};

export default function ContractorWorkloadChart({ contractors }) {
  // Top 10 by job count
  const data = contractors
    .filter(c => c.activeQuoteCount > 0)
    .sort((a, b) => b.activeQuoteCount - a.activeQuoteCount)
    .slice(0, 10)
    .map(c => ({
      name: c.name?.split(' ')[0] || 'Unknown',
      fullName: c.name,
      jobs: c.activeQuoteCount,
      tradeCost: c.totalMgmtFee,
      trade: c.trade,
    }));

  const tradeCostData = contractors
    .filter(c => c.totalMgmtFee > 0)
    .sort((a, b) => b.totalMgmtFee - a.totalMgmtFee)
    .slice(0, 10)
    .map(c => ({
      name: c.name?.split(' ')[0] || 'Unknown',
      fullName: c.name,
      tradeCost: c.totalMgmtFee,
      trade: c.trade,
    }));

  if (data.length === 0) return null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Workload by contractor */}
      <Card className="p-4">
        <h3 className="text-sm font-semibold mb-4">Workload by Contractor (Active Jobs)</h3>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} margin={{ top: 4, right: 8, bottom: 24, left: 0 }}>
            <XAxis dataKey="name" tick={{ fontSize: 11 }} angle={-35} textAnchor="end" interval={0} />
            <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
            <Tooltip
              formatter={(val, name, props) => [val, 'Jobs']}
              labelFormatter={(label, payload) => payload?.[0]?.payload?.fullName || label}
            />
            <Bar dataKey="jobs" radius={[4, 4, 0, 0]}>
              {data.map((entry, i) => (
                <Cell key={i} fill={TRADE_COLORS[entry.trade] || '#64748b'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </Card>

      {/* Trade cost by contractor */}
      <Card className="p-4">
        <h3 className="text-sm font-semibold mb-4">Trade Cost by Contractor</h3>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={tradeCostData} margin={{ top: 4, right: 8, bottom: 24, left: 0 }}>
            <XAxis dataKey="name" tick={{ fontSize: 11 }} angle={-35} textAnchor="end" interval={0} />
            <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} />
            <Tooltip
              formatter={(val) => [formatCurrency(val), 'Trade Cost']}
              labelFormatter={(label, payload) => payload?.[0]?.payload?.fullName || label}
            />
            <Bar dataKey="tradeCost" radius={[4, 4, 0, 0]}>
              {tradeCostData.map((entry, i) => (
                <Cell key={i} fill={TRADE_COLORS[entry.trade] || '#64748b'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </Card>
    </div>
  );
}