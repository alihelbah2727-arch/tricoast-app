import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { formatCurrency } from '@/lib/quoteUtils';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import CommissionPaidChip from '@/components/finance/CommissionPaidChip';
import { ChevronDown, ChevronRight, Search, CheckCircle2, Clock, AlertCircle, Wallet, XCircle } from 'lucide-react';

const MILESTONE_CONFIG = [
  { key: 1, label: '1st Payment', amountKey: 'payment_1_amount', dateKey: 'payment_1_date', verifiedKey: 'payment_1_verified', commissionPaidKey: 'commission_paid_1' },
  { key: 2, label: '2nd Payment', amountKey: 'payment_2_amount', dateKey: 'payment_2_date', verifiedKey: 'payment_2_verified', commissionPaidKey: 'commission_paid_2' },
  { key: 3, label: '3rd Payment', amountKey: 'payment_3_amount', dateKey: 'payment_3_date', verifiedKey: 'payment_3_verified', commissionPaidKey: 'commission_paid_3' },
];

function MilestoneStatus({ verified, date, amount }) {
  if (!amount) return <span className="text-muted-foreground text-xs">—</span>;
  if (verified) return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
      <CheckCircle2 className="w-3 h-3" /> Verified
    </span>
  );
  if (date) return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold">
      <Clock className="w-3 h-3" /> Received
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold">
      <AlertCircle className="w-3 h-3" /> Pending
    </span>
  );
}

export default function CommissionDetailPanel({ soldQuotes, reportMap = {}, deductions = [] }) {
  const [search, setSearch] = useState('');
  const [filterRep, setFilterRep] = useState('all');
  const [filterReno, setFilterReno] = useState('all');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [expandedRep, setExpandedRep] = useState(null);

  const qc = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();
  const [savingPayoutKey, setSavingPayoutKey] = useState(null);
  const [savingPercentId, setSavingPercentId] = useState(null);
  const [markingConsultantPaidId, setMarkingConsultantPaidId] = useState(null);
  const [payoutPercent, setPayoutPercent] = useState({});

  const invalidateReporting = () => {
    qc.invalidateQueries({ queryKey: ['allReports'] });
    qc.invalidateQueries({ queryKey: ['allQuotes'] });
    qc.invalidateQueries({ queryKey: ['allSoldQuotesUnfiltered'] });
  };

  const handleUpdateCommissionPaid = async (quote, field, value) => {
    const key = `${quote.id}|${field}`;
    setSavingPayoutKey(key);
    try {
      const cleaned = Math.round((value || 0) * 100) / 100;
      if (!quote.reportId) {
        await base44.entities.QuoteReport.create({ quote_id: quote.id, [field]: cleaned });
      } else {
        await base44.entities.QuoteReport.update(quote.reportId, { [field]: cleaned });
      }
      invalidateReporting();
      toast({ title: 'Consultant payout saved' });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Failed to save payout', description: e?.message || 'Unknown error' });
    } finally {
      setSavingPayoutKey(null);
    }
  };

  const handleUpdateCommissionPercent = async (quote, percent) => {
    setSavingPercentId(quote.id);
    try {
      const newAmount = Math.round((quote.subtotal || quote.total || 0) * percent) / 100;
      await base44.entities.Quote.update(quote.id, {
        commission_percent: percent,
        commission_amount: newAmount,
        commission_override_by_finance: true,
      });
      invalidateReporting();
      toast({ title: 'Commission updated' });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Failed to update commission', description: e?.message || 'Unknown error' });
    } finally {
      setSavingPercentId(null);
    }
  };

  const commitPercent = (quote) => {
    if (payoutPercent[quote.id] === undefined) return;
    const raw = payoutPercent[quote.id];
    const n = parseFloat(raw);
    const cleaned = isNaN(n) ? 0 : Math.max(0, Math.round(n * 100) / 100);
    if (cleaned !== (quote.commissionPercent || 0)) handleUpdateCommissionPercent(quote, cleaned);
  };

  const handleToggleConsultantPaid = async (quote) => {
    setMarkingConsultantPaidId(quote.id);
    try {
      const newVal = !quote.consultantPaid;
      await base44.entities.Quote.update(quote.id, {
        consultant_paid: newVal,
        consultant_paid_date: newVal ? new Date().toISOString().split('T')[0] : null,
        consultant_paid_by: newVal ? user?.email : null,
      });
      invalidateReporting();
      toast({ title: newVal ? 'Consultant marked as paid' : 'Consultant payout removed' });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Failed to update', description: e?.message || 'Unknown error' });
    } finally {
      setMarkingConsultantPaidId(null);
    }
  };

  const deductionByQuote = useMemo(() => {
    const m = {};
    deductions.forEach(d => { if (d.quote_id) m[d.quote_id] = (m[d.quote_id] || 0) + (d.amount || 0); });
    return m;
  }, [deductions]);

  // Build rep list keyed by email (display the name) so deals with a blank
  // sales_rep_name but a set sales_rep_email aren't hidden in an "Unknown" bucket.
  const nameByEmail = useMemo(() => {
    const m = {};
    soldQuotes.forEach(q => {
      const email = q.sales_rep_email;
      if (!email) return;
      if (!m[email] && q.sales_rep_name) m[email] = q.sales_rep_name;
    });
    return m;
  }, [soldQuotes]);

  const repDisplayName = (q) => {
    const email = q.sales_rep_email;
    if (email) return nameByEmail[email] || email;
    return q.sales_rep_name || 'Unknown';
  };

  const allReps = useMemo(() =>
    [...new Set(soldQuotes.map(repDisplayName))].filter(n => n && n !== 'Unknown').sort(),
    [soldQuotes, nameByEmail]
  );

  const allRenoTypes = useMemo(() =>
    [...new Set(soldQuotes.map(q => q.renovation_type).filter(Boolean))].sort(),
    [soldQuotes]
  );

  // Pre-filter quotes by date range and reno type before grouping
  const preFiltered = useMemo(() => soldQuotes.filter(q => {
    if (filterReno !== 'all' && q.renovation_type !== filterReno) return false;
    if (filterDateFrom && q.quote_date && q.quote_date < filterDateFrom) return false;
    if (filterDateTo && q.quote_date && q.quote_date > filterDateTo) return false;
    return true;
  }), [soldQuotes, filterReno, filterDateFrom, filterDateTo]);

  // Group quotes by rep, with per-milestone commission breakdown
  const repData = useMemo(() => {
    const map = {};
    preFiltered.forEach(q => {
      const key = q.sales_rep_email || q.sales_rep_name || 'Unknown';
      const rep = repDisplayName(q);
      if (!map[key]) map[key] = { rep, quotes: [], totalCommission: 0, verifiedCommission: 0, pendingCommission: 0, deductions: 0, netCommission: 0 };

      const report = reportMap[q.id] || {};
      const commissionTotal = q.commission_amount || 0;
      const ded = deductionByQuote[q.id] || 0;

      // Split commission across milestones proportionally based on payment amounts
      const payments = [
        report.payment_1_amount || 0,
        report.payment_2_amount || 0,
        report.payment_3_amount || 0,
      ];
      const paymentTotal = payments.reduce((s, p) => s + p, 0);

      const milestones = MILESTONE_CONFIG.map((m, i) => {
        const amount = report[m.amountKey] || 0;
        const commissionShare = paymentTotal > 0 && amount > 0
          ? (amount / paymentTotal) * commissionTotal
          : i === 0 && paymentTotal === 0 ? commissionTotal : 0;
        return {
          ...m,
          paymentAmount: amount,
          date: report[m.dateKey] || null,
          verified: report[m.verifiedKey] || false,
          commissionShare: Math.round(commissionShare * 100) / 100,
          commissionPaid: report[m.commissionPaidKey] || 0,
        };
      });

      const verifiedCommission = milestones
        .filter(m => m.verified)
        .reduce((s, m) => s + m.commissionShare, 0);

      const totalCommissionPaid = milestones.reduce((s, m) => s + m.commissionPaid, 0);

      map[key].quotes.push({
        id: q.id,
        reportId: report.id || null,
        commissionPercent: q.commission_percent || 0,
        subtotal: q.subtotal || q.total || 0,
        consultantPaid: q.consultant_paid || false,
        quoteNumber: q.quote_number,
        customerName: q.customer_name,
        renovationType: q.renovation_type,
        quoteDate: q.quote_date,
        total: q.total || 0,
        commissionTotal,
        milestones,
        verifiedCommission,
        totalCommissionPaid,
        deductions: ded,
        netCommission: commissionTotal - ded,
      });

      map[key].totalCommission += commissionTotal;
      map[key].verifiedCommission += verifiedCommission;
      map[key].pendingCommission += (commissionTotal - verifiedCommission);
      map[key].totalCommissionPaid = (map[key].totalCommissionPaid || 0) + totalCommissionPaid;
      map[key].deductions += ded;
      map[key].netCommission += (commissionTotal - ded);
    });

    return Object.values(map).sort((a, b) => b.totalCommission - a.totalCommission);
  }, [preFiltered, reportMap]);

  const filtered = useMemo(() => {
    return repData
      .filter(r => filterRep === 'all' || r.rep === filterRep)
      .map(r => ({
        ...r,
        quotes: r.quotes.filter(q =>
          !search ||
          q.quoteNumber?.toLowerCase().includes(search.toLowerCase()) ||
          q.customerName?.toLowerCase().includes(search.toLowerCase())
        ),
      }))
      .filter(r => r.quotes.length > 0);
  }, [repData, filterRep, search]);

  const grandTotals = useMemo(() => {
    const allQuotes = filtered.flatMap(r => r.quotes);
    return {
      total: allQuotes.reduce((s, q) => s + q.commissionTotal, 0),
      verified: allQuotes.reduce((s, q) => s + q.verifiedCommission, 0),
      pending: allQuotes.reduce((s, q) => s + (q.commissionTotal - q.verifiedCommission), 0),
      paid: allQuotes.reduce((s, q) => s + q.totalCommissionPaid, 0),
      deductions: allQuotes.reduce((s, q) => s + q.deductions, 0),
      net: allQuotes.reduce((s, q) => s + q.netCommission, 0),
    };
  }, [filtered]);

  return (
    <div className="space-y-5">
      {/* Summary KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <Card className="p-4 text-center">
          <div className="text-xs text-muted-foreground mb-1">Total Commission Earned</div>
          <div className="text-xl font-bold text-primary">{formatCurrency(grandTotals.total)}</div>
        </Card>
        <Card className="p-4 text-center">
          <div className="text-xs text-muted-foreground mb-1">Verified Commission</div>
          <div className="text-xl font-bold text-emerald-600">{formatCurrency(grandTotals.verified)}</div>
        </Card>
        <Card className="p-4 text-center">
          <div className="text-xs text-muted-foreground mb-1">Commission Paid Out</div>
          <div className="text-xl font-bold text-blue-600">{formatCurrency(grandTotals.paid)}</div>
        </Card>
        <Card className="p-4 text-center">
          <div className="text-xs text-muted-foreground mb-1">Balance Owing</div>
          <div className="text-xl font-bold text-amber-600">{formatCurrency(grandTotals.verified - grandTotals.paid)}</div>
        </Card>
        <Card className="p-4 text-center">
          <div className="text-xs text-muted-foreground mb-1">Deductions / Chargebacks</div>
          <div className="text-xl font-bold text-red-600">{formatCurrency(grandTotals.deductions)}</div>
        </Card>
        <Card className="p-4 text-center">
          <div className="text-xs text-muted-foreground mb-1">Net Commission</div>
          <div className="text-xl font-bold text-primary">{formatCurrency(grandTotals.net)}</div>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap items-end">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search quote or customer..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9 h-9 text-sm" />
        </div>
        <Select value={filterRep} onValueChange={setFilterRep}>
          <SelectTrigger className="w-44 h-9 text-sm"><SelectValue placeholder="All Reps" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Sales Reps</SelectItem>
            {allReps.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterReno} onValueChange={setFilterReno}>
          <SelectTrigger className="w-48 h-9 text-sm"><SelectValue placeholder="All Renovation Types" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Renovation Types</SelectItem>
            {allRenoTypes.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2">
          <label className="text-xs text-muted-foreground whitespace-nowrap">From</label>
          <Input type="date" className="h-9 text-sm w-36" value={filterDateFrom} onChange={e => setFilterDateFrom(e.target.value)} />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-muted-foreground whitespace-nowrap">To</label>
          <Input type="date" className="h-9 text-sm w-36" value={filterDateTo} onChange={e => setFilterDateTo(e.target.value)} />
        </div>
        {(filterReno !== 'all' || filterDateFrom || filterDateTo || filterRep !== 'all' || search) && (
          <button
            onClick={() => { setFilterRep('all'); setFilterReno('all'); setFilterDateFrom(''); setFilterDateTo(''); setSearch(''); }}
            className="text-xs text-muted-foreground hover:text-foreground underline whitespace-nowrap h-9 flex items-center"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Rep accordion */}
      {filtered.length === 0 ? (
        <Card className="p-10 text-center text-muted-foreground text-sm">No data found.</Card>
      ) : (
        <div className="space-y-3">
          {filtered.map(r => {
            const isExpanded = expandedRep === r.rep;
            const verifiedPct = r.totalCommission > 0 ? Math.round((r.verifiedCommission / r.totalCommission) * 100) : 0;

            return (
              <Card key={r.rep} className="overflow-hidden">
                {/* Rep header */}
                <div
                  className="flex items-center justify-between p-4 cursor-pointer hover:bg-muted/20 transition-colors"
                  onClick={() => setExpandedRep(isExpanded ? null : r.rep)}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm shrink-0">
                      {r.rep.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="font-semibold text-sm">{r.rep}</div>
                      <div className="text-xs text-muted-foreground">{r.quotes.length} project{r.quotes.length !== 1 ? 's' : ''}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-6">
                    <div className="text-right hidden sm:block">
                      <div className="text-xs text-muted-foreground mb-0.5">Total Commission</div>
                      <div className="font-bold text-sm text-primary">{formatCurrency(r.totalCommission)}</div>
                    </div>
                    <div className="text-right hidden sm:block">
                      <div className="text-xs text-muted-foreground mb-0.5">Verified</div>
                      <div className="font-bold text-sm text-emerald-600">{formatCurrency(r.verifiedCommission)}</div>
                    </div>
                    <div className="text-right hidden md:block">
                      <div className="text-xs text-muted-foreground mb-0.5">Pending</div>
                      <div className="font-bold text-sm text-amber-600">{formatCurrency(r.pendingCommission)}</div>
                    </div>
                    <div className="text-right hidden lg:block">
                      <div className="text-xs text-muted-foreground mb-0.5">Deductions</div>
                      <div className="font-bold text-sm text-red-600">{formatCurrency(r.deductions)}</div>
                    </div>
                    <div className="text-right hidden lg:block">
                      <div className="text-xs text-muted-foreground mb-0.5">Net</div>
                      <div className="font-bold text-sm text-primary">{formatCurrency(r.netCommission)}</div>
                    </div>
                    {/* Progress bar */}
                    <div className="hidden lg:flex items-center gap-2 w-28">
                      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${verifiedPct}%` }} />
                      </div>
                      <span className="text-xs text-muted-foreground w-8 text-right">{verifiedPct}%</span>
                    </div>
                    {isExpanded
                      ? <ChevronDown className="w-4 h-4 text-muted-foreground" />
                      : <ChevronRight className="w-4 h-4 text-muted-foreground" />
                    }
                  </div>
                </div>

                {/* Expanded project details */}
                {isExpanded && (
                  <div className="border-t">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-muted/40">
                            <th className="text-left px-4 py-2.5 font-semibold text-muted-foreground">Quote #</th>
                            <th className="text-left px-4 py-2.5 font-semibold text-muted-foreground">Customer</th>
                            <th className="text-left px-4 py-2.5 font-semibold text-muted-foreground hidden md:table-cell">Renovation</th>
                            <th className="text-left px-4 py-2.5 font-semibold text-muted-foreground hidden lg:table-cell">Date</th>
                            <th className="text-right px-4 py-2.5 font-semibold text-muted-foreground">Project Total</th>
                            <th className="text-right px-4 py-2.5 font-semibold text-muted-foreground">Commission</th>
                            <th className="text-right px-4 py-2.5 font-semibold text-red-600">Deductions</th>
                            <th className="text-right px-4 py-2.5 font-semibold text-muted-foreground">Net</th>
                            {MILESTONE_CONFIG.map(m => (
                              <th key={m.key} className="text-center px-3 py-2.5 font-semibold text-muted-foreground">{m.label}</th>
                            ))}
                            <th className="text-right px-4 py-2.5 font-semibold text-muted-foreground">Verified $</th>
                            <th className="text-right px-4 py-2.5 font-semibold text-blue-600">Paid Out</th>
                            <th className="text-right px-4 py-2.5 font-semibold text-amber-600">Balance</th>
                            <th className="text-center px-3 py-2.5 font-semibold text-muted-foreground">Consultant Payout</th>
                          </tr>
                        </thead>
                        <tbody>
                          {r.quotes.map((q, i) => (
                            <tr key={q.id} className={`border-t hover:bg-muted/10 transition-colors ${i % 2 === 1 ? 'bg-muted/5' : ''}`}>
                              <td className="px-4 py-3 font-mono font-medium text-primary">{q.quoteNumber}</td>
                              <td className="px-4 py-3 font-medium">{q.customerName}</td>
                              <td className="px-4 py-3 text-muted-foreground hidden md:table-cell">{q.renovationType || '—'}</td>
                              <td className="px-4 py-3 text-muted-foreground hidden lg:table-cell">{q.quoteDate || '—'}</td>
                              <td className="px-4 py-3 text-right">{formatCurrency(q.total)}</td>
                              <td className="px-4 py-3 text-right font-semibold text-primary">{formatCurrency(q.commissionTotal)}</td>
                              <td className="px-4 py-3 text-right font-semibold text-red-600">{q.deductions > 0 ? formatCurrency(q.deductions) : '—'}</td>
                              <td className="px-4 py-3 text-right font-semibold">{formatCurrency(q.netCommission)}</td>
                              {q.milestones.map(m => (
                                <td key={m.key} className="px-3 py-3 text-center">
                                  <div className="flex flex-col items-center gap-1">
                                    <MilestoneStatus verified={m.verified} date={m.date} amount={m.paymentAmount} />
                                    {m.paymentAmount > 0 && (
                                      <span className="text-muted-foreground">{formatCurrency(m.paymentAmount)}</span>
                                    )}
                                    {m.commissionShare > 0 && (
                                      <span className={`font-semibold ${m.verified ? 'text-emerald-600' : 'text-amber-600'}`}>
                                        {formatCurrency(m.commissionShare)}
                                      </span>
                                    )}
                                    {m.commissionShare > 0 && (
                                      m.commissionPaid >= m.commissionShare ? (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold border border-emerald-200">
                                          <CheckCircle2 className="w-2.5 h-2.5" /> Paid
                                        </span>
                                      ) : m.commissionPaid > 0 ? (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-semibold border border-blue-200">
                                          Partial
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-semibold border border-slate-200">
                                          Unpaid
                                        </span>
                                      )
                                    )}
                                    <CommissionPaidChip
                                      amount={m.commissionPaid}
                                      saving={savingPayoutKey === `${q.id}|${m.commissionPaidKey}`}
                                      onSave={(v) => handleUpdateCommissionPaid(q, m.commissionPaidKey, v)}
                                    />
                                  </div>
                                </td>
                              ))}
                              <td className="px-4 py-3 text-right font-semibold text-emerald-600">
                                {q.verifiedCommission > 0 ? formatCurrency(q.verifiedCommission) : '—'}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold text-blue-600">
                                {q.totalCommissionPaid > 0 ? formatCurrency(q.totalCommissionPaid) : '—'}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold text-amber-600">
                                {q.verifiedCommission > 0
                                  ? formatCurrency(Math.max(0, q.verifiedCommission - q.totalCommissionPaid))
                                  : '—'}
                              </td>
                              <td className="px-3 py-3 text-center">
                                <div className="flex flex-col items-center gap-1.5">
                                  <div className="flex items-center gap-1 justify-center">
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.01"
                                      value={payoutPercent[q.id] !== undefined ? payoutPercent[q.id] : (q.commissionPercent || '')}
                                      onChange={(e) => setPayoutPercent((prev) => ({ ...prev, [q.id]: e.target.value }))}
                                      onBlur={() => commitPercent(q)}
                                      onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }}
                                      disabled={savingPercentId === q.id}
                                      placeholder="0"
                                      className="h-7 w-14 pl-1.5 pr-3 text-xs rounded border border-input bg-background focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50 text-right"
                                    />
                                    <span className="text-[10px] text-muted-foreground">%</span>
                                  </div>
                                  {q.consultantPaid ? (
                                    <div className="flex items-center gap-1">
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                        <CheckCircle2 className="w-2.5 h-2.5" /> Paid
                                      </span>
                                      <button
                                        title="Undo consultant paid"
                                        onClick={() => handleToggleConsultantPaid(q)}
                                        disabled={markingConsultantPaidId === q.id}
                                        className="text-muted-foreground hover:text-destructive transition-colors"
                                      >
                                        <XCircle className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      onClick={() => handleToggleConsultantPaid(q)}
                                      disabled={markingConsultantPaidId === q.id}
                                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded text-[10px] font-semibold bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100 transition-colors disabled:opacity-50"
                                    >
                                      <Wallet className="w-2.5 h-2.5" /> Mark Paid
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-t-2 bg-muted/20">
                            <td colSpan={5} className="px-4 py-2.5 font-bold text-xs">Rep Total</td>
                            <td className="px-4 py-2.5 text-right font-bold text-primary text-xs">{formatCurrency(r.totalCommission)}</td>
                            <td className="px-4 py-2.5 text-right font-bold text-red-600 text-xs">{formatCurrency(r.deductions)}</td>
                            <td className="px-4 py-2.5 text-right font-bold text-xs">{formatCurrency(r.netCommission)}</td>
                            <td colSpan={3} />
                            <td className="px-4 py-2.5 text-right font-bold text-emerald-600 text-xs">{formatCurrency(r.verifiedCommission)}</td>
                            <td className="px-4 py-2.5 text-right font-bold text-blue-600 text-xs">{formatCurrency(r.totalCommissionPaid || 0)}</td>
                            <td className="px-4 py-2.5 text-right font-bold text-amber-600 text-xs">{formatCurrency(Math.max(0, r.verifiedCommission - (r.totalCommissionPaid || 0)))}</td>
                            <td />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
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