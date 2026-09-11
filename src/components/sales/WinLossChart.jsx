import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, PieChart, Pie, Legend } from 'recharts';
import { TrendingUp, TrendingDown } from 'lucide-react';
import useManagerRegions from '@/lib/useManagerRegions';

const WIN_COLOR = '#10b981';
const LOSS_COLOR = '#ef4444';

const WIN_REASONS = ['Strong Relationship', 'Best Value', 'Referral', 'Price', 'Timeline', 'Other'];
const LOSS_REASONS = ['Price', 'Timeline', 'Scope / Design', 'Went with Competitor', 'No Response', 'Budget Cut', 'Project Cancelled', 'Other'];

const PALETTE = [
  '#6366f1', '#f59e0b', '#10b981', '#3b82f6', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6',
];

const REGIONS = ['Ontario', 'British Columbia', 'Calgary', 'Edmonton'];

export default function WinLossChart() {
  const [view, setView] = useState('both'); // 'wins' | 'losses' | 'both'
  const [regionFilter, setRegionFilter] = useState('all');
  const managerRegions = useManagerRegions();

  const { data: leads = [], isLoading } = useQuery({
    queryKey: ['leads-win-loss'],
    queryFn: () => base44.entities.Lead.filter({ status: { $in: ['Sold', 'Lost'] } }, '-created_date', 500),
  });

  const filteredLeads = useMemo(() => {
    let result = managerRegions.length ? leads.filter(l => managerRegions.includes(l.region)) : leads;
    if (regionFilter !== 'all') result = result.filter(l => l.region === regionFilter);
    return result;
  }, [leads, regionFilter, managerRegions]);

  const { wonLeads, lostLeads, winReasonData, lossReasonData, totalWon, totalLost } = useMemo(() => {
    const won = filteredLeads.filter(l => l.status === 'Sold' && l.closing_reason_category);
    const lost = filteredLeads.filter(l => l.status === 'Lost' && l.closing_reason_category);

    const countReasons = (arr) => {
      const freq = {};
      arr.forEach(l => {
        const r = l.closing_reason_category || 'Other';
        freq[r] = (freq[r] || 0) + 1;
      });
      return Object.entries(freq)
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count);
    };

    return {
      wonLeads: won,
      lostLeads: lost,
      winReasonData: countReasons(won),
      lossReasonData: countReasons(lost),
      totalWon: filteredLeads.filter(l => l.status === 'Sold').length,
      totalLost: filteredLeads.filter(l => l.status === 'Lost').length,
    };
  }, [filteredLeads]);

  const winRate = totalWon + totalLost > 0
    ? Math.round((totalWon / (totalWon + totalLost)) * 100)
    : null;

  if (isLoading) return (
    <Card className="p-6">
      <div className="flex justify-center py-8">
        <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    </Card>
  );

  const noData = winReasonData.length === 0 && lossReasonData.length === 0;

  return (
    <Card className="p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base font-semibold">Win / Loss Analysis</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Why deals are won or lost</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <select
            value={regionFilter}
            onChange={e => setRegionFilter(e.target.value)}
            className="text-xs border rounded-lg px-2.5 py-1.5 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="all">All Regions</option>
            {REGIONS.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
          {winRate != null && (
            <span className="text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-full">
              {winRate}% close rate
            </span>
          )}
          <div className="flex rounded-lg border overflow-hidden text-xs font-medium">
            {[
              { key: 'both', label: 'Both' },
              { key: 'wins', label: '🏆 Wins' },
              { key: 'losses', label: '📋 Losses' },
            ].map(opt => (
              <button
                key={opt.key}
                onClick={() => setView(opt.key)}
                className={`px-3 py-1.5 transition-colors ${view === opt.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {noData ? (
        <div className="text-center py-10 text-muted-foreground">
          <p className="text-sm font-medium">No reason data yet</p>
          <p className="text-xs mt-1">Set a "Reason for Win/Loss" on Sold or Lost leads to see trends here.</p>
        </div>
      ) : (
        <div className={`grid gap-6 ${view === 'both' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>

          {/* Wins */}
          {(view === 'wins' || view === 'both') && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                <span className="text-sm font-semibold text-emerald-700">Reasons for Winning</span>
                <span className="text-xs text-muted-foreground ml-auto">{wonLeads.length} tagged of {totalWon}</span>
              </div>
              {winReasonData.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">No win reasons recorded yet.</p>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={winReasonData} layout="vertical" margin={{ left: 0, right: 24 }}>
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v) => [`${v} leads`, 'Count']} />
                    <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                      {winReasonData.map((_, i) => (
                        <Cell key={i} fill={WIN_COLOR} fillOpacity={1 - i * 0.1} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          )}

          {/* Losses */}
          {(view === 'losses' || view === 'both') && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <TrendingDown className="w-4 h-4 text-red-500" />
                <span className="text-sm font-semibold text-red-600">Reasons for Losing</span>
                <span className="text-xs text-muted-foreground ml-auto">{lostLeads.length} tagged of {totalLost}</span>
              </div>
              {lossReasonData.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">No loss reasons recorded yet.</p>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={lossReasonData} layout="vertical" margin={{ left: 0, right: 24 }}>
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v) => [`${v} leads`, 'Count']} />
                    <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                      {lossReasonData.map((_, i) => (
                        <Cell key={i} fill={LOSS_COLOR} fillOpacity={1 - i * 0.1} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}