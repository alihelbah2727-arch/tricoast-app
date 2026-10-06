import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  HardHat, Search, ExternalLink, Loader2, ChevronDown, ChevronRight,
  DollarSign, Clock, AlertCircle, CheckCircle2,
} from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';

const STATUS_COLORS = {
  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Overdue: 'bg-rose-50 text-rose-700 border-rose-200',
};

const TRADE_COLORS = {
  Carpentry: 'bg-amber-50 text-amber-700',
  Countertops: 'bg-stone-50 text-stone-700',
  Electrical: 'bg-yellow-50 text-yellow-700',
  Glass: 'bg-cyan-50 text-cyan-700',
  HVAC: 'bg-emerald-50 text-emerald-700',
  Labour: 'bg-slate-50 text-slate-700',
  Multiple: 'bg-purple-50 text-purple-700',
  Painting: 'bg-rose-50 text-rose-700',
  Plumbing: 'bg-blue-50 text-blue-700',
  Remediation: 'bg-orange-50 text-orange-700',
  Tile: 'bg-teal-50 text-teal-700',
};

function safeFormatDate(raw) {
  if (!raw) return '—';
  try {
    const d = new Date(typeof raw === 'string' && !raw.includes('T') ? raw + 'T12:00:00' : raw);
    if (isNaN(d.getTime())) return String(raw);
    return format(d, 'MMM d, yyyy');
  } catch {
    return String(raw);
  }
}

export default function SubcontractorPayablesPanel() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [tradeFilter, setTradeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expanded, setExpanded] = useState(null);

  const { data: subcontractors = [], isLoading: loadingSubs } = useQuery({
    queryKey: ['subcontractors-all'],
    queryFn: () => base44.entities.Subcontractor.filter({ is_active: true }, null, 500),
  });
  const { data: quotes = [] } = useQuery({
    queryKey: ['quotes-sold-paid'],
    queryFn: async () => {
      const [sold, soldPif] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 1000),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-created_date', 500),
      ]);
      return [...sold, ...soldPif].filter(q => q.is_active !== false);
    },
  });
  const { data: reports = [] } = useQuery({
    queryKey: ['reports-all'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 2000),
  });

  // Map a trade key from Quote.trade_contractors to its matching cost field on QuoteReport.
  // Only the four standard scheduling trades (Labour, Plumbing, Electrical, HVAC) have a
  // stored cost; any custom trade name (e.g. "Rebuild") has no matching field, so it carries 0
  // rather than falling back to labour_cost (which would double-count the Labour trade).
  const tradeCostField = (trade) => {
    const t = (trade || '').toLowerCase();
    if (t === 'labour') return 'labour_cost';
    if (t === 'plumbing') return 'plumbing_cost';
    if (t === 'electrical') return 'electrical_cost';
    if (t === 'hvac') return 'hvac_cost';
    return null;
  };

  const payables = useMemo(() => {
    const reportMap = new Map(reports.map(r => [r.quote_id, r]));
    const subNameMap = new Map(subcontractors.map(s => [s.name, s]));
    const grouped = new Map(); // subcontractor name → { sub, jobs: [] }

    quotes.forEach(quote => {
      const tc = quote.trade_contractors;
      if (!tc || typeof tc !== 'object') return;
      Object.entries(tc).forEach(([trade, contractorName]) => {
        const name = (contractorName || '').trim();
        if (!name) return;
        const sub = subNameMap.get(name);
        if (!sub) return; // only show known subcontractors
        if (!grouped.has(name)) grouped.set(name, { sub, jobs: [] });
        const report = reportMap.get(quote.id);
        const costField = tradeCostField(trade);
        const cost = report && costField ? (report[costField] || 0) : 0;
        const isPaid = quote.status === 'Sold Paid in Full';
        grouped.get(name).jobs.push({
          quoteId: quote.id,
          quoteNumber: quote.quote_number,
          customerName: quote.customer_name,
          trade,
          amount: cost,
          status: isPaid ? 'Paid' : 'Pending',
          quoteDate: quote.quote_date,
        });
      });
    });

    const out = [];
    grouped.forEach(({ sub, jobs }) => {
      let totalOwed = 0;
      let totalPaid = 0;
      jobs.forEach(j => { if (j.status === 'Paid') totalPaid += j.amount; else totalOwed += j.amount; });
      let status = 'Paid';
      if (totalOwed > 0 && totalPaid > 0) status = 'Pending';
      else if (totalOwed > 0 && totalPaid === 0) status = 'Overdue';
      out.push({
        subcontractorId: sub.id,
        name: sub.name,
        trade: sub.trade,
        email: sub.email,
        phone: sub.phone,
        totalOwed,
        totalPaid,
        status,
        jobCount: jobs.length,
        jobs,
      });
    });
    return out.sort((a, b) => b.totalOwed - a.totalOwed);
  }, [subcontractors, quotes, reports]);

  const filtered = useMemo(() => {
    return payables.filter(p => {
      const matchSearch = !search ||
        p.name?.toLowerCase().includes(search.toLowerCase()) ||
        p.email?.toLowerCase().includes(search.toLowerCase());
      const matchTrade = tradeFilter === 'all' || p.trade === tradeFilter;
      const matchStatus = statusFilter === 'all' || p.status === statusFilter;
      return matchSearch && matchTrade && matchStatus;
    });
  }, [payables, search, tradeFilter, statusFilter]);

  const summary = useMemo(() => ({
    totalOwed: filtered.reduce((s, p) => s + p.totalOwed, 0),
    totalPaid: filtered.reduce((s, p) => s + p.totalPaid, 0),
    pending: filtered.filter(p => p.status === 'Pending').length,
    overdue: filtered.filter(p => p.status === 'Overdue').length,
  }), [filtered]);

  const trades = useMemo(() => [...new Set(subcontractors.map(s => s.trade).filter(Boolean))], [subcontractors]);

  if (loadingSubs) {
    return (
      <Card className="p-5">
        <div className="flex items-center justify-center py-8">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center gap-2">
        <div className="p-2 rounded-lg bg-amber-100">
          <DollarSign className="w-4 h-4 text-amber-700" />
        </div>
        <div className="flex-1">
          <h2 className="font-semibold text-base">Assigned Jobs & Amounts Due</h2>
          <p className="text-xs text-muted-foreground">Jobs currently assigned to each subcontractor and what's owed</p>
        </div>
        <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5" onClick={() => navigate('/subcontractor-payments')}>
          Full Page <ExternalLink className="w-3.5 h-3.5" />
        </Button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border bg-amber-50/40 p-3">
          <div className="flex items-center gap-2 text-amber-700">
            <Clock className="w-3.5 h-3.5" />
            <span className="text-xs font-medium">Total Owed</span>
          </div>
          <p className="text-lg font-bold text-amber-600 mt-1">{formatCurrency(summary.totalOwed)}</p>
        </div>
        <div className="rounded-lg border bg-emerald-50/40 p-3">
          <div className="flex items-center gap-2 text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span className="text-xs font-medium">Total Paid</span>
          </div>
          <p className="text-lg font-bold text-emerald-600 mt-1">{formatCurrency(summary.totalPaid)}</p>
        </div>
        <div className="rounded-lg border bg-blue-50/40 p-3">
          <div className="flex items-center gap-2 text-blue-700">
            <HardHat className="w-3.5 h-3.5" />
            <span className="text-xs font-medium">Pending</span>
          </div>
          <p className="text-lg font-bold text-blue-600 mt-1">{summary.pending}</p>
        </div>
        <div className="rounded-lg border bg-rose-50/40 p-3">
          <div className="flex items-center gap-2 text-rose-700">
            <AlertCircle className="w-3.5 h-3.5" />
            <span className="text-xs font-medium">Overdue</span>
          </div>
          <p className="text-lg font-bold text-rose-600 mt-1">{summary.overdue}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search subcontractors..." value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-9 text-sm" />
        </div>
        <Select value={tradeFilter} onValueChange={setTradeFilter}>
          <SelectTrigger className="h-9 text-sm w-full sm:w-40"><SelectValue placeholder="All Trades" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Trades</SelectItem>
            {trades.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-9 text-sm w-full sm:w-40"><SelectValue placeholder="All Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="Paid">Paid</SelectItem>
            <SelectItem value="Pending">Pending</SelectItem>
            <SelectItem value="Overdue">Overdue</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="text-center py-8">
          <HardHat className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">
            {payables.length === 0 ? 'No subcontractors currently assigned to sold jobs.' : 'No subcontractors match the current filters.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(p => {
            const isOpen = expanded === p.subcontractorId;
            return (
              <div key={p.subcontractorId} className="rounded-lg border overflow-hidden">
                <button
                  onClick={() => setExpanded(isOpen ? null : p.subcontractorId)}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/30 transition-colors text-left"
                >
                  {isOpen ? <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" /> : <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium truncate">{p.name}</p>
                      <Badge className={`text-[10px] ${TRADE_COLORS[p.trade] || 'bg-slate-50 text-slate-700'}`}>{p.trade}</Badge>
                      <Badge variant="outline" className={`text-[10px] ${STATUS_COLORS[p.status]}`}>{p.status}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5 truncate">
                      {p.jobCount} job{p.jobCount !== 1 ? 's' : ''}
                      {p.email ? ` · ${p.email}` : ''}
                      {p.phone ? ` · ${p.phone}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs text-muted-foreground">Owed</p>
                    <p className="text-sm font-bold text-amber-600">{formatCurrency(p.totalOwed)}</p>
                  </div>
                </button>
                {isOpen && (
                  <div className="border-t bg-muted/20 px-4 py-3">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-muted-foreground border-b">
                            <th className="pb-2 font-medium">Quote #</th>
                            <th className="pb-2 font-medium">Customer</th>
                            <th className="pb-2 font-medium">Trade</th>
                            <th className="pb-2 font-medium">Date</th>
                            <th className="pb-2 font-medium text-right">Amount</th>
                            <th className="pb-2 font-medium">Status</th>
                            <th className="pb-2"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {p.jobs.map(job => (
                            <tr key={job.quoteId} className="border-b last:border-0">
                              <td className="py-2 font-mono text-primary">{job.quoteNumber || '—'}</td>
                              <td className="py-2">{job.customerName || '—'}</td>
                              <td className="py-2">
                                <Badge className={`text-[10px] ${TRADE_COLORS[job.trade] || 'bg-slate-50 text-slate-700'}`}>{job.trade}</Badge>
                              </td>
                              <td className="py-2 text-muted-foreground">{safeFormatDate(job.quoteDate)}</td>
                              <td className="py-2 text-right font-semibold">{formatCurrency(job.amount)}</td>
                              <td className="py-2">
                                <Badge variant="outline" className={`text-[10px] ${STATUS_COLORS[job.status]}`}>{job.status}</Badge>
                              </td>
                              <td className="py-2">
                                <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => navigate(`/quote/${job.quoteId}`)}>
                                  <ExternalLink className="w-3 h-3" />
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}