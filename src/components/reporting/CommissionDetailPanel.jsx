import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { formatCurrency } from '@/lib/reportingCurrency';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import CommissionPaidChip from '@/components/finance/CommissionPaidChip';
import CommissionMarkPaidButton from '@/components/finance/CommissionMarkPaidButton';
import { computeMilestones, computePaidStatus } from '@/lib/commissionPaidStatus';
import { buildCommissionRollup, isAddOnQuote, resolveOwnCommission } from '@/lib/commissionRollup';
import { computeArchivedSet } from '@/lib/jobArchived';
import { ChevronDown, ChevronRight, Search, CheckCircle2, Clock, AlertCircle, AlertTriangle, Lock, X, ExternalLink, Upload, Link2, Archive, BadgeCheck } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { exportToExcel } from '@/lib/exportExcel';
import ExcelExportButton from './ExcelExportButton';

const MILESTONE_CONFIG = [
  { key: 1, label: '1st Payment', amountKey: 'payment_1_amount', dateKey: 'payment_1_date', verifiedKey: 'payment_1_verified', commissionPaidKey: 'commission_paid_1', billedKey: 'commission_billed_1', billedDateKey: 'commission_billed_1_date', invoiceUrlKey: 'commission_invoice_url_1' },
  { key: 2, label: '2nd Payment', amountKey: 'payment_2_amount', dateKey: 'payment_2_date', verifiedKey: 'payment_2_verified', commissionPaidKey: 'commission_paid_2', billedKey: 'commission_billed_2', billedDateKey: 'commission_billed_2_date', invoiceUrlKey: 'commission_invoice_url_2' },
  { key: 3, label: '3rd Payment', amountKey: 'payment_3_amount', dateKey: 'payment_3_date', verifiedKey: 'payment_3_verified', commissionPaidKey: 'commission_paid_3', billedKey: 'commission_billed_3', billedDateKey: 'commission_billed_3_date', invoiceUrlKey: 'commission_invoice_url_3' },
];

function safeFormatDate(raw) {
  if (!raw) return '—';
  try {
    const d = new Date(typeof raw === 'string' && !raw.includes('T') ? raw + 'T12:00:00' : raw);
    if (isNaN(d.getTime())) return String(raw);
    return d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return String(raw);
  }
}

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
  const [kpiDialog, setKpiDialog] = useState(null);

  const qc = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();
  const [savingPayoutKey, setSavingPayoutKey] = useState(null);
  const [savingPercentId, setSavingPercentId] = useState(null);
  const [savingOverrideId, setSavingOverrideId] = useState(null);
  const [markingPaidFullId, setMarkingPaidFullId] = useState(null);
  const [payoutPercent, setPayoutPercent] = useState({});
  const [viewMode, setViewMode] = useState('active');
  const [justArchivedIds, setJustArchivedIds] = useState([]);
  // Documentation-hold overrides set from this panel, applied locally first so
  // the first click flips the row immediately instead of waiting for the
  // (heavy) quote list to reload.
  const [overrideByQuote, setOverrideByQuote] = useState({});

  // Active vs archived split for the working breakdown. A job moves to the
  // archive once it is marked "Sold Paid in Full" — the same status that drives
  // the Finance Hub's Archived Payments list — and add-on children inherit that
  // state from their parent. Payment-3 verification and the scheduling archive
  // flag are deliberately NOT triggers here, so a job that still owes a
  // consultant payout never leaves this working list.
  const archivedSet = useMemo(() => {
    const quotesForArchive = soldQuotes.map(q => ({ ...q, manually_archived: false }));
    const set = computeArchivedSet(quotesForArchive, []);
    // Jobs archived from this panel move immediately, without waiting for the
    // (heavy) quote list to reload.
    justArchivedIds.forEach(id => set.add(id));
    return set;
  }, [soldQuotes, justArchivedIds]);

  const visibleQuotes = useMemo(
    () => soldQuotes.filter(q => (viewMode === 'archived' ? archivedSet.has(q.id) : !archivedSet.has(q.id))),
    [soldQuotes, archivedSet, viewMode]
  );

  const archivedCount = useMemo(() => soldQuotes.filter(q => archivedSet.has(q.id)).length, [soldQuotes, archivedSet]);

  const invalidateReporting = () => {
    qc.invalidateQueries({ queryKey: ['allReports'] });
    qc.invalidateQueries({ queryKey: ['allQuotes'] });
    qc.invalidateQueries({ queryKey: ['allSoldQuotesUnfiltered'] });
  };

  // Same queries, marked stale but NOT refetched straight away. Refetching them
  // from inside these actions re-mounts this panel (the page shows a loader
  // while its quote/report queries reload), which clears the filters and the
  // action state set a moment earlier — so the row snapped back to its old
  // state and read as "the click did nothing". The actions below reflect their
  // result locally straight away and the next mount picks up fresh data.
  const markReportingStale = () => {
    qc.invalidateQueries({ queryKey: ['allReports'], refetchType: 'none' });
    qc.invalidateQueries({ queryKey: ['allQuotes'], refetchType: 'none' });
    qc.invalidateQueries({ queryKey: ['allSoldQuotesUnfiltered'], refetchType: 'none' });
  };

  const handleUpdateCommissionPaid = async (quote, field, value) => {
    // Documentation hold: while a quote's documentation is flagged, the
    // commission for that job cannot be paid out — unless finance has
    // overridden the hold for this job. Guard both the inline chip and the
    // mark-paid button so a stale/disabled control can't still write a payout
    // through the shared handler.
    if (quote.documentationStatus === 'flagged' && !quote.commissionOverrideByFinance) {
      toast({
        variant: 'destructive',
        title: 'Commission payout held',
        description: 'Documentation for this job is flagged. Resolve the flag before paying commission.',
      });
      return;
    }
    const key = `${quote.id}|${field}`;
    setSavingPayoutKey(key);
    try {
      const cleaned = Math.round((value || 0) * 100) / 100;
      // Sync the job-level consultant_paid flag from the new per-installment
      // totals (single source of truth = commission_paid_1/2/3 on the report).
      const synthReport = {};
      quote.milestones.forEach((m) => {
        synthReport[`payment_${m.key}_amount`] = m.paymentAmount;
        synthReport[`payment_${m.key}_date`] = m.date;
        synthReport[`payment_${m.key}_verified`] = m.verified;
        synthReport[`commission_paid_${m.key}`] = m.commissionPaid;
      });
      synthReport[field] = cleaned;
      const { fullyPaid } = computePaidStatus(computeMilestones(synthReport, quote.commissionTotal || 0));
      const quoteFields = {};
      if (fullyPaid !== !!quote.consultantPaid) {
        quoteFields.consultant_paid = fullyPaid;
        quoteFields.consultant_paid_date = fullyPaid ? new Date().toISOString().split('T')[0] : null;
        quoteFields.consultant_paid_by = fullyPaid ? user?.email : null;
      }
      await base44.functions.invoke('updateFinancialFields', {
        quote_id: quote.id,
        report_id: quote.reportId || undefined,
        report_fields: { [field]: cleaned },
        quote_fields: quoteFields,
      });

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
      // Send only the percent; the backend recomputes commission_amount with the
      // scoped Tub-to-Shower floor (flat $250 on the eligible T2S line items
      // under $9,000, the entered percent on the rest) so the stored amount
      // always matches the scoped rule.
      await base44.functions.invoke('updateFinancialFields', {
        quote_id: quote.id,
        quote_fields: {
          commission_percent: percent,
          commission_override_by_finance: true,
        },
      });
      setOverrideByQuote(prev => ({ ...prev, [quote.id]: true }));
      invalidateReporting();
      toast({ title: 'Commission updated' });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Failed to update commission', description: e?.message || 'Unknown error' });
    } finally {
      setSavingPercentId(null);
    }
  };

  const handleToggleDocOverride = async (quote, next) => {
    setSavingOverrideId(quote.id);
    try {
      await base44.functions.invoke('updateFinancialFields', {
        quote_id: quote.id,
        quote_fields: { commission_override_by_finance: next },
      });
      setOverrideByQuote(prev => ({ ...prev, [quote.id]: next }));
      markReportingStale();
      toast({ title: next ? 'Documentation hold overridden' : 'Documentation hold restored' });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Failed to update override', description: e?.message || 'Unknown error' });
    } finally {
      setSavingOverrideId(null);
    }
  };

  // Marks the job paid in full (status change only). The job then shows in the
  // Finance "Archived Payments" list, which is driven by this status — the quote
  // itself stays active and is NOT moved to the deleted archive.
  const handleMarkPaidInFull = async (quote) => {
    if (markingPaidFullId) return;
    setMarkingPaidFullId(quote.id);
    try {
      await base44.functions.invoke('updateFinancialFields', {
        quote_id: quote.id,
        quote_fields: { status: 'Sold Paid in Full' },
      });
      setJustArchivedIds(prev => [...prev, quote.id]);
      markReportingStale();
      toast({ title: 'Marked Paid in Full', description: `${quote.customerName || 'Job'} moved to the Archived list` });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Failed to mark Paid in Full', description: e?.message || 'Unknown error' });
    } finally {
      setMarkingPaidFullId(null);
    }
  };

  const commitPercent = (quote) => {
    if (payoutPercent[quote.id] === undefined) return;
    const raw = payoutPercent[quote.id];
    const n = parseFloat(raw);
    const cleaned = isNaN(n) ? 0 : Math.max(0, Math.round(n * 100) / 100);
    if (cleaned !== (quote.commissionPercent || 0)) handleUpdateCommissionPercent(quote, cleaned);
  };

  // AFS change orders and other add-on contracts report their commission on the
  // parent job, so each job carries exactly one payable figure: its contract
  // commission plus the commission earned on its add-ons.
  const rollup = useMemo(() => buildCommissionRollup(soldQuotes), [soldQuotes]);

  const deductionByQuote = useMemo(() => {
    const m = {};
    deductions.forEach(d => { if (d.quote_id) m[d.quote_id] = (m[d.quote_id] || 0) + (d.amount || 0); });
    return m;
  }, [deductions]);

  // Build rep list keyed by email (display the name) so deals with a blank
  // sales_rep_name but a set sales_rep_email aren't hidden in an "Unknown" bucket.
  const nameByEmail = useMemo(() => {
    const m = {};
    visibleQuotes.forEach(q => {
      const email = q.sales_rep_email;
      if (!email) return;
      if (!m[email] && q.sales_rep_name) m[email] = q.sales_rep_name;
    });
    return m;
  }, [visibleQuotes]);

  const repDisplayName = (q) => {
    const email = q.sales_rep_email;
    if (email) return nameByEmail[email] || email;
    return q.sales_rep_name || 'Unknown';
  };

  const allReps = useMemo(() =>
    [...new Set(visibleQuotes.map(repDisplayName))].filter(n => n && n !== 'Unknown').sort(),
    [visibleQuotes, nameByEmail]
  );

  const allRenoTypes = useMemo(() =>
    [...new Set(visibleQuotes.map(q => q.renovation_type).filter(Boolean))].sort(),
    [visibleQuotes]
  );

  // Pre-filter quotes by date range and reno type before grouping
  const preFiltered = useMemo(() => visibleQuotes.filter(q => {
    if (filterReno !== 'all' && q.renovation_type !== filterReno) return false;
    if (filterDateFrom && q.quote_date && q.quote_date < filterDateFrom) return false;
    if (filterDateTo && q.quote_date && q.quote_date > filterDateTo) return false;
    return true;
  }), [visibleQuotes, filterReno, filterDateFrom, filterDateTo]);

  // Group quotes by rep, with per-milestone commission breakdown
  const repData = useMemo(() => {
    const map = {};
    preFiltered.forEach(q => {
      const key = q.sales_rep_email || q.sales_rep_name || 'Unknown';
      const rep = repDisplayName(q);
      if (!map[key]) map[key] = { rep, quotes: [], totalCommission: 0, verifiedCommission: 0, pendingCommission: 0, deductions: 0, netCommission: 0 };

      const report = reportMap[q.id] || {};
      const onAddOn = isAddOnQuote(q);
      // An add-on row carries no commission of its own: it is consolidated into
      // the parent job, which pays the consultant its contract commission plus
      // the add-on commission in a single payout.
      const baseCommission = onAddOn ? 0 : resolveOwnCommission(q);
      // A recorded payout freezes the payable total, so add-ons raised afterwards
      // never move an amount that has already been paid against.
      const payoutsRecorded = [1, 2, 3].some(n => Number(report[`commission_paid_${n}`] || 0) > 0);
      const addOnCommission = onAddOn || payoutsRecorded ? 0 : rollup.addOnAmountFor(q.id);
      const commissionTotal = baseCommission + addOnCommission;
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
          billed: report[m.billedKey] || false,
          billedDate: report[m.billedDateKey] || null,
          invoiceUrl: report[m.invoiceUrlKey] || '',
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
        baseCommission,
        addOnCommission,
        // A payout has been recorded → the payable amount is a frozen snapshot.
        commissionLocked: totalCommissionPaid > 0,
        onAddOn,
        addOnCount: rollup.addOnCountFor(q.id),
        milestones,
        verifiedCommission,
        totalCommissionPaid,
        deductions: ded,
        netCommission: commissionTotal - ded,
        paidInFull: q.status === 'Sold Paid in Full',
        documentationStatus: q.documentation_status || 'pending',
        documentationNotes: q.documentation_notes || '',
        commissionOverrideByFinance: overrideByQuote[q.id] !== undefined
          ? overrideByQuote[q.id]
          : !!q.commission_override_by_finance,
      });

      map[key].totalCommission += commissionTotal;
      map[key].verifiedCommission += verifiedCommission;
      map[key].pendingCommission += (commissionTotal - verifiedCommission);
      map[key].totalCommissionPaid = (map[key].totalCommissionPaid || 0) + totalCommissionPaid;
      map[key].deductions += ded;
      map[key].netCommission += (commissionTotal - ded);
    });

    return Object.values(map).sort((a, b) => b.totalCommission - a.totalCommission);
  }, [preFiltered, reportMap, overrideByQuote, rollup]);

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

  // Flattened, sorted list of all quotes currently in view — used by the KPI drill-down dialog.
  const allFlatQuotes = useMemo(() =>
    filtered
      .flatMap(r => r.quotes.map(q => ({ ...q, rep: r.rep })))
      .sort((a, b) => (b.quoteDate || '').localeCompare(a.quoteDate || '')),
    [filtered]
  );

  // Filter the flat list based on which KPI card was clicked.
  const kpiFiltered = useMemo(() => {
    if (!kpiDialog) return [];
    if (kpiDialog === 'verified') return allFlatQuotes.filter(q => q.verifiedCommission > 0);
    if (kpiDialog === 'paid') return allFlatQuotes.filter(q => q.totalCommissionPaid > 0);
    if (kpiDialog === 'balance') return allFlatQuotes.filter(q => Math.max(0, q.verifiedCommission - q.totalCommissionPaid) > 0.01);
    if (kpiDialog === 'deductions') return allFlatQuotes.filter(q => q.deductions > 0);
    return allFlatQuotes;
  }, [kpiDialog, allFlatQuotes]);

  const KPI_LABELS = {
    total: 'Total Commission Earned',
    verified: 'Verified Commission',
    paid: 'Commission Paid Out',
    balance: 'Balance Owing',
    deductions: 'Deductions / Chargebacks',
    net: 'Net Commission',
  };

  const exportDetailReport = () => {
    const headers = ['Quote #', 'Customer', 'Rep', 'Date', 'Renovation', 'Commission', 'Deductions', 'Net', 'Verified', 'Paid Out', 'Balance'];
    const rows = allFlatQuotes.map(q => {
      const balance = Math.max(0, q.verifiedCommission - q.totalCommissionPaid);
      return [
        q.quoteNumber, q.customerName, q.rep, q.quoteDate || '', q.renovationType || '',
        q.commissionTotal, q.deductions, q.netCommission,
        q.verifiedCommission, q.totalCommissionPaid, balance,
      ];
    });
    exportToExcel('commission-detailed-breakdown', [{ name: 'Detailed Breakdown', headers, rows }]);
  };

  return (
    <div className="space-y-5">
      {/* Summary KPI strip — click any card to drill into the detail list */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { key: 'total', label: 'Total Commission Earned', value: formatCurrency(grandTotals.total), color: 'text-primary' },
          { key: 'verified', label: 'Verified Commission', value: formatCurrency(grandTotals.verified), color: 'text-emerald-600' },
          { key: 'paid', label: 'Commission Paid Out', value: formatCurrency(grandTotals.paid), color: 'text-blue-600' },
          { key: 'balance', label: 'Balance Owing', value: formatCurrency(grandTotals.verified - grandTotals.paid), color: 'text-amber-600' },
          { key: 'deductions', label: 'Deductions / Chargebacks', value: formatCurrency(grandTotals.deductions), color: 'text-red-600' },
          { key: 'net', label: 'Net Commission', value: formatCurrency(grandTotals.net), color: 'text-primary' },
        ].map(kpi => (
          <Card
            key={kpi.key}
            className="p-4 text-center cursor-pointer hover:shadow-md hover:border-primary/30 transition-all"
            onClick={() => setKpiDialog(kpi.key)}
          >
            <div className="text-xs text-muted-foreground mb-1">{kpi.label}</div>
            <div className={`text-xl font-bold ${kpi.color}`}>{kpi.value}</div>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap items-end">
        <div className="flex gap-1 bg-muted rounded-lg p-1 h-9 items-center">
          <button
            onClick={() => setViewMode('active')}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${viewMode === 'active' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            Active ({soldQuotes.length - archivedCount})
          </button>
          <button
            onClick={() => setViewMode('archived')}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${viewMode === 'archived' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            Archived ({archivedCount})
          </button>
        </div>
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
        <ExcelExportButton onClick={exportDetailReport} count={allFlatQuotes.length} className="h-9 text-xs" />
      </div>

      {/* Rep accordion */}
      {filtered.length === 0 ? (
        <Card className="p-10 text-center text-muted-foreground text-sm">
          {viewMode === 'archived' ? 'No archived jobs yet.' : 'No data found.'}
        </Card>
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
                            {MILESTONE_CONFIG.map(m => (
                              <th key={`inv-${m.key}`} className="text-center px-3 py-2.5 font-semibold text-indigo-600">Invoice {m.key}</th>
                            ))}
                            <th className="text-right px-4 py-2.5 font-semibold text-muted-foreground">Verified $</th>
                            <th className="text-right px-4 py-2.5 font-semibold text-blue-600">Paid Out</th>
                            <th className="text-right px-4 py-2.5 font-semibold text-amber-600">Balance</th>
                            <th className="text-center px-3 py-2.5 font-semibold text-muted-foreground">Consultant Payout</th>
                          </tr>
                        </thead>
                        <tbody>
                          {r.quotes.map((q, i) => {
                            const docFlagged = q.documentationStatus === 'flagged';
                            const docHeld = docFlagged && !q.commissionOverrideByFinance;
                            return (
                            <React.Fragment key={q.id}>
                            <tr className={`border-t hover:bg-muted/10 transition-colors ${i % 2 === 1 ? 'bg-muted/5' : ''} ${docHeld ? 'bg-red-50/40' : ''}`}>
                              <td className="px-4 py-3 font-mono font-medium text-primary">
                                <div className="flex items-center gap-1">
                                  {q.quoteNumber}
                                  {q.onAddOn && (
                                    <span
                                      title="Commission is reported on the parent job"
                                      className="inline-flex items-center px-1 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[9px] font-semibold border border-slate-200 whitespace-nowrap"
                                    >
                                      In parent
                                    </span>
                                  )}
                                  {docHeld && (
                                    <span
                                      title="Documentation flagged — commission payout held"
                                      className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-full bg-red-100 text-red-700 text-[9px] font-semibold border border-red-200 whitespace-nowrap"
                                    >
                                      <Lock className="w-2.5 h-2.5" /> Doc Hold
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3 font-medium">{q.customerName}</td>
                              <td className="px-4 py-3 text-muted-foreground hidden md:table-cell">{q.renovationType || '—'}</td>
                              <td className="px-4 py-3 text-muted-foreground hidden lg:table-cell">{q.quoteDate || '—'}</td>
                              <td className="px-4 py-3 text-right">{formatCurrency(q.subtotal)}</td>
                              <td className="px-4 py-3 text-right font-semibold text-primary">
                                {q.onAddOn ? '—' : (
                                  <div className="flex flex-col items-end gap-1">
                                    <div className="flex items-stretch justify-end gap-1">
                                      <div className="rounded-md border border-border bg-muted/40 px-2 py-1 text-right">
                                        <div className="text-[9px] font-normal text-muted-foreground leading-none mb-0.5">Contract</div>
                                        <div className="text-xs">{formatCurrency(q.baseCommission)}</div>
                                      </div>
                                      {q.addOnCommission > 0 && (
                                        <div className="rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-right">
                                          <div className="text-[9px] font-normal text-sky-700 leading-none mb-0.5">Add-ons</div>
                                          <div className="text-xs text-sky-800">+{formatCurrency(q.addOnCommission)}</div>
                                        </div>
                                      )}
                                    </div>
                                    <div className="rounded-md border border-primary/30 bg-primary/5 px-2 py-1 text-right min-w-[96px]">
                                      <div className="text-[9px] font-normal text-muted-foreground leading-none mb-0.5">Payable total</div>
                                      <div className="text-xs font-bold text-primary">{formatCurrency(q.commissionTotal)}</div>
                                    </div>
                                    {q.commissionLocked && (
                                      <span
                                        title="Commission locked — a payout has been recorded, so add-on pricing no longer changes this amount"
                                        className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[9px] font-semibold border border-slate-200 whitespace-nowrap"
                                      >
                                        <Lock className="w-2.5 h-2.5" /> Locked
                                      </span>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold text-red-600">{q.deductions > 0 ? formatCurrency(q.deductions) : '—'}</td>
                              <td className="px-4 py-3 text-right font-semibold">{q.onAddOn ? '—' : formatCurrency(q.netCommission)}</td>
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
                                      disabled={docHeld}
                                      onSave={(v) => handleUpdateCommissionPaid(q, m.commissionPaidKey, v)}
                                    />
                                    <CommissionMarkPaidButton
                                      commissionShare={m.commissionShare}
                                      commissionPaid={m.commissionPaid}
                                      saving={savingPayoutKey === `${q.id}|${m.commissionPaidKey}`}
                                      disabled={docHeld}
                                      onMarkPaid={(v) => handleUpdateCommissionPaid(q, m.commissionPaidKey, v)}
                                    />
                                  </div>
                                </td>
                              ))}
                              {q.milestones.map(m => (
                                <td key={`inv-${m.key}`} className="px-3 py-3 text-center">
                                  {!m.billed ? (
                                    <span className="text-muted-foreground text-xs">Not billed</span>
                                  ) : (
                                    <div className="flex flex-col items-center gap-1">
                                      <span className="font-semibold text-xs">{formatCurrency(m.commissionShare)}</span>
                                      <span className="text-muted-foreground text-[11px]">{safeFormatDate(m.billedDate)}</span>
                                      {m.invoiceUrl ? (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                                          <Upload className="w-2.5 h-2.5" /> Uploaded
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                          <Link2 className="w-2.5 h-2.5" /> System
                                        </span>
                                      )}
                                      {m.invoiceUrl && (
                                        <a href={m.invoiceUrl} target="_blank" rel="noopener noreferrer">
                                          <Button size="sm" variant="outline" className="h-6 text-[10px] gap-1 px-2">
                                            <ExternalLink className="w-2.5 h-2.5" /> View
                                          </Button>
                                        </a>
                                      )}
                                      {m.commissionShare > 0 && m.commissionPaid >= m.commissionShare - 0.005 ? (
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
                                      )}
                                    </div>
                                  )}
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
                                  {(() => {
                                    const st = computePaidStatus(q.milestones);
                                    if (st.fullyPaid) return (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                        <CheckCircle2 className="w-2.5 h-2.5" /> Fully Paid
                                      </span>
                                    );
                                    if (st.partial) return (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                        Partial
                                      </span>
                                    );
                                    return (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">
                                        Unpaid
                                      </span>
                                    );
                                  })()}
                                  {!q.paidInFull && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-6 text-[10px] gap-1 px-2 text-emerald-700 border-emerald-300 hover:bg-emerald-50"
                                      disabled={markingPaidFullId === q.id || docHeld}
                                      onClick={() => handleMarkPaidInFull(q)}
                                    >
                                      {markingPaidFullId === q.id ? (
                                        <span className="inline-flex items-center gap-1"><Archive className="w-2.5 h-2.5" /> Marking paid…</span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1"><BadgeCheck className="w-2.5 h-2.5" /> Paid in Full</span>
                                      )}
                                    </Button>
                                  )}
                                </div>
                              </td>
                            </tr>
                            {docFlagged && (
                              <tr className={docHeld ? 'bg-red-50/30' : 'bg-amber-50/30'}>
                                <td colSpan={20} className="px-4 py-2.5">
                                  <div className="flex items-center justify-between gap-3 text-xs">
                                    <div className="flex items-start gap-2">
                                      <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${docHeld ? 'text-red-600' : 'text-amber-600'}`} />
                                      <div>
                                        <span className={`font-semibold ${docHeld ? 'text-red-700' : 'text-amber-700'}`}>
                                          {docHeld ? 'Commission payout held — documentation flagged.' : 'Documentation hold overridden by finance.'}
                                        </span>
                                        <span className={`ml-1 ${docHeld ? 'text-red-600/80' : 'text-amber-600/80'}`}>
                                          {q.documentationNotes || 'Documentation for this job is incomplete. Resolve the flag before paying commission.'}
                                        </span>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={savingOverrideId === q.id}
                                      onClick={() => handleToggleDocOverride(q, !q.commissionOverrideByFinance)}
                                      className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium border transition-colors disabled:opacity-50 ${
                                        docHeld
                                          ? 'bg-red-600 text-white border-red-600 hover:bg-red-700'
                                          : 'bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-200'
                                      }`}
                                    >
                                      {savingOverrideId === q.id ? 'Saving…' : docHeld ? 'Override hold' : 'Restore hold'}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            )}
                            </React.Fragment>
                          );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="border-t-2 bg-muted/20">
                            <td colSpan={5} className="px-4 py-2.5 font-bold text-xs">Rep Total</td>
                            <td className="px-4 py-2.5 text-right font-bold text-primary text-xs">{formatCurrency(r.totalCommission)}</td>
                            <td className="px-4 py-2.5 text-right font-bold text-red-600 text-xs">{formatCurrency(r.deductions)}</td>
                            <td className="px-4 py-2.5 text-right font-bold text-xs">{formatCurrency(r.netCommission)}</td>
                            <td colSpan={6} />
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

      {/* KPI detail dialog */}
      <Dialog open={!!kpiDialog} onOpenChange={() => setKpiDialog(null)}>
        <DialogContent className="max-w-5xl max-h-[80vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between">
              <span>{kpiDialog ? KPI_LABELS[kpiDialog] : ''}</span>
              <Button variant="ghost" size="sm" onClick={() => setKpiDialog(null)} className="h-6 w-6 p-0"><X className="w-4 h-4" /></Button>
            </DialogTitle>
          </DialogHeader>
          <div className="overflow-y-auto flex-1 mt-4">
            {kpiFiltered.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No records found for this KPI.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-background">
                  <tr className="border-b">
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium">Quote #</th>
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium">Customer</th>
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium hidden md:table-cell">Rep</th>
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium hidden lg:table-cell">Date</th>
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium hidden md:table-cell">Renovation</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Commission</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Deductions</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Net</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Verified</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Paid Out</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {kpiFiltered.map((q, idx) => {
                    const balance = Math.max(0, q.verifiedCommission - q.totalCommissionPaid);
                    return (
                      <tr key={q.id} className={`border-b last:border-0 ${idx % 2 === 0 ? '' : 'bg-muted/20'}`}>
                        <td className="py-2 px-3 font-mono text-primary">{q.quoteNumber}</td>
                        <td className="py-2 px-3 font-medium">{q.customerName}</td>
                        <td className="py-2 px-3 text-muted-foreground hidden md:table-cell">{q.rep}</td>
                        <td className="py-2 px-3 text-muted-foreground hidden lg:table-cell">{q.quoteDate || '—'}</td>
                        <td className="py-2 px-3 text-muted-foreground hidden md:table-cell">{q.renovationType || '—'}</td>
                        <td className="py-2 px-3 text-right font-semibold text-primary">{formatCurrency(q.commissionTotal)}</td>
                        <td className="py-2 px-3 text-right font-semibold text-red-600">{q.deductions > 0 ? formatCurrency(q.deductions) : '—'}</td>
                        <td className="py-2 px-3 text-right font-semibold">{formatCurrency(q.netCommission)}</td>
                        <td className="py-2 px-3 text-right font-semibold text-emerald-600">{q.verifiedCommission > 0 ? formatCurrency(q.verifiedCommission) : '—'}</td>
                        <td className="py-2 px-3 text-right font-semibold text-blue-600">{q.totalCommissionPaid > 0 ? formatCurrency(q.totalCommissionPaid) : '—'}</td>
                        <td className="py-2 px-3 text-right font-semibold text-amber-600">{balance > 0 ? formatCurrency(balance) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          <div className="mt-4 pt-4 border-t flex justify-between items-center gap-3">
            <p className="text-sm text-muted-foreground">{kpiFiltered.length} record{kpiFiltered.length !== 1 ? 's' : ''}</p>
            <p className="text-sm font-semibold">
              {kpiDialog === 'verified' ? 'Verified: ' : kpiDialog === 'paid' ? 'Paid: ' : kpiDialog === 'balance' ? 'Balance: ' : kpiDialog === 'deductions' ? 'Deductions: ' : 'Net: '}
              {formatCurrency(
                kpiDialog === 'verified' ? kpiFiltered.reduce((s, q) => s + q.verifiedCommission, 0)
                : kpiDialog === 'paid' ? kpiFiltered.reduce((s, q) => s + q.totalCommissionPaid, 0)
                : kpiDialog === 'balance' ? kpiFiltered.reduce((s, q) => s + Math.max(0, q.verifiedCommission - q.totalCommissionPaid), 0)
                : kpiDialog === 'deductions' ? kpiFiltered.reduce((s, q) => s + q.deductions, 0)
                : kpiFiltered.reduce((s, q) => s + q.netCommission, 0)
              )}
            </p>
            <Button onClick={() => setKpiDialog(null)}>Close</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}