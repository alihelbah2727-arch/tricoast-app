import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DollarSign, TrendingUp, FileText, Award, ChevronRight, CheckCircle2, Lock, Loader2, FileSpreadsheet, Download, Receipt, Upload, Info } from 'lucide-react';
import { getCommission, formatCurrency } from '@/lib/quoteUtils';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { useToast } from '@/components/ui/use-toast';
import { exportBillableReportPdf } from '@/lib/exportBillableReportPdf';
import { buildCommissionRollup } from '@/lib/commissionRollup';
import { kpiSoldDate, soldJobRevenue } from '@/lib/kpiDefinitions';
import { paymentShares, paymentCommission, paymentFlag, LATE_RULES } from '@/lib/consultantCommission';

const CURRENT_YEAR = new Date().getFullYear();
const CURRENT_MONTH = new Date().getMonth();

const PAYMENTS = [
  { num: 1, label: 'P1 — Deposit', pct: '40%' },
  { num: 2, label: 'P2 — At Start', pct: '40%' },
  { num: 3, label: 'P3 — Final', pct: '20%' },
];

// One step on the way from the customer's payment to the consultant's pocket.
function Stage({ step, who, help, highlight, done, testid, children }) {
  const ring = highlight ? 'border-amber-400 bg-amber-50 dark:bg-amber-500/10' : done ? 'border-emerald-500/50' : '';
  return (
    <li className={`relative cursor-help rounded-lg border p-3 ${ring}`} title={help} data-testid={testid}>
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${done ? 'bg-emerald-600 text-white' : highlight ? 'bg-amber-400 text-amber-950' : 'bg-muted text-foreground'}`}>{step}</span>
        {who}<Info className="h-3 w-3 opacity-60" aria-hidden="true" />
      </p>
      <div className="mt-2 space-y-0.5">{children}</div>
      {step < 4 && <ChevronRight className="absolute -right-2.5 top-1/2 hidden h-4 w-4 -translate-y-1/2 rounded-full bg-card text-muted-foreground lg:block" aria-hidden="true" />}
    </li>
  );
}

function StageLine({ label, value, big, tone = '' }) {
  return (
    <p className="flex items-baseline justify-between gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={`font-bold tabular-nums ${big ? 'text-lg' : ''} ${tone || 'text-foreground'}`}>${formatCurrency(value)}</span>
    </p>
  );
}

function MoneyBar({ money }) {
  const total = money.billed + money.ready + money.waiting;
  if (!total) return null;
  const pct = (v) => `${(v / total) * 100}%`;
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div className="bg-emerald-600" style={{ width: pct(money.billed) }} />
        <div className="bg-emerald-400" style={{ width: pct(money.ready) }} />
        <div className="bg-slate-300 dark:bg-slate-600" style={{ width: pct(money.waiting) }} />
      </div>
      <div className="mt-1.5 flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-600" />Billed</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-400" />Ready to bill</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-slate-600" />Outstanding</span>
      </div>
    </div>
  );
}

function MoneyMetrics({ money, period }) {
  const max = Math.max(1, ...money.months.map((m) => m.commission));
  return (
    <div className="space-y-3 border-t pt-4" data-testid="my-money-metrics">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Metrics</p>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="grid grid-cols-3 gap-3 lg:col-span-1 lg:grid-cols-1">
          <Metric label="Sold" value={`$${formatCurrency(money.soldValue)}`} sub={period === 'all' ? 'all time' : 'this period'} />
          <Metric label="Average job" value={`$${formatCurrency(money.avgJob)}`} sub={`${money.jobs} job${money.jobs === 1 ? '' : 's'}`} />
          <Metric label="Commission rate" value={`${money.rate.toFixed(1)}%`} sub="of the sold value" />
        </div>
        <div className="rounded-xl border p-4 lg:col-span-2">
          <p className="mb-3 text-sm font-semibold text-foreground">Commission by month sold</p>
          <div className="flex h-40 items-end gap-3">
            {money.months.map((m) => (
              <div key={m.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${m.jobs} job${m.jobs === 1 ? '' : 's'} · $${formatCurrency(m.sold)} sold`}>
                <span className="text-[11px] font-semibold tabular-nums text-foreground">{m.commission ? `$${Math.round(m.commission).toLocaleString('en-CA')}` : ''}</span>
                <div className="flex w-full flex-1 items-end"><div className="w-full rounded-t bg-primary/80" style={{ height: `${(m.commission / max) * 100}%`, minHeight: m.commission ? 4 : 0 }} /></div>
                <span className="text-xs text-muted-foreground">{m.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value, sub }) {
  return (
    <div className="rounded-xl border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-bold tabular-nums text-foreground">{value}</p>
      <p className="text-[11px] text-muted-foreground">{sub}</p>
    </div>
  );
}

function MoneyCard({ label, value, sub, strong }) {
  return (
    <div className={`rounded-xl border p-4 ${strong ? 'border-emerald-400/60 bg-emerald-50 dark:bg-emerald-500/10' : 'bg-card'}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${strong ? 'text-emerald-700 dark:text-emerald-300' : 'text-foreground'}`}>{value}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}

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

// mode 'money' (new UI, the consultant's My money page): one period switch and four figures,
// each with one definition, in place of the tracker's own totals.
export default function CommissionTracker({ mode = 'tracker' }) {
  const isMoney = mode === 'money';
  const [period, setPeriod] = useState('month');
  const [showTax, setShowTax] = useState(false);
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
    queryKey: ['my-quotes-commission', user?.email, mode],
    queryFn: () => base44.entities.Quote.filter({ sales_rep_email: user?.email }, '-quote_date', isMoney ? 2000 : 200),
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
    // quotes with no stored amount yet. Commission is paid on the sold contract
    // only, so add-ons raised against the job never add to it.
    const commissionOf = (q) => {
      const stored = q.commission_amount || 0;
      return stored > 0 ? stored : getCommission(q.total, slabs, customRate, q.subtotal, q.afsDifference || 0, q.renovation_type).amount;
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

  // Each sold document's own commission. An add-on earns its own, invoiced on its own row,
  // the same way finance's Consultant Invoices screen works it out.
  const isSoldDoc = (q) => (q.status === 'Sold' || q.status === 'Sold Paid in Full') && q.is_deleted !== true && q.is_active !== false;
  const docTotalById = useMemo(() => {
    const m = {};
    stats.jobs.forEach((j) => {
      m[j.id] = j.commissionAmount || 0;
      rollup.addOnsFor(j.id).forEach((a) => { m[a.quote.id] = a.amount; });
    });
    return m;
  }, [stats, rollup]);

  // My money figures. Sold = the app's sold-job rule (not deleted or inactive, add-ons on their job),
  // dated by the day it was marked sold (then the signature date).
  const money = useMemo(() => {
    if (!isMoney) return null;
    const now = new Date();
    const start = period === 'month' ? new Date(now.getFullYear(), now.getMonth(), 1)
      : period === 'quarter' ? new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1)
      : period === 'year' ? new Date(now.getFullYear(), 0, 1)
      : null;
    const live = stats.jobs.filter((q) => q.is_deleted !== true && q.is_active !== false);
    const jobs = live.filter((q) => { if (!start) return true; const d = kpiSoldDate(q); return d && d >= start; });
    // commission_paid_N is what finance has paid out (its "Mark Paid"), not what is owed.
    // The job and its sold add-ons each count their own commission, split per customer payment.
    let paid = 0, awaiting = 0, ready = 0, waiting = 0, late = 0, check = 0;
    for (const q of jobs) {
      const docs = [q, ...rollup.addOnsFor(q.id).map((a) => a.quote).filter(isSoldDoc)];
      for (const d of docs) {
        const r = d.id === q.id ? q.report : reportByQuote[d.id];
        const shares = paymentShares(r, docTotalById[d.id] || 0);
        PAYMENTS.forEach((p, i) => {
          const c = paymentCommission(r, p.num, shares[i]);
          paid += c.paid; awaiting += c.awaiting; ready += c.ready; waiting += c.waiting;
          // An add-on with no start date of its own follows the main job's.
          const flag = c.waiting ? paymentFlag(d, p.num, now, q.job_start_date) : null;
          if (flag === 'late') late += c.waiting; else if (flag === 'check') check += c.waiting;
        });
      }
    }
    const earned = paid + awaiting + ready + waiting;
    // Metrics: the last six months, by the month each job was marked sold.
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
      return { key: `${d.getFullYear()}-${d.getMonth()}`, label: format(d, 'MMM'), sold: 0, commission: 0, jobs: 0 };
    });
    for (const q of live) {
      const d = kpiSoldDate(q); if (!d) continue;
      const mth = months.find((x) => x.key === `${d.getFullYear()}-${d.getMonth()}`); if (!mth) continue;
      mth.sold += soldJobRevenue(q); mth.commission += q.commissionAmount || 0; mth.jobs += 1;
    }
    const soldValue = jobs.reduce((n, q) => n + soldJobRevenue(q), 0);
    return {
      jobList: jobs, jobs: jobs.length, soldValue, earned, paid, awaiting, ready, waiting, late, check, notDue: waiting - late - check, months,
      avgJob: jobs.length ? soldValue / jobs.length : 0,
      rate: soldValue ? (earned / soldValue) * 100 : 0,
    };
  }, [isMoney, period, stats, rollup, reportByQuote, docTotalById]);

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
        if (!verified || billed) return;
        if (!isMoney) { items.push(buildItem(q, report, p.num)); return; }
        // Commission page: a payment finance already paid out is not billable, and the amount
        // shown is the commission owed for it (commission_paid_N is 0 until finance pays).
        if (Number(report[`commission_paid_${p.num}`]) > 0) return;
        items.push({ ...buildItem(q, report, p.num), commission: paymentShares(report, docTotalById[q.id] || 0)[p.num - 1] });
      });
    });
    return items;
  }, [stats.billableJobs, isMoney, docTotalById]);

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

  // ── New UI: the consultant's Commission page ──
  if (isMoney) {
    const readyTotal = billableItems.reduce((n, i) => n + (i.commission || 0), 0);
    const periodWord = { month: 'this month', quarter: 'this quarter', year: 'this year', all: 'all time' }[period];
    const maxMonth = Math.max(1, ...money.months.map((m) => m.commission));
    const STATE = {
      paid: { text: 'paid', tone: 'font-semibold text-emerald-700 dark:text-emerald-400' },
      billed: { text: 'awaiting payout', tone: 'text-sky-700 dark:text-sky-300' },
      ready: { text: 'ready to bill', tone: 'font-semibold text-amber-700 dark:text-amber-300' },
      waiting: { text: 'not due yet', tone: 'text-muted-foreground' },
      late: { text: 'late', tone: 'font-semibold text-rose-600 dark:text-rose-400' },
      check: { text: 'check job', tone: 'font-semibold text-amber-700 dark:text-amber-300', title: 'The job started over 3 months ago (or was sold over 4 months ago with no start date) and this payment is still open. It was probably not closed properly: check with finance or the project manager.' },
    };
    const stateOf = (q, num) => {
      const shares = paymentShares(q.report, docTotalById[q.id] || 0);
      const c = paymentCommission(q.report, num, shares[num - 1]);
      if (c.state === 'paid' && Math.abs(c.differs) >= 1) {
        return { ...STATE.paid, text: 'paid *', title: `Finance paid $${formatCurrency(c.paid)}; the expected share was $${formatCurrency(c.share)}` };
      }
      const flag = c.state === 'waiting' ? paymentFlag(q, num) : null;
      if (flag) return STATE[flag];
      return STATE[c.state];
    };

    return (
      <div className="space-y-6" data-testid="my-money-summary">
        <input type="file" ref={fileInputRef} className="hidden" accept="application/pdf,image/png,image/jpeg,image/jpg,image/webp"
          onChange={(e) => { const file = e.target.files?.[0]; if (file) handleUploadInvoice(file); e.target.value = ''; }} />

        {/* Period + headline */}
        <section className="rounded-xl border bg-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              <span className="text-3xl font-bold tabular-nums text-foreground">${formatCurrency(money.earned)}</span>
              <span className="ml-2">commission on <b className="text-foreground">{money.jobs}</b> job{money.jobs === 1 ? '' : 's'} sold {periodWord}</span>
            </p>
            <div className="flex rounded-lg border p-0.5" role="tablist" aria-label="Period">
              {[['month', 'This month'], ['quarter', 'Quarter'], ['year', 'Year'], ['all', 'All time']].map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={period === id} onClick={() => setPeriod(id)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold ${period === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>{label}</button>
              ))}
            </div>
          </div>
          {/* How commission reaches the consultant: each part moves left to right through four steps. */}
          <p className="mt-4 text-xs text-muted-foreground">
            How it gets to you: each customer payment (40% deposit, 40% at start, 20% final) moves your share through these steps, 1 to 4.
          </p>
          <ol className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4" data-testid="commission-parts">
            <Stage step={1} who="With the customer" testid="stage-customer"
              help={`Commission on customer payments that haven't come in yet. The app stores no due dates and no completion date, so these are rules of thumb. Late: the deposit ${LATE_RULES.depositDays} days after signing, the start payment once the job start date has passed. The final payment is never called late, because the app can't tell the job is finished. Check job: the job started over ${Math.round(LATE_RULES.checkDaysAfterStart / 30)} months ago (or was sold over ${Math.round(LATE_RULES.checkDaysAfterSaleNoStart / 30)} months ago with no start date) and payments are still open, so it was probably not closed properly.`}>
              <StageLine label="Not due yet" value={money.notDue} />
              <StageLine label="Late" value={money.late} tone={money.late > 0.5 ? 'text-rose-600 dark:text-rose-400' : ''} />
              <StageLine label="Check job" value={money.check} tone={money.check > 0.5 ? 'text-amber-700 dark:text-amber-300' : ''} />
            </Stage>
            <Stage step={2} who="Your turn" highlight={money.ready > 0.5} testid="stage-you"
              help="The customer paid and finance verified it, so your share is owed to you. Bill it: tick the payments below and send your invoice or the billable report. Billing is open all of the week before a pay week, and on the Monday of the pay week.">
              <StageLine label="Ready to bill" value={money.ready} big />
              <p className="text-xs text-muted-foreground">{money.ready > 0.5 ? 'Bill it below ↓' : 'Nothing to bill'}</p>
            </Stage>
            <Stage step={3} who="With finance" testid="stage-finance"
              help="You billed these, and finance hasn't marked them paid yet. If one is still here after a pay week, ask finance.">
              <StageLine label="Billed, awaiting payout" value={money.awaiting} big />
              <p className="text-xs text-muted-foreground">Finance pays on pay week</p>
            </Stage>
            <Stage step={4} who="Paid to you" done testid="stage-paid"
              help="Commission finance has paid you, at the amount finance recorded. Nothing more to do on these.">
              <StageLine label="Paid out" value={money.paid} big />
              <p className="text-xs text-muted-foreground">Done</p>
            </Stage>
          </ol>
        </section>

        {/* Ready to bill: everything verified and not billed, on any job */}
        <section className="rounded-xl border border-emerald-400/50 bg-card" data-testid="ready-to-bill">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
            <h2 className="flex cursor-help items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-foreground" title="The customer's payment is in and finance has verified it, so your share of that payment is now owed to you. You haven't billed it yet and it hasn't been paid out. Tick the payments below and send your invoice or the billable report. Billing is open all of the week before a pay week, and on the Monday of the pay week.">Ready to bill <Info className="h-3.5 w-3.5 opacity-60" aria-hidden="true" /><span className="font-normal normal-case tracking-normal text-muted-foreground">· all your jobs</span></h2>
            <span className="text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-300">${formatCurrency(readyTotal)}</span>
          </header>
          {billableItems.length === 0 ? (
            <p className="px-5 py-6 text-center text-sm text-muted-foreground">Nothing to bill right now. A payment appears here once finance verifies the customer's payment, and leaves once you bill it or finance pays it out.</p>
          ) : (
            <ul className="max-h-80 divide-y overflow-y-auto">
              {billableItems.map((i) => {
                return (
                  <li key={i.key} className="flex flex-wrap items-center gap-3 px-5 py-2.5">
                    <input type="checkbox" checked={selected.has(i.key)} onChange={() => toggleSelect(i.key)} className="h-4 w-4 shrink-0 cursor-pointer accent-primary" aria-label={`Select ${i.customerName} ${i.paymentLabel}`} />
                    <span className="min-w-[160px] text-sm font-semibold text-foreground">{i.customerName}</span>
                    <span className="text-xs text-muted-foreground">{i.paymentLabel}{i.verifiedDate ? ` · verified ${format(new Date(i.verifiedDate), 'MMM d')}` : ''}</span>
                    <span className="ml-auto text-sm font-bold tabular-nums text-foreground" title={`Your commission on this customer payment, about ${{ 1: '40%', 2: '40%', 3: '20%' }[i.paymentNum]} of the job's commission. Job total $${formatCurrency(i.jobTotal)}.`}>${formatCurrency(i.commission)}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <footer className="flex flex-wrap items-center gap-2 border-t px-5 py-3">
            {billableItems.length > 0 && (
              <span className="text-xs text-muted-foreground">
                {selectedItems.length > 0 ? `${selectedItems.length} selected · $${formatCurrency(selectedTotal)}` : `${billableItems.length} payment${billableItems.length === 1 ? '' : 's'}`}
                {' · '}<button type="button" className="font-semibold text-primary hover:underline" onClick={selectedItems.length ? clearAll : selectAll}>{selectedItems.length ? 'Clear' : 'Select all'}</button>
              </span>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" className="h-8 gap-1 text-xs" onClick={() => setShowTax((v) => !v)} title="Your GST / tax number, printed on your billing reports">
                <Receipt className="h-3.5 w-3.5" /> Tax number{user?.gst_number ? '' : ' (not set)'}
              </Button>
              <Button variant="outline" size="sm" className="h-8 gap-1 text-xs" onClick={openBulkUpload} disabled={isBulkUploading || billableItems.length === 0}>
                {isBulkUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} Upload invoice
              </Button>
              <Button size="sm" className="h-8 gap-1 text-xs" onClick={handleDownloadReport} disabled={downloading || billableItems.length === 0}>
                {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Download billable report
              </Button>
            </div>
            {showTax && (
              <div className="flex w-full items-center gap-2 pt-2">
                <input type="text" value={gstNumber} onChange={(e) => setGstNumber(e.target.value)} placeholder="GST / tax number, e.g. 123456789RT0001"
                  className="h-8 flex-1 rounded-md border border-input bg-transparent px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
                <Button size="sm" variant="outline" className="h-8 text-xs" disabled={savingGst || gstNumber.trim() === (user?.gst_number || '')} onClick={handleSaveGst}>
                  {savingGst ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Save'}
                </Button>
              </div>
            )}
          </footer>
        </section>

        {/* Your jobs: one row per job, the three payments side by side */}
        <section className="rounded-xl border bg-card" data-testid="money-jobs">
          <header className="flex items-center justify-between border-b px-5 py-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">Your jobs</h2>
            <span className="text-xs text-muted-foreground">{money.jobList.length} sold {periodWord} · <b>paid *</b> = finance paid a different amount from the expected share (point at it for both)</span>
          </header>
          {money.jobList.length === 0 ? (
            <p className="px-5 py-6 text-center text-sm text-muted-foreground">No jobs sold {periodWord}.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <th className="px-5 py-2">Customer</th><th className="px-3 py-2">Sold</th>
                    <th className="px-3 py-2 text-right">Job value</th><th className="px-3 py-2 text-right">Commission</th>
                    <th className="px-3 py-2">P1 40%</th><th className="px-3 py-2">P2 40%</th><th className="px-3 py-2">P3 20%</th>
                  </tr>
                </thead>
                <tbody>
                  {money.jobList.map((q) => {
                    const d = kpiSoldDate(q);
                    return (
                      <tr key={q.id} className="cursor-pointer border-b last:border-0 hover:bg-muted/40" onClick={() => navigate(`/quote/${q.id}`)}>
                        <td className="px-5 py-2.5"><p className="font-semibold text-foreground">{q.customer_name}</p><p className="text-xs text-muted-foreground">{q.quote_number}{q.addOnCount ? ` · +${q.addOnCount} add-on${q.addOnCount === 1 ? '' : 's'}` : ''}</p></td>
                        <td className="px-3 py-2.5 text-muted-foreground">{d ? format(d, 'MMM d') : '—'}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">${formatCurrency(soldJobRevenue(q))}</td>
                        <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-foreground">${formatCurrency(q.commissionAmount || 0)}</td>
                        {[1, 2, 3].map((n) => { const st = stateOf(q, n); return <td key={n} className={`px-3 py-2.5 text-xs ${st.tone}`} title={st.title}>{st.text}</td>; })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* How you're doing: commission only, for the period above */}
        <section className="rounded-xl border bg-card p-5" data-testid="my-money-metrics">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-foreground">How you're doing <span className="font-normal normal-case tracking-normal text-muted-foreground">· {periodWord}</span></h2>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="grid grid-cols-3 gap-3 lg:grid-cols-1">
              <Metric label="Commission rate" value={`${money.rate.toFixed(1)}%`} sub="of what you sold" />
              <Metric label="Average commission per job" value={`$${formatCurrency(money.jobs ? money.earned / money.jobs : 0)}`} sub={`${money.jobs} job${money.jobs === 1 ? '' : 's'}`} />
              <Metric label="Jobs sold" value={money.jobs} sub={periodWord} />
            </div>
            <div className="rounded-xl border p-4 lg:col-span-2">
              <p className="mb-3 text-sm font-semibold text-foreground">Commission by month sold <span className="font-normal text-muted-foreground">· last 6 months</span></p>
              <div className="flex h-40 items-end gap-3">
                {money.months.map((m) => (
                  <div key={m.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${m.jobs} job${m.jobs === 1 ? '' : 's'}`}>
                    <span className="text-[11px] font-semibold tabular-nums text-foreground">{m.commission ? `$${Math.round(m.commission).toLocaleString('en-CA')}` : ''}</span>
                    <div className="flex w-full flex-1 items-end"><div className="w-full rounded-t bg-primary/80" style={{ height: `${(m.commission / maxMonth) * 100}%`, minHeight: m.commission ? 4 : 0 }} /></div>
                    <span className="text-xs text-muted-foreground">{m.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <Card className={isMoney ? 'space-y-5 border-0 bg-transparent p-0 shadow-none' : 'space-y-4 p-4 sm:space-y-5 sm:p-5'}>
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
      {isMoney ? (
        <div className="space-y-4" data-testid="my-money-summary">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Commission on the <b className="text-foreground">{money.jobs}</b> job{money.jobs === 1 ? '' : 's'} you sold{period === 'all' ? '' : ' in this period'}.
              Each part is paid as the customer's payments are verified: 40% deposit, 40% at start, 20% final.
            </p>
            <div className="flex rounded-lg border p-0.5" role="tablist" aria-label="Period">
              {[['month', 'This month'], ['quarter', 'This quarter'], ['year', 'This year'], ['all', 'All time']].map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={period === id} onClick={() => setPeriod(id)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold ${period === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>{label}</button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MoneyCard label="Commission on these sales" value={`$${formatCurrency(money.earned)}`} sub="the whole amount, once all payments are in" />
            <MoneyCard label="Billed" value={`$${formatCurrency(money.billed)}`} sub="you have invoiced the office" />
            <MoneyCard label="Ready to bill" value={`$${formatCurrency(money.ready)}`} sub="customer paid; bill it below" strong />
            <MoneyCard label="Outstanding" value={`$${formatCurrency(money.waiting)}`} sub="waiting on the customer's payments" />
          </div>
          {money.unrecorded > 0.5 && (
            <p className="rounded-lg border border-amber-400/60 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200" data-testid="money-unrecorded">
              ${formatCurrency(money.unrecorded)} of "Ready to bill" is an estimate: finance verified those payments but did not record your commission on them. Those rows show $0 below. Ask finance to record the amount before you bill them.
            </p>
          )}
          <MoneyBar money={money} />
        </div>
      ) : (
      <>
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

      </>
      )}

      {isMoney && <MoneyMetrics money={money} period={period} />}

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
      {!isMoney && <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
      </div>}

      {/* Sold Jobs with billable commissions */}
      {stats.jobs.length > 0 && (
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              {isMoney ? `Your jobs, payment by payment (${money.jobList.length})` : 'Sold Jobs & Billable Commissions'}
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
                  {selectedItems.length > 0 ? `${selectedItems.length} selected` : (isMoney ? `${billableItems.length} payments ready to bill, across all your jobs` : `${billableItems.length} billable`)}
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
            {(isMoney ? money.jobList : stats.jobs).map(q => (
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
                    {verified && !(commission > 0) && fullCommission > 0 && (
                      <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" title="Finance verified the customer's payment but did not record your commission on it. Ask finance before billing.">
                        not recorded · expected about {formatCurrency(fullCommission * SPLIT[p.num])}
                      </span>
                    )}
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