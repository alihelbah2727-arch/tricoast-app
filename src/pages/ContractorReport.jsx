import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { HardHat, Search, Users, Briefcase, Phone, Mail } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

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

  // Build assignment map: contractor name -> list of quotes
  // We match by sales_rep_name field used for contractor assignment context
  // Since scope assignments are local state, we show quote counts by region match
  const contractorStats = useMemo(() => {
    return allContractors.map(c => {
      // Match quotes by region (best available persistent link)
      const regionMatched = c.region
        ? activeQuotes.filter(q => q.region && q.region.toLowerCase().includes(c.region.toLowerCase()))
        : [];

      return {
        ...c,
        activeQuoteCount: regionMatched.length,
        quotesByStatus: {
          'In-progress': regionMatched.filter(q => q.status === 'In-progress').length,
          'Sent': regionMatched.filter(q => q.status === 'Sent').length,
          'Sold': regionMatched.filter(q => q.status === 'Sold').length,
          'Sold Paid in Full': regionMatched.filter(q => q.status === 'Sold Paid in Full').length,
        },
      };
    });
  }, [allContractors, activeQuotes]);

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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((c, idx) => {
            const colors = TRADE_COLORS[c.trade] || TRADE_COLORS.General;
            return (
              <Card key={c.id || idx} className="p-5 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <div className="font-semibold text-sm">{c.name || '—'}</div>
                    <Badge className={`mt-1 text-xs ${colors.bg} ${colors.text} border-0`}>{c.trade}</Badge>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-bold text-foreground">{c.activeQuoteCount}</div>
                    <div className="text-xs text-muted-foreground">active projects</div>
                  </div>
                </div>

                {c.region && (
                  <div className="text-xs text-muted-foreground mb-2">📍 {c.region}</div>
                )}

                {c.email && (
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
                    <Mail className="w-3 h-3" /> {c.email}
                  </div>
                )}
                {c.phone && (
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-3">
                    <Phone className="w-3 h-3" /> {c.phone}
                  </div>
                )}

                {c.activeQuoteCount > 0 && (
                  <div className="border-t pt-3 mt-2 grid grid-cols-2 gap-1.5">
                    {Object.entries(c.quotesByStatus).filter(([, v]) => v > 0).map(([status, count]) => (
                      <div key={status} className="flex justify-between text-xs bg-muted/50 rounded px-2 py-1">
                        <span className="text-muted-foreground truncate">{status}</span>
                        <span className="font-semibold ml-1">{count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}