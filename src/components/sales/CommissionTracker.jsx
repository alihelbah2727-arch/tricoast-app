import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DollarSign, TrendingUp, FileText, Award, ChevronRight, CheckCircle2, Lock, Loader2, FileSpreadsheet, Download, Receipt, Upload } from 'lucide-react';
import { getCommission, formatCurrency } from '@/lib/quoteUtils';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { useToast } from '@/components/ui/use-toast';
import { exportBillableReportPdf } from '@/lib/exportBillableReportPdf';
import { buildCommissionRollup } from '@/lib/commissionRollup';

const CURRENT_YEAR = new Date().getFullYear();
const CURRENT_MONTH = new Date().getMonth();

const PAYMENTS = [
  { num: 1, label: 'P1 — Deposit', pct: '40%' },
  { num: 2, label: 'P2 — At Start', pct: '40%' },
  { num: 3, label: 'P3 — Final', pct: '20%' },
];

function StatCard({ label, value, sub, color, icon: Icon }) {
  return (
    <div className={`rounded-xl p-3 flex items-start gap-2.5 sm:p-4 sm:gap-3 ${color}`}>
      <div className="hidden p-2 rounded-lg bg-white/60 sm:block">
        <Icon className="w-4 h-4" />
      </div>
      <div>
        <p className="text-xs font-medium opacity-70">{label}</p>
        <p className="text-base font-bold tabular-nums sm:text-lg">{value}</p>
        {sub && <p className="text-xs opacity-60 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

export default function CommissionTracker() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [downloading, setDownloading] = useState(false);
  const [uploadingKey, setUploadingKey] = useState(null); // `${reportId}:${num}` while an upload is in flight
  const fileInputRef = React.useRef(null);
  const pendingUploadRef = React.useRef(null); // { reportId, quote, num }
  const [selected, setSelected] = useState(new Set()); // Set<`${reportId}:${num}`>
  const [gstNumber, setGstNumber] = useState(user?.gst_number || '');
  const [savingGst, setSavingGst] = useState(false);

  const { data: slabs = [] } = useQuery({
    queryKey: ['commission-slabs'],
    queryFn: () => base44.entities.CommissionSlab.list('sort_order'),
  });

  const { data: quotes = [], isLoading } = useQuery({
    queryKey: ['my-quotes-commission', user?.email],
    queryFn: () => base44.entities.Quote.filter({ sales_rep_email: user?.email }, '-quote_date', 200),
    enabled: !!user?.email,
  });

  const soldQuoteIds = useMemo(
    () => quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full').map(q => q.id),
    [quotes]
  );

  const { data: reports = [] } = useQuery({
    queryKey: ['my-commission-reports', soldQuoteIds.join(',')],
    queryFn: async () => {
      const all = await base44.entities.QuoteReport.list('-updated_date', 2000);
      return all.filter(r => soldQuoteIds.includes(r.quote_id));
    },
    enabled: soldQuoteIds.length > 0,
  });

  const reportByQuote = useMemo(() => {
    // Duplicate QuoteReport records exist for some quotes (a known issue from
    // past re-triggers). A newer-but-empty duplicate must NOT shadow the real
    // report that actually carries the finance verification flags — otherwise
    // the consultant's rows stay locked ("Awaiting verification") even after
    // Finance verifies a payment. Prefer the report with verification data,
    // falling back to the newest when both/neither have data. Mirrors the
    // reportMap logic in PaymentSummary so the two views agree.
    const hasData = (r) =>
      r.payment_1_verified || r.payment_2_verified || r.payment_3_verified ||
      r.payment_1_date || r.payment_2_date || r.payment_3_date;
    const m = {};
    reports.forEach(r => {
      const existing = m[r.quote_id];
      if (!existing) {
        m[r.quote_id] = r;
        return;
      }
      const rHas = hasData(r);
      const eHas = hasData(existing);
      if (rHas && !eHas) m[r.quote_id] = r;
      else if (!rHas && eHas) { /* keep existing */ }
      else if (new Date(r.updated_date || 0) > new Date(existing.updated_date || 0)) m[r.quote_id] = r;
    });
    return m;
  }, [reports]);

  const customRate = user?.commission_rate || null;

  // AFS change orders and other add-on contracts report their commission on the
  // job they were raised against, so each job shows one consolidated figure.
  const rollup = useMemo(() => buildCommissionRollup(quotes), [quotes]);

  const stats = useMemo(() => {
    const soldAll = quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
    const sold = soldAll.filter(q => !rollup.isRolledChild(q.id));

    // Stored commission_amount (backend-recomputed with the scoped T2S floor) is
    // authoritative; fall back to the projected whole-quote figure only for
    // quotes with no stored amount yet. Add-on commission is added on top for
    // the parent job.
    const commissionOf = (q) => {
      const stored = q.commission_amount || 0;
      const own = stored > 0 ? stored : getCommission(q.total, slabs, customRate, q.subtotal, q.afsDifference || 0, q.renovation_type).amount;
      return own + rollup.addOnAmountFor(q.id);
    };

    const allTimeCommission = sold.reduce((sum, q) => sum + commissionOf(q), 0);

    const yearSold = sold.filter(q => {
      if (!q.quote_date) return false;
      return new Date(q.quote_date).getFullYear() === CURRENT_YEAR;
    });
    const yearCommission = yearSold.reduce((sum, q) => sum + commissionOf(q), 0);
    const yearRevenue = yearSold.reduce((sum, q) => sum + (q.subtotal || q.total || 0), 0);

    const monthSold = sold.filter(q => {
      if (!q.quote_date) return false;
      const d = new Date(q.quote_date);
      return d.getFullYear() === CURRENT_YEAR && d.getMonth() === CURRENT_MONTH;
    });
    const monthCommission = monthSold.reduce((sum, q) => sum + commissionOf(q), 0);

    const jobs = [...sold]
      .sort((a, b) => new Date(b.quote_date) - new Date(a.quote_date))
      .map(q => {
        const stored = q.commission_amount || 0;
        const projected = getCommission(q.total, slabs, customRate, q.subtotal, q.afsDifference || 0, q.renovation_type);
        const slab = stored > 0 ? (q.commission_slab || projected.slab) : projected.slab;
        return {
          ...q,
          commissionAmount: commissionOf(q),
          commissionSlab: slab,
          addOnAmount: rollup.addOnAmountFor(q.id),
          addOnCount: rollup.addOnCountFor(q.id),
          report: reportByQuote[q.id],
        };
      });

    // 40/40/20 breakdown across all sold jobs. Uses the *projected* split
    // (full commission × pct) when a payment isn't verified yet, so the
    // totals aren't stuck at $0 until Finance verifies each milestone.
    const SPLIT = { 1: 0.40, 2: 0.40, 3: 0.20 };
    let p1Total = 0, p2Total = 0, p3Total = 0;
    sold.forEach(q => {
      const report = reportByQuote[q.id];
      const full = commissionOf(q);
      PAYMENTS.forEach(p => {
        const verified = report?.[`payment_${p.num}_verified`];
        const paid = report?.[`commission_paid_${p.num}`] || 0;
        const val = verified ? paid : full * SPLIT[p.num];
        if (p.num === 1) p1Total += val;
        else if (p.num === 2) p2Total += val;
        else p3Total += val;
      });
    });

    // Commission the consultant is still owed: verified payment milestones that
    // have not yet been billed/paid out. This is the live "owed to you" figure.
    let owedTotal = 0;
    soldAll.forEach(q => {
      const report = reportByQuote[q.id];
      if (!report) return;
      PAYMENTS.forEach(p => {
        const verified = report[`payment_${p.num}_verified`];
        const billed = report[`commission_billed_${p.num}`];
        if (verified && !billed) owedTotal += report[`commission_paid_${p.num}`] || 0;
      });
    });

    // Payout billing still runs on every sold document: a verified payment on an
    // AFS contract is billed from that contract's own report.
    const billableJobs = soldAll.map(q => ({ ...q, report: reportByQuote[q.id] }));

    return { allTimeCommission, yearCommission, yearRevenue, monthCommission, yearSoldCount: yearSold.length, monthSoldCount: monthSold.length, jobs, billableJobs, p1Total, p2Total, p3Total, owedTotal };
  }, [quotes, slabs, customRate, reportByQuote, rollup]);

  // Build a single billable item from a job + report + payment number.
  const buildItem = (q, report, num) => ({
    key: `${report.id}:${num}`,
    reportId: report.id,
    paymentNum: num,
    paymentLabel: PAYMENTS.find(p => p.num === num)?.label || `P${num}`,
    commission: report[`commission_paid_${num}`] || 0,
    quoteId: q.id,
    quoteNumber: q.quote_number,
    customerName: q.customer_name,
    renovationType: q.renovation_type,
    store: q.store_number || q.store_name,
    jobTotal: q.total || 0,
    quoteDate: q.quote_date,
    verifiedDate: report[`payment_${num}_date`],
  });

  // All billable items across every job: verified, not yet billed.
  const billableItems = useMemo(() => {
    const items = [];
    (stats.billableJobs || []).forEach(q => {
      const report = q.report;
      if (!report) return;
      PAYMENTS.forEach(p => {
        const verified = report[`payment_${p.num}_verified`];
        const billed = report[`commission_billed_${p.num}`];
        if (verified && !billed) items.push(buildItem(q, report, p.num));
      });
    });
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats.billableJobs]);

  const selectedItems = useMemo(() => billableItems.filter(i => selected.has(i.key)), [billableItems, selected]);
  const selectedTotal = useMemo(() => selectedItems.reduce((s, i) => s + i.commission, 0), [selectedItems]);

  const toggleSelect = (key) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const selectAll = () => setSelected(new Set(billableItems.map(i => i.key)));
  const clearAll = () => setSelected(new Set());

  const downloadItems = async (items, label) => {
    if (!items || items.length === 0) return;
    const total = items.reduce((s, i) => s + (i.commission || 0), 0);
    await exportBillableReportPdf({ items, user });
    // Submit the billed items to Finance so they can be paid out.
    try {
      const res = await base44.functions.invoke('sendConsultantBatchInvoice', {
        items: items.map(i => ({ report_id: i.reportId, payment_num: i.paymentNum })),
      });
      if (res?.billing_closed) {
        toast({
          variant: 'destructive',
          title: 'Billing window closed',
          description: res.reason || 'You can only bill during the open pay-week window.',
        });
      } else {
        toast({
          title: 'Your report has been downloaded',
          description: `${res?.item_count || items.length} item(s) — ${formatCurrency(res?.grand_total ?? total)}.`,
        });
        qc.invalidateQueries({ queryKey: ['my-commission-reports'] });
        clearAll();
      }
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Report downloaded, not sent to Finance',
        description: e?.message || 'Could not submit invoice to Finance.',
      });
    }
  };

  const handleDownloadReport = async () => {
    const items = selectedItems.length > 0 ? selectedItems : billableItems;
    if (items.length === 0) {
      toast({ title: 'Nothing to download', description: 'No verified, unbilled commissions yet.' });
      return;
    }
    setDownloading(true);
    try {
      await downloadItems(items, selectedItems.length > 0 ? 'Selected report' : 'Billable report');
    } finally {
      setDownloading(false);
    }
  };

  // Consultant uploads their own invoice file for verified commission payments.
  // One file is uploaded and submitted to Finance for every selected (or all billable)
  // item through the sendConsultantUploadedInvoice backend function.
  const handleUploadInvoice = async (file) => {
    const pending = pendingUploadRef.current;
    if (!pending || !file) return;
    setUploadingKey('bulk');
    try {
      if (file.size > 10 * 1024 * 1024) {
        toast({ variant: 'destructive', title: 'File too large', description: 'Maximum 10 MB.' });
        return;
      }
      const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
      let closed = false;
      let count = 0;
      for (const item of pending.items) {
        const res = await base44.functions.invoke('sendConsultantUploadedInvoice', {
          report_id: item.reportId,
          payment_num: item.paymentNum,
          invoice_file_url: file_url,
        });
        if (res?.billing_closed) { closed = true; break; }
        count++;
      }
      if (closed) {
        toast({ variant: 'destructive', title: 'Billing window closed', description: 'You can only bill during the open pay-week window.' });
      } else {
        toast({
          title: 'Invoice uploaded & sent',
          description: `${count} commission item(s) submitted to Finance.`,
        });
        qc.invalidateQueries({ queryKey: ['my-commission-reports'] });
        clearAll();
      }
    } catch (e) {
      toast({ variant: 'destructive', title: 'Upload failed', description: e?.message || 'Could not submit your invoice.' });
    } finally {
      setUploadingKey(null);
      pendingUploadRef.current = null;
    }
  };

  const openBulkUpload = () => {
    const items = selectedItems.length > 0 ? selectedItems : billableItems;
    if (items.length === 0) {
      toast({ title: 'Nothing to upload', description: 'No verified, unbilled commissions yet.' });
      return;
    }
    pendingUploadRef.current = { items };
    fileInputRef.current?.click();
  };

  const isBulkUploading = uploadingKey === 'bulk';

  const handleSaveGst = async () => {
    setSavingGst(true);
    try {
      await base44.auth.updateMe({ gst_number: gstNumber.trim() });
      toast({ title: 'GST / Tax number saved', description: 'It will appear on your billing reports.' });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Could not save', description: e.message });
    } finally {
      setSavingGst(false);
    }
  };

  if (isLoading) return null;

  return (
    <Card className="space-y-4 p-4 sm:space-y-5 sm:p-5">
      <input
        type="file"
        ref={fileInputRef}
        className="hidden"
        accept="application/pdf,image/png,image/jpeg,image/jpg,image/webp"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadInvoice(f);
          e.target.value = '';
        }}
      />
      <div className="flex flex-wrap items-start gap-2">
        <div className="p-2 rounded-lg bg-emerald-100">
          <Award className="w-4 h-4 text-emerald-700" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-base">My Commission Tracker</h2>
          <p className="text-xs text-muted-foreground">Based on Sold & Paid in Full quotes — download a report of what you can bill</p>
        </div>
        <div className="ml-auto flex w-full items-center gap-3 sm:w-auto sm:gap-4">
          {customRate && (
            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-primary/10 text-primary">
              Custom Rate: {customRate}%
            </span>
          )}
          <div className="text-right">
            <p className="text-xs text-muted-foreground">Total Commission</p>
            <p className="text-xl font-bold text-emerald-700">{formatCurrency(stats.allTimeCommission)}</p>
          </div>
        </div>
      </div>

      {/* 40/40/20 breakdown — projected until each payment is verified */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
        <div className="rounded-lg border bg-muted/30 p-3">
          <p className="text-xs font-medium text-muted-foreground">P1 — Deposit (40%)</p>
          <p className="text-base font-bold tabular-nums text-foreground sm:text-lg">{formatCurrency(stats.p1Total)}</p>
        </div>
        <div className="rounded-lg border bg-muted/30 p-3">
          <p className="text-xs font-medium text-muted-foreground">P2 — At Start (40%)</p>
          <p className="text-base font-bold tabular-nums text-foreground sm:text-lg">{formatCurrency(stats.p2Total)}</p>
        </div>
        <div className="rounded-lg border bg-muted/30 p-3">
          <p className="text-xs font-medium text-muted-foreground">P3 — Final (20%)</p>
          <p className="text-base font-bold tabular-nums text-foreground sm:text-lg">{formatCurrency(stats.p3Total)}</p>
        </div>
      </div>

      {/* GST / Tax number */}
      <div className="flex items-end gap-2 p-3 rounded-lg border bg-muted/30">
        <div className="flex-1">
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
            <Receipt className="w-3.5 h-3.5" />
            GST / Tax Number
          </label>
          <input
            type="text"
            value={gstNumber}
            onChange={(e) => setGstNumber(e.target.value)}
            placeholder="e.g. 123456789RT0001"
            className="mt-1 w-full h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
          <p className="text-xs text-muted-foreground mt-1">Included on your billing reports so you can invoice the office externally.</p>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-9 shrink-0"
          disabled={savingGst || (gstNumber.trim() === (user?.gst_number || ''))}
          onClick={handleSaveGst}
        >
          {savingGst ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Save'}
        </Button>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard
          label="This Month"
          value={`$${formatCurrency(stats.monthCommission)}`}
          sub={`${stats.monthSoldCount} sold`}
          color="bg-emerald-50 text-emerald-800"
          icon={DollarSign}
        />
        <StatCard
          label={`${CURRENT_YEAR} Commission`}
          value={`$${formatCurrency(stats.yearCommission)}`}
          sub={`${stats.yearSoldCount} sold`}
          color="bg-blue-50 text-blue-800"
          icon={TrendingUp}
        />
        <StatCard
          label={`${CURRENT_YEAR} Revenue`}
          value={`$${formatCurrency(stats.yearRevenue)}`}
          sub="Total sold value"
          color="bg-amber-50 text-amber-800"
          icon={FileText}
        />
        <StatCard
          label="Commission Owed"
          value={`$${formatCurrency(stats.owedTotal)}`}
          sub="Verified, not yet billed"
          color="bg-purple-50 text-purple-800"
          icon={Award}
        />
      </div>

      {/* Sold Jobs with billable commissions */}
      {stats.jobs.length > 0 && (
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Sold Jobs & Billable Commissions
            </p>
            {billableItems.length > 0 && (
              <div className="flex items-center gap-2 text-xs">
                <button onClick={selectAll} className="text-primary hover:underline font-medium">Select All</button>
                <span className="text-muted-foreground">·</span>
                <button onClick={clearAll} className="text-muted-foreground hover:underline">Clear</button>
              </div>
            )}
          </div>

          {billableItems.length > 0 && (
            <div className="mb-3 flex flex-col gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <FileSpreadsheet className="w-4 h-4 text-primary" />
                <span className="font-medium">
                  {selectedItems.length > 0 ? `${selectedItems.length} selected` : `${billableItems.length} billable`}
                </span>
                <span className="text-muted-foreground">· Total {formatCurrency(selectedItems.length > 0 ? selectedTotal : billableItems.reduce((s, i) => s + i.commission, 0))}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  disabled={isBulkUploading || downloading}
                  onClick={openBulkUpload}
                >
                  {isBulkUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  Upload Invoice
                </Button>
                <Button
                  size="sm"
                  className="gap-1.5"
                  disabled={downloading || isBulkUploading}
                  onClick={handleDownloadReport}
                >
                  {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  Download Billable Report
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-3">
            {stats.jobs.map(q => (
              <JobBillingCard
                key={q.id}
                quote={q}
                report={q.report}
                onOpen={() => navigate(`/quote/${q.id}`)}
                selected={selected}
                onToggleSelect={toggleSelect}
              />
            ))}
          </div>
        </div>
      )}

      {stats.jobs.length === 0 && (
        <div className="text-center py-6 text-sm text-muted-foreground">
          No sold quotes yet — your commissions will appear here once you close a deal!
        </div>
      )}
    </Card>
  );
}

function JobBillingCard({ quote, report, onOpen, selected, onToggleSelect }) {
  const SPLIT = { 1: 0.40, 2: 0.40, 3: 0.20 };
  const fullCommission = quote.commissionAmount || 0;
  const totalBilled = PAYMENTS.reduce((s, p) => {
    return s + (report?.[`commission_billed_${p.num}`] ? (report?.[`commission_paid_${p.num}`] || 0) : 0);
  }, 0);
  // Only count commission from verified payment milestones, so the header total
  // matches the actual payments rather than including projected (unverified) amounts.
  const totalCommission = PAYMENTS.reduce((s, p) => {
    const verified = report?.[`payment_${p.num}_verified`];
    return s + (verified ? (report?.[`commission_paid_${p.num}`] || 0) : 0);
  }, 0);
  const billableCount = PAYMENTS.filter(p => report?.[`payment_${p.num}_verified`] && !report?.[`commission_billed_${p.num}`]).length;

  return (
    <div className="rounded-lg border overflow-hidden">
      {/* Job header */}
      <div
        className="flex items-center justify-between gap-2 px-3 py-3 bg-muted/30 cursor-pointer hover:bg-muted/50 transition-colors sm:px-4"
        onClick={onOpen}
      >
        <div className="min-w-0">
          <p className="text-sm font-medium truncate">{quote.customer_name}</p>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>{quote.quote_number}</span>
            <span>{quote.quote_date ? format(new Date(quote.quote_date), 'MMM d, yyyy') : '—'}</span>
            <span>Total {formatCurrency(quote.total)}</span>
            {billableCount > 0 && (
              <span className="text-emerald-700 font-medium">{billableCount} ready to bill</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 ml-2 shrink-0 sm:gap-3">
          <div className="text-right">
            <p className="text-xs text-muted-foreground">Commission</p>
            <p className="text-sm font-semibold text-emerald-700">{formatCurrency(totalCommission)}</p>
          </div>
          <ChevronRight className="w-4 h-4 text-muted-foreground" />
        </div>
      </div>

      {/* Payment rows */}
      <div className="divide-y">
        {PAYMENTS.map(p => {
          const verified = report?.[`payment_${p.num}_verified`];
          const commission = verified
            ? (report?.[`commission_paid_${p.num}`] || 0)
            : fullCommission * SPLIT[p.num];
          const billed = report?.[`commission_billed_${p.num}`];
          const billedDate = report?.[`commission_billed_${p.num}_date`];

          const itemKey = report ? `${report.id}:${p.num}` : '';
          const isSelectable = verified && !billed && report;
          const isSelected = selected?.has(itemKey);

          return (
            <div key={p.num} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4 sm:gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {isSelectable && (
                  <input
                    type="checkbox"
                    checked={!!isSelected}
                    onChange={() => onToggleSelect?.(itemKey)}
                    className="w-4 h-4 rounded border-input accent-primary shrink-0 cursor-pointer"
                  />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium">{p.label}</p>
                    <span className="text-xs text-muted-foreground">{p.pct}</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Commission: <span className="font-medium text-foreground">{formatCurrency(commission)}</span>
                    {!verified && fullCommission > 0 && (
                      <span className="ml-1 text-[10px] text-muted-foreground/70">(projected)</span>
                    )}
                    {verified && report?.[`payment_${p.num}_date`] && (
                      <span className="ml-2">· Verified {format(new Date(report[`payment_${p.num}_date`]), 'MMM d, yyyy')}</span>
                    )}
                  </p>
                </div>
              </div>
              <div className="shrink-0">
                {billed ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Billed{billedDate ? ` ${format(new Date(billedDate), 'MMM d')}` : ''}
                  </span>
                ) : !verified ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-muted text-muted-foreground border">
                    <Lock className="w-3.5 h-3.5" />
                    Awaiting verification
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Ready to bill
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}