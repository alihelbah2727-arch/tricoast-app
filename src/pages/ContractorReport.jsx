import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { HardHat, Search, Users, Phone, Mail, ChevronDown, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { formatCurrency } from '@/lib/quoteUtils';

const TRADE_COLORS = {
  Plumbing: { bg: 'bg-blue-50', text: 'text-blue-700', dot: 'bg-blue-400' },
  Electrical: { bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-400' },
  HVAC: { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-400' },
  General: { bg: 'bg-slate-100', text: 'text-slate-700', dot: 'bg-slate-400' },
};

export default function ContractorReport() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [tradeFilter, setTradeFilter] = useState('all');

  const { data: contractors = [], isLoading: loadingContractors } = useQuery({
    queryKey: ['contractors-db'],
    queryFn: () => base44.entities.Contractor.list(),
  });

  const { data: spContractors = [], isLoading: loadingSP } = useQuery({
    queryKey: ['contractors-sp'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getSharePointContractors', {});
      return res.data.contractors || [];
    },
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['quotes-all'],
    queryFn: () => base44.entities.Quote.list('-created_date', 500),
  });

  const { data: reports = [] } = useQuery({
    queryKey: ['reports-all'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 500),
  });

  const { data: serviceLines = [] } = useQuery({
    queryKey: ['service-lines-all'],
    queryFn: () => base44.entities.ServiceLineItem.list('-created_date', 2000),
  });

  const [expandedContractor, setExpandedContractor] = useState(null);

  // Merge DB contractors + SP contractors (deduplicate by name)
  const allContractors = useMemo(() => {
    const merged = [...contractors];
    const existingNames = new Set(contractors.map(c => c.name?.toLowerCase()));
    for (const sp of spContractors) {
      if (!existingNames.has(sp.name?.toLowerCase())) {
        merged.push({ ...sp, _fromSP: true });
      }
    }
    return merged;
  }, [contractors, spContractors]);

  // Active quotes (not cancelled/lost)
  const activeQuotes = useMemo(() =>
    quotes.filter(q => ['In-progress', 'Sent', 'Sold', 'Sold Paid in Full'].includes(q.status)),
    [quotes]
  );

  // Build a map of quote_id -> report for quick lookup
  const reportMap = useMemo(() => {
    const map = {};
    reports.forEach(r => { map[r.quote_id] = r; });
    return map;
  }, [reports]);

  // Build a map: contractor name -> set of quote_ids they're assigned to (and the trade)
  const contractorAssignmentMap = useMemo(() => {
    // { contractorName: { quoteId: trade } }
    const map = {};
    serviceLines.forEach(s => {
      if (s.assigned_contractor_name && s.assigned_contractor_trade) {
        if (!map[s.assigned_contractor_name]) map[s.assigned_contractor_name] = {};
        map[s.assigned_contractor_name][s.quote_id] = s.assigned_contractor_trade;
      }
    });
    return map;
  }, [serviceLines]);

  const contractorStats = useMemo(() => {
    return allContractors.map(c => {
      const assignments = contractorAssignmentMap[c.name] || {};
      const assignedQuoteIds = Object.keys(assignments);

      // Match quotes that have a direct assignment to this contractor
      const assignedQuotes = activeQuotes.filter(q => assignedQuoteIds.includes(q.id));

      // Fall back to region-based matching if no direct assignments exist
      const regionMatched = assignedQuotes.length === 0 && c.region
        ? activeQuotes.filter(q => q.region && q.region.toLowerCase().includes(c.region.toLowerCase()))
        : [];

      const matched = assignedQuotes.length > 0 ? assignedQuotes : regionMatched;

      const jobs = matched.map(q => {
        const report = reportMap[q.id];
        const assignedTrade = assignments[q.id] || c.trade;
        let mgmtFee = 0;
        if (report) {
          if (assignedTrade === 'Plumbing') mgmtFee = report.plumbing_cost || 0;
          else if (assignedTrade === 'Electrical') mgmtFee = report.electrical_cost || 0;
          else if (assignedTrade === 'HVAC') mgmtFee = report.hvac_cost || 0;
          else mgmtFee = report.labour_cost || 0;
        }
        return {
          quoteId: q.id,
          quoteNumber: q.quote_number,
          customerName: q.customer_name,
          status: q.status,
          renovationType: q.renovation_type,
          total: q.total || 0,
          mgmtFee,
          assignedTrade,
          isDirectAssignment: assignedQuotes.length > 0,
        };
      });

      return {
        ...c,
        jobs,
        activeQuoteCount: jobs.length,
        totalMgmtFee: jobs.reduce((s, j) => s + j.mgmtFee, 0),
        totalNetProfit: jobs.reduce((s, j) => s + (j.total - j.mgmtFee), 0),
      };
    });
  }, [allContractors, activeQuotes, reportMap, contractorAssignmentMap]);

  const filtered = useMemo(() => {
    return contractorStats.filter(c => {
      const matchSearch = !search || c.name?.toLowerCase().includes(search.toLowerCase()) || c.email?.toLowerCase().includes(search.toLowerCase());
      const matchTrade = tradeFilter === 'all' || c.trade === tradeFilter;
      return matchSearch && matchTrade;
    });
  }, [contractorStats, search, tradeFilter]);

  const trades = useMemo(() => [...new Set(allContractors.map(c => c.trade).filter(Boolean))], [allContractors]);

  const isLoading = loadingContractors || loadingSP;

  const totalActive = filtered.reduce((sum, c) => sum + c.activeQuoteCount, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-secondary/10">
            <HardHat className="w-5 h-5 text-secondary" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Contractor Report</h1>
            <p className="text-sm text-muted-foreground">Project assignments by contractor</p>
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-2xl font-bold">{filtered.length}</div>
          <div className="text-xs text-muted-foreground mt-1 flex items-center gap-1"><Users className="w-3 h-3" /> Total Contractors</div>
        </Card>
        {['Plumbing', 'Electrical', 'HVAC', 'General'].map(trade => {
          const count = filtered.filter(c => c.trade === trade).length;
          const colors = TRADE_COLORS[trade] || TRADE_COLORS.General;
          return (
            <Card key={trade} className="p-4">
              <div className="text-2xl font-bold">{count}</div>
              <div className={`text-xs mt-1 flex items-center gap-1 ${colors.text}`}>
                <span className={`w-2 h-2 rounded-full ${colors.dot}`} />
                {trade}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search contractors..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={tradeFilter} onValueChange={setTradeFilter}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="All Trades" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Trades</SelectItem>
            {trades.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Contractor Grid */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center text-muted-foreground">
          <HardHat className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p>No contractors found</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((c, idx) => {
            const colors = TRADE_COLORS[c.trade] || TRADE_COLORS.General;
            const isExpanded = expandedContractor === (c.id || idx);
            return (
              <Card key={c.id || idx} className="overflow-hidden">
                {/* Header row */}
                <div
                  className="p-5 flex items-center justify-between cursor-pointer hover:bg-muted/30 transition-colors"
                  onClick={() => setExpandedContractor(isExpanded ? null : (c.id || idx))}
                >
                  <div className="flex items-center gap-4 flex-1 min-w-0">
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-sm">{c.name || '—'}</div>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <Badge className={`text-xs ${colors.bg} ${colors.text} border-0`}>{c.trade}</Badge>
                        {c.region && <span className="text-xs text-muted-foreground">📍 {c.region}</span>}
                        {c.email && <span className="flex items-center gap-1 text-xs text-muted-foreground"><Mail className="w-3 h-3" />{c.email}</span>}
                        {c.phone && <span className="flex items-center gap-1 text-xs text-muted-foreground"><Phone className="w-3 h-3" />{c.phone}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-6 shrink-0">
                      <div className="text-right">
                        <div className="text-xl font-bold">{c.activeQuoteCount}</div>
                        <div className="text-xs text-muted-foreground">jobs</div>
                      </div>
                      <div className="text-right">
                        <div className="text-xl font-bold text-primary">{formatCurrency(c.totalMgmtFee)}</div>
                        <div className="text-xs text-muted-foreground">trade cost</div>
                      </div>
                      <div className="text-right">
                        <div className="text-xl font-bold text-emerald-600">{formatCurrency(c.totalNetProfit)}</div>
                        <div className="text-xs text-muted-foreground">net profit</div>
                      </div>
                      {c.jobs.length > 0
                        ? (isExpanded ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />)
                        : <div className="w-4" />
                      }
                    </div>
                  </div>
                </div>

                {/* Expanded jobs table */}
                {isExpanded && c.jobs.length > 0 && (
                  <div className="border-t">
                    <table className="w-full">
                      <thead>
                        <tr className="bg-muted/50">
                          <th className="text-left text-xs font-semibold text-muted-foreground px-5 py-2">Quote #</th>
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-2">Customer</th>
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-2">Renovation</th>
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-2">Trade</th>
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-2">Status</th>
                          <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-2">Quote Total</th>
                          <th className="text-right text-xs font-semibold text-muted-foreground px-5 py-2">Mgmt Fee</th>
                          <th className="text-right text-xs font-semibold text-muted-foreground px-5 py-2">Net Profit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {c.jobs.map(job => (
                          <tr
                            key={job.quoteId}
                            className="border-t hover:bg-muted/20 cursor-pointer transition-colors"
                            onClick={(e) => { e.stopPropagation(); navigate(`/quote/${job.quoteId}`); }}
                          >
                            <td className="px-5 py-2.5 text-xs font-mono font-medium text-primary">{job.quoteNumber}</td>
                            <td className="px-4 py-2.5 text-xs font-medium">{job.customerName}</td>
                            <td className="px-4 py-2.5 text-xs text-muted-foreground">{job.renovationType || '—'}</td>
                            <td className="px-4 py-2.5 text-xs">
                              {job.assignedTrade && (
                                <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${TRADE_COLORS[job.assignedTrade]?.bg || 'bg-slate-100'} ${TRADE_COLORS[job.assignedTrade]?.text || 'text-slate-700'}`}>
                                  {job.assignedTrade}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-xs">{job.status}</td>
                            <td className="px-4 py-2.5 text-xs text-right">{formatCurrency(job.total)}</td>
                            <td className="px-5 py-2.5 text-xs text-right font-semibold text-primary">{job.mgmtFee > 0 ? formatCurrency(job.mgmtFee) : '—'}</td>
                          <td className="px-5 py-2.5 text-xs text-right font-semibold text-emerald-600">{formatCurrency(job.total - job.mgmtFee)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {isExpanded && c.jobs.length === 0 && (
                  <div className="border-t px-5 py-4 text-xs text-muted-foreground">No active jobs in this region.</div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}