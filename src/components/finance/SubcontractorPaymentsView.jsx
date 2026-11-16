import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  HardHat, Search, Loader2, DollarSign, Clock, CheckCircle2,
} from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import SubcontractorPayablesRow from '@/components/finance/SubcontractorPayablesRow';

// Single subcontractor payments view: used by the Finance Hub Subcontractors tab
// and by the full Subcontractor Payments page, so the summary and the job
// breakdown are never presented twice. Amounts come from the per-trade scope
// pricing saved in Scheduling (the same numbers the scope document shows).
export default function SubcontractorPaymentsView() {
  const [search, setSearch] = useState('');
  const [tradeFilter, setTradeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  // Deactivated subcontractors keep their ledger (money still owed or already paid)
  // and are filtered here instead, so "Active only" gives active-only totals.
  const [scopeFilter, setScopeFilter] = useState('all');
  const [expanded, setExpanded] = useState(null);

  const { data: payablesResponse, isLoading } = useQuery({
    queryKey: ['subcontractor-payables'],
    queryFn: async () => (await base44.functions.invoke('getSubcontractorPayables', {})).data,
    staleTime: 60000,
  });

  const payables = useMemo(() => payablesResponse?.rows || [], [payablesResponse]);

  const filtered = useMemo(() => payables.filter((p) => {
    const term = search.trim().toLowerCase();
    const matchSearch = !term ||
      p.name?.toLowerCase().includes(term) ||
      p.email?.toLowerCase().includes(term) ||
      p.jobs?.some((job) => job.customerName?.toLowerCase().includes(term));
    const matchTrade = tradeFilter === 'all' || p.trade === tradeFilter;
    const matchStatus = statusFilter === 'all' || p.status === statusFilter;
    const matchScope = scopeFilter === 'all'
      || (scopeFilter === 'active' ? p.isActive !== false : p.isActive === false);
    return matchSearch && matchTrade && matchStatus && matchScope;
  }), [payables, search, tradeFilter, statusFilter, scopeFilter]);

  const summary = useMemo(() => ({
    totalOwed: filtered.reduce((s, p) => s + p.totalOwed, 0),
    totalPaid: filtered.reduce((s, p) => s + p.totalPaid, 0),
    pending: filtered.filter(p => p.status === 'Pending').length,
  }), [filtered]);

  const trades = useMemo(() => [...new Set(payables.map(p => p.trade).filter(Boolean))], [payables]);

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center gap-2">
        <div className="p-2 rounded-lg bg-amber-100">
          <DollarSign className="w-4 h-4 text-amber-700" />
        </div>
        <div>
          <h2 className="font-semibold text-base">Assigned Jobs & Amounts Due</h2>
          <p className="text-xs text-muted-foreground">Jobs currently assigned to each subcontractor, what's owed and what's been paid</p>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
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
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search subcontractor or customer..." value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-9 text-sm" />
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
          </SelectContent>
        </Select>
        <Select value={scopeFilter} onValueChange={setScopeFilter}>
          <SelectTrigger className="h-9 text-sm w-full sm:w-44"><SelectValue placeholder="All Subcontractors" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Subcontractors</SelectItem>
            <SelectItem value="active">Active only</SelectItem>
            <SelectItem value="inactive">Inactive only</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-8">
          <HardHat className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">
            {payables.length === 0 ? 'No subcontractors currently assigned to sold jobs.' : 'No subcontractors match the current filters.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(p => (
            <SubcontractorPayablesRow
              key={p.subcontractorId}
              payable={p}
              isOpen={expanded === p.subcontractorId}
              onToggle={() => setExpanded(expanded === p.subcontractorId ? null : p.subcontractorId)}
            />
          ))}
        </div>
      )}
    </Card>
  );
}