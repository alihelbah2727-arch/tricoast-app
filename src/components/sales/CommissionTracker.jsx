import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DollarSign, TrendingUp, FileText, Award, ChevronRight, Send, CheckCircle2, Lock, Loader2, FileSpreadsheet, Upload, Receipt } from 'lucide-react';
import { getCommission, formatCurrency } from '@/lib/quoteUtils';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { useToast } from '@/components/ui/use-toast';
import AgreementInKindDialog from '@/components/sales/AgreementInKindDialog';

const CURRENT_YEAR = new Date().getFullYear();
const CURRENT_MONTH = new Date().getMonth();

const PAYMENTS = [
  { num: 1, label: 'P1 — Deposit', pct: '40%' },
  { num: 2, label: 'P2 — At Start', pct: '40%' },
  { num: 3, label: 'P3 — Final', pct: '20%' },
];

function StatCard({ label, value, sub, color, icon: Icon }) {
  return (
    <div className={`rounded-xl p-4 flex items-start gap-3 ${color}`}>
      <div className="p-2 rounded-lg bg-white/60">
        <Icon className="w-4 h-4" />
      </div>
      <div>
        <p className="text-xs font-medium opacity-70">{label}</p>
        <p className="text-lg font-bold">{value}</p>
        {sub && <p className="text-xs opacity-60 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

export default function CommissionTracker() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [billing, setBilling] = useState(null); // `${quoteId}:${num}`
  const [uploading, setUploading] = useState(null); // `${quoteId}:${num}`
  const [selected, setSelected] = useState(new Set()); // Set<`${reportId}:${num}`>
  const [batching, setBatching] = useState(false);
  const [agreementOpen, setAgreementOpen] = useState(false);
  const [gstNumber, setGstNumber] = useState(user?.gst_number || '');
  const [savingGst, setSavingGst] = useState(false);
  const pendingActionRef = React.useRef(null); // function to run after Agreement in Kind is accepted
  const fileInputRef = React.useRef(null);
  const pendingUpload = React.useRef(null); // { report, num }

  // Gates any commission submission behind the "Agreement in Kind" consent prompt.
  const requireAgreement = (action) => {
    pendingActionRef.current = action;
    setAgreementOpen(true);
  };
  const handleAgreementAccept = () => {
    setAgreementOpen(false);
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    if (typeof action === 'function') action();
  };

  // Pay-week billing window: consultants may only bill on/before Monday of a pay week
  const { data: billingWindow } = useQuery({
    queryKey: ['consultant-billing-window'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getConsultantBillingWindow', {});
      return res.data || res;
    },
    staleTime: 60_000,
  });
  const billingClosed = billingWindow?.allowed === false;
  const billingReason = billingWindow?.reason || '';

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
    const m = {};
    reports.forEach(r => {
      const existing = m[r.quote_id];
      if (!existing || new Date(r.updated_date || 0) > new Date(existing.updated_date || 0)) {
        m[r.quote_id] = r;
      }
    });
    return m;
  }, [reports]);

  const customRate = user?.commission_rate || null;

  const stats = useMemo(() => {
    const sold = quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');

    const allTimeCommission = sold.reduce((sum, q) => {
      const { amount } = getCommission(q.total, slabs, customRate, q.subtotal, q.afsDifference || 0);
      return sum + amount;
    }, 0);

    const yearSold = sold.filter(q => {
      if (!q.quote_date) return false;
      return new Date(q.quote_date).getFullYear() === CURRENT_YEAR;
    });
    const yearCommission = yearSold.reduce((sum, q) => {
      const { amount } = getCommission(q.total, slabs, customRate, q.subtotal, q.afsDifference || 0);
      return sum + amount;
    }, 0);
    const yearRevenue = yearSold.reduce((sum, q) => sum + (q.total || 0), 0);

    const monthSold = sold.filter(q => {
      if (!q.quote_date) return false;
      const d = new Date(q.quote_date);
      return d.getFullYear() === CURRENT_YEAR && d.getMonth() === CURRENT_MONTH;
    });
    const monthCommission = monthSold.reduce((sum, q) => {
      const { amount } = getCommission(q.total, slabs, customRate, q.subtotal, q.afsDifference || 0);
      return sum + amount;
    }, 0);

    const jobs = [...sold]
      .sort((a, b) => new Date(b.quote_date) - new Date(a.quote_date))
      .map(q => {
        const { slab, amount } = getCommission(q.total, slabs, customRate, q.subtotal, q.afsDifference || 0);
        return { ...q, commissionAmount: amount, commissionSlab: slab, report: reportByQuote[q.id] };
      });

    return { allTimeCommission, yearCommission, yearRevenue, monthCommission, yearSoldCount: yearSold.length, monthSoldCount: monthSold.length, jobs };
  }, [quotes, slabs, customRate, reportByQuote]);

  const handleBill = async (report, num) => {
    if (!report) return;
    const key = `${report.quote_id}:${num}`;
    setBilling(key);
    try {
      const res = await base44.functions.invoke('sendConsultantInvoice', {
        report_id: report.id,
        payment_num: num,
      });
      const data = res.data || res;
      if (data.error) throw new Error(data.error);
      toast({ title: `Invoice sent for P${num}`, description: 'The office has been notified of your commission request.' });
      queryClient.invalidateQueries({ queryKey: ['my-commission-reports'] });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Could not send invoice', description: e.message });
    } finally {
      setBilling(null);
    }
  };

  const handleUploadClick = (report, num) => {
    if (!report) return;
    pendingUpload.current = { report, num };
    fileInputRef.current?.click();
  };

  const handleFileSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // reset so same file can be picked again
    const ctx = pendingUpload.current;
    pendingUpload.current = null;
    if (!file || !ctx) return;
    const { report, num } = ctx;
    const key = `${report.quote_id}:${num}`;
    setUploading(key);
    try {
      const upRes = await base44.integrations.Core.UploadFile({ file });
      const file_url = upRes?.file_url || upRes?.data?.file_url;
      if (!file_url) throw new Error('File upload failed');
      const res = await base44.functions.invoke('sendConsultantUploadedInvoice', {
        report_id: report.id,
        payment_num: num,
        invoice_file_url: file_url,
      });
      const data = res.data || res;
      if (data.error) throw new Error(data.error);
      toast({ title: `Invoice uploaded for P${num}`, description: 'Your invoice was sent to the office.' });
      queryClient.invalidateQueries({ queryKey: ['my-commission-reports'] });
    } catch (err) {
      toast({ variant: 'destructive', title: 'Upload failed', description: err.message });
    } finally {
      setUploading(null);
    }
  };

  // All billable items across every job: verified, not yet billed
  const billableItems = useMemo(() => {
    const items = [];
    stats.jobs.forEach(q => {
      const report = q.report;
      if (!report) return;
      PAYMENTS.forEach(p => {
        const verified = report[`payment_${p.num}_verified`];
        const billed = report[`commission_billed_${p.num}`];
        if (verified && !billed) {
          items.push({
            key: `${report.id}:${p.num}`,
            reportId: report.id,
            paymentNum: p.num,
            commission: report[`commission_paid_${p.num}`] || 0,
            quoteNumber: q.quote_number,
            customerName: q.customer_name,
          });
        }
      });
    });
    return items;
  }, [stats.jobs]);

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

  const handleBatchBill = async () => {
    if (selectedItems.length === 0) return;
    setBatching(true);
    try {
      const res = await base44.functions.invoke('sendConsultantBatchInvoice', {
        items: selectedItems.map(i => ({ report_id: i.reportId, payment_num: i.paymentNum })),
      });
      const data = res.data || res;
      if (data.error) throw new Error(data.error);
      toast({
        title: `Batch invoice sent — ${data.item_count} item(s)`,
        description: `Total ${formatCurrency(data.grand_total)} — the office has been notified.`,
      });
      setSelected(new Set());
      queryClient.invalidateQueries({ queryKey: ['my-commission-reports'] });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Could not send batch invoice', description: e.message });
    } finally {
      setBatching(false);
    }
  };

  const handleSaveGst = async () => {
    setSavingGst(true);
    try {
      await base44.auth.updateMe({ gst_number: gstNumber.trim() });
      toast({ title: 'GST / Tax number saved', description: 'It will appear on your commission invoices.' });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Could not save', description: e.message });
    } finally {
      setSavingGst(false);
    }
  };

  if (isLoading) return null;

  return (
    <Card className="p-5 space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
        className="hidden"
        onChange={handleFileSelected}
      />
      <div className="flex items-center gap-2">
        <div className="p-2 rounded-lg bg-emerald-100">
          <Award className="w-4 h-4 text-emerald-700" />
        </div>
        <div>
          <h2 className="font-semibold text-base">My Commission Tracker</h2>
          <p className="text-xs text-muted-foreground">Based on Sold & Paid in Full quotes — bill the office for each verified payment</p>
        </div>
        {customRate && (
          <span className="ml-auto text-xs font-medium px-2 py-0.5 rounded-full bg-primary/10 text-primary">
            Custom Rate: {customRate}%
          </span>
        )}
      </div>

      {billingClosed && (
        <div className="flex items-start gap-2 p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-800">
          <Lock className="w-4 h-4 mt-0.5 shrink-0" />
          <p className="text-xs font-medium">{billingReason}</p>
        </div>
      )}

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
          <p className="text-xs text-muted-foreground mt-1">Appears on every commission invoice you submit to the office.</p>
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
          label="All-Time Commission"
          value={`$${formatCurrency(stats.allTimeCommission)}`}
          sub="Lifetime earnings"
          color="bg-purple-50 text-purple-800"
          icon={Award}
        />
      </div>

      {/* Sold Jobs with per-payment billing */}
      {stats.jobs.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Sold Jobs & Billing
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
            <div className="flex items-center justify-between gap-3 mb-3 p-3 rounded-lg border border-primary/30 bg-primary/5">
              <div className="flex items-center gap-2 text-sm">
                <FileSpreadsheet className="w-4 h-4 text-primary" />
                <span className="font-medium">{selectedItems.length} selected</span>
                {selectedItems.length > 0 && (
                  <span className="text-muted-foreground">· Total {formatCurrency(selectedTotal)}</span>
                )}
              </div>
              <Button
                size="sm"
                className="gap-1.5"
                disabled={selectedItems.length === 0 || batching || billingClosed}
                onClick={() => requireAgreement(handleBatchBill)}
              >
                {batching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Submit Batch Invoice
              </Button>
            </div>
          )}

          <div className="space-y-3">
            {stats.jobs.map(q => (
              <JobBillingCard
                key={q.id}
                quote={q}
                report={q.report}
                billing={billing}
                uploading={uploading}
                onBill={(report, num) => requireAgreement(() => handleBill(report, num))}
                onUpload={(report, num) => requireAgreement(() => handleUploadClick(report, num))}
                onOpen={() => navigate(`/quote/${q.id}`)}
                selected={selected}
                onToggleSelect={toggleSelect}
                billingClosed={billingClosed}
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

      <AgreementInKindDialog
        open={agreementOpen}
        onOpenChange={setAgreementOpen}
        onAgree={handleAgreementAccept}
        defaultName={user?.full_name || user?.email || ''}
      />
    </Card>
  );
}

function JobBillingCard({ quote, report, billing, uploading, onBill, onUpload, onOpen, selected, onToggleSelect, billingClosed }) {
  const totalBilled = PAYMENTS.reduce((s, p) => {
    return s + (report?.[`commission_billed_${p.num}`] ? (report?.[`commission_paid_${p.num}`] || 0) : 0);
  }, 0);
  const totalCommission = PAYMENTS.reduce((s, p) => s + (report?.[`commission_paid_${p.num}`] || 0), 0) || quote.commissionAmount || 0;

  return (
    <div className="rounded-lg border overflow-hidden">
      {/* Job header */}
      <div
        className="flex items-center justify-between px-4 py-3 bg-muted/30 cursor-pointer hover:bg-muted/50 transition-colors"
        onClick={onOpen}
      >
        <div className="min-w-0">
          <p className="text-sm font-medium truncate">{quote.customer_name}</p>
          <p className="text-xs text-muted-foreground">
            {quote.quote_number} · {quote.quote_date ? format(new Date(quote.quote_date), 'MMM d, yyyy') : '—'}
            <span className="ml-2">· Total {formatCurrency(quote.total)}</span>
          </p>
        </div>
        <div className="flex items-center gap-3 ml-3 shrink-0">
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
          const commission = report?.[`commission_paid_${p.num}`] || 0;
          const verified = report?.[`payment_${p.num}_verified`];
          const billed = report?.[`commission_billed_${p.num}`];
          const billedDate = report?.[`commission_billed_${p.num}_date`];
          const key = `${quote.id}:${p.num}`;
          const isBilling = billing === key;
          const isUploading = uploading === key;

          const itemKey = report ? `${report.id}:${p.num}` : '';
          const isSelectable = verified && !billed && report;
          const isSelected = selected?.has(itemKey);

          return (
            <div key={p.num} className="flex items-center justify-between px-4 py-2.5 gap-3">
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
                ) : billingClosed ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                    <Lock className="w-3.5 h-3.5" />
                    Billing closed
                  </span>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs gap-1.5 text-primary border-primary/40 hover:bg-primary/10"
                      disabled={isBilling || isUploading}
                      onClick={() => onBill(report, p.num)}
                    >
                      {isBilling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                      Bill Office
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 px-2 text-xs gap-1.5"
                      disabled={isBilling || isUploading}
                      onClick={() => onUpload(report, p.num)}
                      title="Upload your own invoice"
                    >
                      {isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      Upload
                    </Button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}