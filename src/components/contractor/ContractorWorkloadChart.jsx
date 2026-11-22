import React from 'react';
import { Card } from '@/components/ui/card';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  Cell, Legend, ReferenceLine
} from 'recharts';
import { formatCurrency } from '@/lib/quoteUtils';

const TRADE_COLORS = {
  Plumbing:   '#3b82f6',
  Electrical: '#f59e0b',
  HVAC:       '#10b981',
  General:    '#64748b',
  Labour:     '#8b5cf6',
};

const SCOPE_TRADE_COLORS = {
  Labour:     '#8b5cf6',
  Plumbing:   '#3b82f6',
  Electrical: '#f59e0b',
  HVAC:       '#10b981',
};

const SCOPE_TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

export default function ContractorWorkloadChart({ contractors, serviceLines = [] }) {
  // ── Chart 1: Active Jobs per contractor ──────────────────────────────
  const jobData = contractors
    .filter(c => c.activeQuoteCount > 0)
    .sort((a, b) => b.activeQuoteCount - a.activeQuoteCount)
    .slice(0, 10)
    .map(c => ({
      name: c.name?.split(' ')[0] || 'Unknown',
      fullName: c.name,
      jobs: c.activeQuoteCount,
      trade: c.trade,
    }));

  // ── Chart 2: Active Scopes per contractor (stacked by trade) ─────────
  // Count service line items where assigned_contractor_name matches
  const scopeCountMap = {}; // { contractorName: { Labour: 0, Plumbing: 0, ... } }
  serviceLines.forEach(s => {
    if (!s.assigned_contractor_name || !s.assigned_contractor_trade) return;
    const name = s.assigned_contractor_name;
    if (!scopeCountMap[name]) scopeCountMap[name] = { Labour: 0, Plumbing: 0, Electrical: 0, HVAC: 0 };
    const trade = s.assigned_contractor_trade;
    if (SCOPE_TRADES.includes(trade)) scopeCountMap[name][trade]++;
  });

  const scopeData = contractors
    .filter(c => c.name && scopeCountMap[c.name] && Object.values(scopeCountMap[c.name]).some(v => v > 0))
    .map(c => {
      const counts = scopeCountMap[c.name] || {};
      return {
        name: c.name?.split(' ')[0] || 'Unknown',
        fullName: c.name,
        trade: c.trade,
        total: Object.values(counts).reduce((a, b) => a + b, 0),
        ...counts,
      };
    })
    .sort((a, b) => b.total - a.total)
    .slice(0, 10);

  // Average scopes for reference line
  const avgScopes = scopeData.length > 0
    ? Math.round(scopeData.reduce((s, d) => s + d.total, 0) / scopeData.length)
    : 0;

  // ── Chart 3: Trade Cost ───────────────────────────────────────────────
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

  if (jobData.length === 0 && scopeData.length === 0 && tradeCostData.length === 0) return null;

  // Dynamic height for scope chart based on number of entries
  const scopeChartHeight = Math.max(260, scopeData.length * 28 + 80);

  return (
    <div className="space-y-4">
      {/* Active Scopes — full width, shown first as primary workload tool */}
      {scopeData.length > 0 && (
        <Card className="p-4">
          <div className="flex items-start justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold">Active Scopes by Contractor</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Scope line items currently assigned per contractor — use this to balance workload
              </p>
            </div>
            {avgScopes > 0 && (
              <span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded whitespace-nowrap">
                Avg: {avgScopes} scopes
              </span>
            )}
          </div>
          <ResponsiveContainer width="100%" height={scopeChartHeight}>
            <BarChart
              data={scopeData}
              layout="vertical"
              margin={{ top: 4, right: 40, bottom: 4, left: 80 }}
            >
              <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
              <YAxis type="category" dataKey="fullName" tick={{ fontSize: 11 }} width={78} />
              <Tooltip
                formatter={(val, name) => [val, name]}
              />
              <Legend
                wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
                iconType="square"
                iconSize={10}
              />
              {avgScopes > 0 && (
                <ReferenceLine
                  x={avgScopes}
                  stroke="#f97316"
                  strokeDasharray="4 3"
                  label={{ value: 'Avg', position: 'top', fontSize: 10, fill: '#f97316' }}
                />
              )}
              {SCOPE_TRADES.map(trade => (
                <Bar key={trade} dataKey={trade} stackId="scopes" fill={SCOPE_TRADE_COLORS[trade]} radius={[0, 0, 0, 0]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Active Jobs */}
        {jobData.length > 0 && (
          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-1">Active Jobs by Contractor</h3>
            <p className="text-xs text-muted-foreground mb-4">Number of active quotes assigned</p>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={jobData} margin={{ top: 4, right: 8, bottom: 40, left: 0 }}>
                <XAxis dataKey="name" tick={{ fontSize: 11 }} angle={-35} textAnchor="end" interval={0} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  formatter={(val) => [val, 'Jobs']}
                  labelFormatter={(label, payload) => payload?.[0]?.payload?.fullName || label}
                />
                <Bar dataKey="jobs" radius={[4, 4, 0, 0]}>
                  {jobData.map((entry, i) => (
                    <Cell key={i} fill={TRADE_COLORS[entry.trade] || '#64748b'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </Card>
        )}

        {/* Trade Cost */}
        {tradeCostData.length > 0 && (
          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-1">Trade Cost by Contractor</h3>
            <p className="text-xs text-muted-foreground mb-4">Total trade cost across active jobs</p>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={tradeCostData} margin={{ top: 4, right: 8, bottom: 40, left: 0 }}>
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
        )}
      </div>
    </div>
  );
}