import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { formatCurrency } from '@/lib/quoteUtils';
import { HardHat, Briefcase, MapPin, User, ChevronDown, ChevronRight } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts';

const TRADE_COLORS = {
  Carpentry: 'bg-amber-50 text-amber-700 border-amber-200',
  Countertops: 'bg-stone-50 text-stone-700 border-stone-200',
  Electrical: 'bg-yellow-50 text-yellow-700 border-yellow-200',
  Glass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  HVAC: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Labour: 'bg-slate-50 text-slate-700 border-slate-200',
  Multiple: 'bg-purple-50 text-purple-700 border-purple-200',
  Painting: 'bg-rose-50 text-rose-700 border-rose-200',
  Plumbing: 'bg-blue-50 text-blue-700 border-blue-200',
  Remediation: 'bg-orange-50 text-orange-700 border-orange-200',
  Tile: 'bg-teal-50 text-teal-700 border-teal-200',
  General: 'bg-slate-50 text-slate-700 border-slate-200',
};

const TRADE_SCOPE_KEYS = {
  Plumbing: 'plumbing_cost',
  Electrical: 'electrical_cost',
  HVAC: 'hvac_cost',
  General: 'labour_cost',
};

export default function ContractorWorkloadPanel({ soldQuotes, reports = [], allServiceLines = [] }) {
  const [expanded, setExpanded] = useState({});

  const { data: subcontractors = [], isLoading: loadingSubcontractors } = useQuery({
    queryKey: ['subcontractors-reporting'],
    queryFn: () => base44.entities.Subcontractor.filter({ is_active: true }, null, 500),
  });

  const { data: installers = [], isLoading: loadingInstallers } = useQuery({
    queryKey: ['installers-reporting'],
    queryFn: () => base44.entities.Installer.filter({ is_active: true }, null, 500),
  });

  // Build contractor list from subcontractors + installers
  const contractors = useMemo(() => {
    // Create vendor lookup map for installers
    const vendorMap = {};
    installers.forEach(i => {
      if (i.vendor_id) {
        if (!vendorMap[i.vendor_id]) vendorMap[i.vendor_id] = [];
        vendorMap[i.vendor_id].push(i);
      }
    });

    // Map subcontractors with their installers
    return subcontractors.map(s => ({
      ...s,
      installers: vendorMap[s.id] || [],
      installer_count: (vendorMap[s.id] || []).length,
    }));
  }, [subcontractors, installers]);

  // Build contractor assignment map from service lines
  const contractorAssignmentMap = useMemo(() => {
    const map = {};
    allServiceLines.forEach(s => {
      if (s.assigned_contractor_name && s.assigned_contractor_trade && s.quote_id) {
        if (!map[s.assigned_contractor_name]) map[s.assigned_contractor_name] = {};
        map[s.assigned_contractor_name][s.quote_id] = s.assigned_contractor_trade;
      }
    });
    return map;
  }, [allServiceLines]);

  // Map contractors to their active projects - only include those with sold jobs
  const contractorWorkload = useMemo(() => {
    return contractors
      .map(c => {
        const assignments = contractorAssignmentMap[c.name] || {};
        const assignedQuoteIds = Object.keys(assignments);
        const assignedQuotes = soldQuotes.filter(q => assignedQuoteIds.includes(q.id));
        
        // Fallback to region matching if no direct assignments
        const regionMatched = assignedQuotes.length === 0 && c.region
          ? soldQuotes.filter(q => q.region && q.region.toLowerCase().includes(c.region.toLowerCase()))
          : [];
        
        const matched = assignedQuotes.length > 0 ? assignedQuotes : regionMatched;
        
        return { 
          ...c, 
          activeProjects: matched,
          isDirectAssignment: assignedQuotes.length > 0,
        };
      })
      .filter(c => c.activeProjects.length > 0) // Only show contractors with sold jobs
      .sort((a, b) => b.activeProjects.length - a.activeProjects.length);
  }, [contractors, soldQuotes, contractorAssignmentMap]);

  const toggleExpand = (name) => setExpanded(prev => ({ ...prev, [name]: !prev[name] }));

  // Build payout vs estimate chart data per contractor
  const payoutChartData = useMemo(() => {
    const soldQuoteIds = new Set(soldQuotes.map(q => q.id));

    // reportMap: quoteId -> report
    const reportMap = {};
    reports.forEach(r => { reportMap[r.quote_id] = r; });

    // Scope cost estimate per contractor: sum scope_labour_prices for their assigned trade
    const scopeCostMap = {}; // contractorName -> total scope estimate
    allServiceLines.forEach(s => {
      if (!s.assigned_contractor_name || !s.assigned_contractor_trade || !soldQuoteIds.has(s.quote_id)) return;
      const name = s.assigned_contractor_name;
      const trade = s.assigned_contractor_trade;
      const price = s.scope_labour_prices?.[trade] || 0;
      scopeCostMap[name] = (scopeCostMap[name] || 0) + price;
    });

    // Actual payout per contractor: sum the trade cost from QuoteReport
    const payoutMap = {}; // contractorName -> total actual payout
    // We need to match contractor → trade → report trade cost
    // Build: contractorName -> { quoteId -> trade }
    const contractorQuoteTradeMap = {};
    allServiceLines.forEach(s => {
      if (!s.assigned_contractor_name || !s.assigned_contractor_trade || !soldQuoteIds.has(s.quote_id)) return;
      const name = s.assigned_contractor_name;
      if (!contractorQuoteTradeMap[name]) contractorQuoteTradeMap[name] = {};
      contractorQuoteTradeMap[name][s.quote_id] = s.assigned_contractor_trade;
    });

    Object.entries(contractorQuoteTradeMap).forEach(([name, quoteTradeMap]) => {
      let total = 0;
      Object.entries(quoteTradeMap).forEach(([quoteId, trade]) => {
        const report = reportMap[quoteId];
        if (!report) return;
        const key = TRADE_SCOPE_KEYS[trade] || 'labour_cost';
        total += report[key] || 0;
      });
      payoutMap[name] = total;
    });

    // Merge into chart rows — only include contractors with at least one value
    const allNames = new Set([...Object.keys(scopeCostMap), ...Object.keys(payoutMap)]);
    return [...allNames]
      .map(name => ({
        name: name.split(' ')[0], // shorten for chart
        fullName: name,
        'Scope Estimate': Math.round((scopeCostMap[name] || 0)),
        'Actual Payout': Math.round((payoutMap[name] || 0)),
      }))
      .filter(d => d['Scope Estimate'] > 0 || d['Actual Payout'] > 0)
      .sort((a, b) => b['Scope Estimate'] - a['Scope Estimate'])
      .slice(0, 15);
  }, [soldQuotes, reports, allServiceLines]);

  if (loadingSubcontractors || loadingInstallers) {
    return (
      <div className="flex justify-center py-12">
        <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  const totalActive = contractorWorkload.reduce((s, c) => s + c.activeProjects.length, 0);

  return (
    <div className="space-y-4">
      {/* Payout vs Estimate Chart */}
      {payoutChartData.length > 0 && (
        <Card className="p-6">
          <h3 className="text-sm font-semibold mb-1">Payout vs. Quote Estimate by Contractor</h3>
          <p className="text-xs text-muted-foreground mb-4">
            Scope estimate = sum of assigned scope prices on service line items. Actual payout = trade cost recorded in Quote Reports.
          </p>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={payoutChartData} margin={{ top: 4, right: 16, bottom: 40, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11 }}
                angle={-30}
                textAnchor="end"
                interval={0}
              />
              <YAxis tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(v, name) => [formatCurrency(v), name]}
                labelFormatter={(label, payload) => payload?.[0]?.payload?.fullName || label}
              />
              <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
              <Bar dataKey="Scope Estimate" fill="#1B2A4A" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Actual Payout" fill="#F26522" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Total Contractors</p>
          <p className="text-2xl font-bold">{contractorWorkload.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Active Projects</p>
          <p className="text-2xl font-bold text-primary">{totalActive}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Avg Projects / Contractor</p>
          <p className="text-2xl font-bold">
            {contractorWorkload.length > 0 ? (totalActive / contractorWorkload.length).toFixed(1) : '0'}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Contractors with Work</p>
          <p className="text-2xl font-bold text-emerald-600">
            {contractorWorkload.filter(c => c.activeProjects.length > 0).length}
          </p>
        </Card>
      </div>

      {/* Contractor List */}
      <Card className="p-6">
        <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
          <HardHat className="w-4 h-4" /> Contractor Workload — Active Projects
        </h3>
        {contractorWorkload.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">No contractors found.</p>
        ) : (
          <div className="space-y-2">
            {contractorWorkload.map(c => (
              <div key={c.name} className="border rounded-lg overflow-hidden">
                {/* Contractor Header Row */}
                <button
                  className="w-full flex items-center gap-3 p-3 hover:bg-muted/30 transition-colors text-left"
                  onClick={() => toggleExpand(c.name)}
                >
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border shrink-0 ${TRADE_COLORS[c.trade] || 'bg-muted text-muted-foreground border-border'}`}>
                    {c.trade}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{c.name}</p>
                    <div className="flex items-center gap-3 mt-0.5">
                      {c.region && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <MapPin className="w-3 h-3" />{c.region}
                        </span>
                      )}
                      {c.email && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground hidden sm:flex">
                          <User className="w-3 h-3" />{c.email}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-full ${
                      c.activeProjects.length > 0
                        ? 'bg-primary/10 text-primary'
                        : 'bg-muted text-muted-foreground'
                    }`}>
                      <Briefcase className="w-3 h-3" />
                      {c.activeProjects.length} active
                    </span>
                    {c.activeProjects.length > 0 && (
                      expanded[c.name]
                        ? <ChevronDown className="w-4 h-4 text-muted-foreground" />
                        : <ChevronRight className="w-4 h-4 text-muted-foreground" />
                    )}
                  </div>
                </button>

                {/* Expanded Projects List */}
                {expanded[c.name] && c.activeProjects.length > 0 && (
                  <div className="border-t bg-muted/20">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b bg-muted/40">
                          <th className="text-left py-2 px-4 font-medium text-muted-foreground">Quote #</th>
                          <th className="text-left py-2 px-4 font-medium text-muted-foreground">Customer</th>
                          <th className="text-left py-2 px-4 font-medium text-muted-foreground">Renovation Type</th>
                          <th className="text-left py-2 px-4 font-medium text-muted-foreground">Region</th>
                          <th className="text-right py-2 px-4 font-medium text-muted-foreground">Total</th>
                          <th className="text-left py-2 px-4 font-medium text-muted-foreground">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {c.activeProjects.map(q => (
                          <tr key={q.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                            <td className="py-2 px-4 font-mono">{q.quote_number}</td>
                            <td className="py-2 px-4 font-medium">{q.customer_name}</td>
                            <td className="py-2 px-4 text-muted-foreground">{q.renovation_type || '—'}</td>
                            <td className="py-2 px-4 text-muted-foreground">{q.region || '—'}</td>
                            <td className="py-2 px-4 text-right font-semibold">{formatCurrency(q.total)}</td>
                            <td className="py-2 px-4">
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-xs font-medium">
                                {q.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}