import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { fetchAllRecords } from '@/lib/kpiFetch';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertTriangle, Clock, Search, Download, Printer, Filter, X } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { useNavigate } from 'react-router-dom';
import { exportToExcel } from '@/lib/exportExcel';
import { Button } from '@/components/ui/button';

function OverdueBadge({ days }) {
  if (days === 0) return (
    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
      Due Today
    </span>
  );
  return (
    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
      {days}d overdue
    </span>
  );
}

export default function OverduePayments() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [repFilter, setRepFilter] = useState('all');
  const [renoFilter, setRenoFilter] = useState('all');
  const [milestoneFilter, setMilestoneFilter] = useState('all');
  const [overdueRange, setOverdueRange] = useState('all');

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['overdue-quotes'],
    // L27: every quote, not the newest 1,000 (older overdue jobs were missing)
    queryFn: async () => (await fetchAllRecords('Quote')).items,
  });

  const { data: reports = [], isLoading: loadingReports } = useQuery({
    queryKey: ['overdue-reports'],
    queryFn: async () => (await fetchAllRecords('QuoteReport')).items, // L27: every schedule, not the 2,000 most recently changed
  });

  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const overdueRows = useMemo(() => {
    // Dedupe by latest updated_date — mirrors Payment Summary so the same
    // verified/dated payments win over stale duplicate QuoteReport records.
    const reportMap = {};
    reports.forEach(r => {
      const existing = reportMap[r.quote_id];
      if (!existing || new Date(r.updated_date || 0) > new Date(existing.updated_date || 0)) {
        reportMap[r.quote_id] = r;
      }
    });

    const soldQuotes = quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
    const rows = [];

    for (const q of soldQuotes) {
      const r = reportMap[q.id];
      if (!r || !r.site_visit_date) continue;

      const siteVisit = new Date(r.site_visit_date);
      siteVisit.setHours(0, 0, 0, 0);
      const daysSinceSiteVisit = Math.floor((today - siteVisit) / (1000 * 60 * 60 * 24));

      if (daysSinceSiteVisit < 0) continue; // project hasn't started yet

      const milestones = [
        { label: '1st Payment (40%)', amount: r.payment_1_amount, received: !!r.payment_1_date },
        { label: '2nd Payment (40%)', amount: r.payment_2_amount, received: !!r.payment_2_date },
        { label: '3rd Payment (20%)', amount: r.payment_3_amount, received: !!r.payment_3_date },
      ];

      for (const m of milestones) {
        if (m.amount > 0 && !m.received && daysSinceSiteVisit >= 0) {
          rows.push({
            quoteId: q.id,
            quoteNumber: q.quote_number,
            customerName: q.customer_name,
            salesRepName: q.sales_rep_name || '—',
            salesRepEmail: q.sales_rep_email || '—',
            status: q.status,
            renovationType: q.renovation_type || '—',
            milestone: m.label,
            amount: m.amount,
            siteVisitDate: r.site_visit_date,
            daysSinceSiteVisit,
          });
        }
      }
    }

    return rows.sort((a, b) => b.daysSinceSiteVisit - a.daysSinceSiteVisit);
  }, [quotes, reports, today]);

  const repOptions = useMemo(() => {
    const set = new Set(overdueRows.map(r => r.salesRepName).filter(n => n && n !== '—'));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [overdueRows]);

  const renoOptions = useMemo(() => {
    const set = new Set(overdueRows.map(r => r.renovationType).filter(t => t && t !== '—'));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [overdueRows]);

  const milestoneOptions = ['1st Payment (40%)', '2nd Payment (40%)', '3rd Payment (20%)'];

  const filtered = useMemo(() => {
    let result = overdueRows;
    if (search) {
      const s = search.toLowerCase();
      result = result.filter(r =>
        r.customerName?.toLowerCase().includes(s) ||
        r.salesRepName?.toLowerCase().includes(s) ||
        r.quoteNumber?.toLowerCase().includes(s)
      );
    }
    if (repFilter !== 'all') result = result.filter(r => r.salesRepName === repFilter);
    if (renoFilter !== 'all') result = result.filter(r => r.renovationType === renoFilter);
    if (milestoneFilter !== 'all') result = result.filter(r => r.milestone === milestoneFilter);
    if (overdueRange !== 'all') {
      result = result.filter(r => {
        const d = r.daysSinceSiteVisit;
        if (overdueRange === '0-30') return d >= 0 && d <= 30;
        if (overdueRange === '31-60') return d >= 31 && d <= 60;
        if (overdueRange === '61-90') return d >= 61 && d <= 90;
        if (overdueRange === '90+') return d > 90;
        return true;
      });
    }
    return result;
  }, [overdueRows, search, repFilter, renoFilter, milestoneFilter, overdueRange]);

  const activeFilterCount = [repFilter, renoFilter, milestoneFilter, overdueRange].filter(v => v !== 'all').length;

  const clearFilters = () => {
    setRepFilter('all'); setRenoFilter('all'); setMilestoneFilter('all'); setOverdueRange('all'); setSearch('');
  };

  const totalOutstanding = useMemo(() => filtered.reduce((s, r) => s + (r.amount || 0), 0), [filtered]);

  if (user?.role !== 'admin' && user?.role !== 'finance' && user?.role !== 'contract_admin') {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-4">
        <AlertTriangle className="w-12 h-12 text-muted-foreground" />
        <h2 className="text-lg font-semibold">Admin Access Required</h2>
      </div>
    );
  }

  const isLoading = loadingQuotes || loadingReports;

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-red-100">
            <AlertTriangle className="w-5 h-5 text-red-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Overdue Payments</h1>
            <p className="text-sm text-muted-foreground">Payment milestones past their expected collection date</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={filtered.length === 0}
            onClick={() => exportToExcel('overdue-payments', [{
              name: 'Overdue Payments',
              headers: ['Quote #', 'Customer', 'Sales Rep', 'Renovation', 'Milestone', 'Amount', 'Site Visit', 'Days Overdue'],
              rows: filtered.map(r => [
                r.quoteNumber, r.customerName, r.salesRepName, r.renovationType,
                r.milestone, r.amount, r.siteVisitDate,
                r.daysSinceSiteVisit === 0 ? 'Due today' : `${r.daysSinceSiteVisit}d overdue`,
              ]),
            }])}
          >
            <Download className="w-4 h-4" /> Download
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={filtered.length === 0}
            onClick={() => window.print()}
          >
            <Printer className="w-4 h-4" /> Print
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-6">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Overdue Milestones</p>
          <p className="text-2xl font-bold text-red-600">{filtered.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Outstanding Amount</p>
          <p className="text-2xl font-bold text-amber-600">{formatCurrency(totalOutstanding)}</p>
        </Card>
        <Card className="p-4 col-span-2 sm:col-span-1">
          <p className="text-xs text-muted-foreground mb-1">Affected Projects</p>
          <p className="text-2xl font-bold">{new Set(filtered.map(r => r.quoteId)).size}</p>
        </Card>
      </div>

      {/* Filter Bar */}
      <Card className="p-4 mb-4">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search by customer, sales rep, or quote number..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={repFilter} onValueChange={setRepFilter}>
              <SelectTrigger className="w-[170px]"><SelectValue placeholder="Sales Rep" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sales Reps</SelectItem>
                {repOptions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={renoFilter} onValueChange={setRenoFilter}>
              <SelectTrigger className="w-[180px]"><SelectValue placeholder="Renovation Type" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Renovation Types</SelectItem>
                {renoOptions.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={milestoneFilter} onValueChange={setMilestoneFilter}>
              <SelectTrigger className="w-[170px]"><SelectValue placeholder="Milestone" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Milestones</SelectItem>
                {milestoneOptions.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={overdueRange} onValueChange={setOverdueRange}>
              <SelectTrigger className="w-[150px]"><SelectValue placeholder="Overdue Range" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Ages</SelectItem>
                <SelectItem value="0-30">0–30 days</SelectItem>
                <SelectItem value="31-60">31–60 days</SelectItem>
                <SelectItem value="61-90">61–90 days</SelectItem>
                <SelectItem value="90+">90+ days</SelectItem>
              </SelectContent>
            </Select>
            {activeFilterCount > 0 && (
              <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={clearFilters}>
                <X className="w-4 h-4" /> Clear ({activeFilterCount})
              </Button>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Filter className="w-3.5 h-3.5" />
            Showing {filtered.length} of {overdueRows.length} overdue milestones
          </div>
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-16 text-center">
          <Clock className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-lg font-semibold mb-1">No overdue payments</p>
          <p className="text-sm text-muted-foreground">All payment milestones are on track.</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Sales Rep</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Renovation</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Milestone</th>
                  <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Amount</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Site Visit</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row, i) => (
                  <tr
                    key={`${row.quoteId}-${row.milestone}`}
                    className="border-b last:border-0 hover:bg-muted/30 transition-colors cursor-pointer"
                    onClick={() => navigate(`/quote/${row.quoteId}`)}
                  >
                    <td className="px-4 py-3 text-sm font-mono font-medium text-primary">{row.quoteNumber}</td>
                    <td className="px-4 py-3 text-sm font-medium">{row.customerName}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{row.salesRepName}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{row.renovationType}</td>
                    <td className="px-4 py-3 text-sm">{row.milestone}</td>
                    <td className="px-4 py-3 text-sm font-semibold text-right">{formatCurrency(row.amount)}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{row.siteVisitDate}</td>
                    <td className="px-4 py-3">
                      <OverdueBadge days={row.daysSinceSiteVisit} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}