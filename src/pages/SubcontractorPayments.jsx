import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { HardHat, DollarSign, Search, CheckCircle, Clock, AlertCircle, ExternalLink, Filter } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';

const STATUS_COLORS = {
  'Paid': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Pending': 'bg-amber-50 text-amber-700 border-amber-200',
  'Overdue': 'bg-rose-50 text-rose-700 border-rose-200',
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

export default function SubcontractorPayments() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [tradeFilter, setTradeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Same source as the Finance Hub subcontractors panel: amounts come from the
  // per-trade scope pricing saved in Scheduling.
  const { data: payablesResponse, isLoading: loadingPayables } = useQuery({
    queryKey: ['subcontractor-payables'],
    queryFn: async () => (await base44.functions.invoke('getSubcontractorPayables', {})).data,
    staleTime: 60000,
  });

  const subcontractorPayments = useMemo(
    () => (payablesResponse?.rows || []).map((row) => ({ ...row, totalAmount: row.totalOwed + row.totalPaid })),
    [payablesResponse],
  );

  const filtered = useMemo(() => {
    return subcontractorPayments.filter(p => {
      const matchSearch = !search || 
        p.name?.toLowerCase().includes(search.toLowerCase()) ||
        p.email?.toLowerCase().includes(search.toLowerCase());
      const matchTrade = tradeFilter === 'all' || p.trade === tradeFilter;
      const matchStatus = statusFilter === 'all' || p.status === statusFilter;
      return matchSearch && matchTrade && matchStatus;
    });
  }, [subcontractorPayments, search, tradeFilter, statusFilter]);

  const summary = useMemo(() => {
    const totalOwed = filtered.reduce((sum, p) => sum + p.totalOwed, 0);
    const totalPaid = filtered.reduce((sum, p) => sum + p.totalPaid, 0);
    const pendingCount = filtered.filter(p => p.status === 'Pending').length;
    const overdueCount = filtered.filter(p => p.status === 'Overdue').length;
    return { totalOwed, totalPaid, pendingCount, overdueCount };
  }, [filtered]);

  const trades = useMemo(() => [...new Set(subcontractorPayments.map(p => p.trade).filter(Boolean))], [subcontractorPayments]);

  if (loadingPayables) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/finance')}>
            <ExternalLink className="w-5 h-5 rotate-180" />
          </Button>
          <div className="p-2 rounded-lg bg-secondary/10">
            <HardHat className="w-5 h-5 text-secondary" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Subcontractor Payments</h1>
            <p className="text-sm text-muted-foreground">Manage and track payments to subcontractors</p>
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center">
              <Clock className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Total Owed</div>
              <div className="text-lg font-bold text-amber-600">{formatCurrency(summary.totalOwed)}</div>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 flex items-center justify-center">
              <CheckCircle className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Total Paid</div>
              <div className="text-lg font-bold text-emerald-600">{formatCurrency(summary.totalPaid)}</div>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center">
              <Filter className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Pending</div>
              <div className="text-lg font-bold text-blue-600">{summary.pendingCount}</div>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-rose-50 flex items-center justify-center">
              <AlertCircle className="w-5 h-5 text-rose-600" />
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Overdue</div>
              <div className="text-lg font-bold text-rose-600">{summary.overdueCount}</div>
            </div>
          </div>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input 
            placeholder="Search subcontractors..." 
            value={search} 
            onChange={e => setSearch(e.target.value)} 
            className="pl-9" 
          />
        </div>
        <Select value={tradeFilter} onValueChange={setTradeFilter}>
          <SelectTrigger className="w-40"><SelectValue placeholder="All Trades" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Trades</SelectItem>
            {trades.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-40"><SelectValue placeholder="All Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="Paid">Paid</SelectItem>
            <SelectItem value="Pending">Pending</SelectItem>
            <SelectItem value="Overdue">Overdue</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Payments Table */}
      {filtered.length === 0 ? (
        <Card className="p-12 text-center text-muted-foreground">
          <HardHat className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p>No subcontractor payments found</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map(p => (
            <Card key={p.subcontractorId} className="overflow-hidden">
              <div className="p-5">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-semibold text-base">{p.name}</h3>
                      <Badge className={`text-xs ${TRADE_COLORS[p.trade] || 'bg-slate-50 text-slate-700'}`}>
                        {p.trade}
                      </Badge>
                      <Badge className={`text-xs border ${STATUS_COLORS[p.status]}`}>
                        {p.status}
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground flex items-center gap-3">
                      {p.email && <span>{p.email}</span>}
                      {p.phone && <span>{p.phone}</span>}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-muted-foreground mb-1">{p.jobCount} job{p.jobCount !== 1 ? 's' : ''}</div>
                    <div className="text-sm font-semibold text-amber-600">Owed: {formatCurrency(p.totalOwed)}</div>
                    <div className="text-sm font-semibold text-emerald-600">Paid: {formatCurrency(p.totalPaid)}</div>
                  </div>
                </div>

                {/* Job Details */}
                <div className="border-t pt-3 mt-3">
                  <div className="text-xs font-semibold text-muted-foreground mb-2">Job Breakdown</div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-muted-foreground border-b">
                          <th className="pb-2 font-medium">Quote #</th>
                          <th className="pb-2 font-medium">Customer</th>
                          <th className="pb-2 font-medium">Trade</th>
                          <th className="pb-2 font-medium">Date</th>
                          <th className="pb-2 font-medium text-right" title="Overall job value: main contract plus any AFS / add-on contracts, net of credit-backs">Job Total</th>
                          <th className="pb-2 font-medium text-right">Trade Due</th>
                          <th className="pb-2 font-medium">Status</th>
                          <th className="pb-2"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {p.jobs.map(job => (
                          <tr key={job.quoteId} className="border-b last:border-0">
                            <td className="py-2 font-mono text-primary">{job.quoteNumber}</td>
                            <td className="py-2">{job.customerName}</td>
                            <td className="py-2">
                              <Badge className={`text-[10px] ${TRADE_COLORS[job.trade] || 'bg-slate-50 text-slate-700'}`}>
                                {job.trade}
                              </Badge>
                            </td>
                            <td className="py-2 text-muted-foreground">
                              {job.quoteDate ? format(new Date(job.quoteDate), 'MMM d, yyyy') : '—'}
                            </td>
                            <td className="py-2 text-right text-muted-foreground">
                              {formatCurrency(job.jobTotal)}
                              {job.addOnCount > 0 && (
                                <span className="block text-[10px] text-purple-600">
                                  incl. {job.addOnLabels?.join(' + ')}
                                </span>
                              )}
                            </td>
                            <td className="py-2 text-right font-semibold">
                              {formatCurrency(job.amount)}
                            </td>
                            <td className="py-2">
                              <Badge className={`text-[10px] border ${STATUS_COLORS[job.status]}`}>
                                {job.status}
                              </Badge>
                            </td>
                            <td className="py-2">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-6 w-6 p-0"
                                onClick={() => navigate(`/quote/${job.quoteId}`)}
                              >
                                <ExternalLink className="w-3 h-3" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}