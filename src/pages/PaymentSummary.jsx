import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCurrency } from '@/lib/quoteUtils';
import { DollarSign, AlertTriangle, CheckCircle2, Clock, Search, ShieldCheck, BadgeCheck, CreditCard, Lock, Wallet, XCircle } from 'lucide-react';
import PaymentAgingBreakdown from '@/components/finance/PaymentAgingBreakdown';
import { differenceInDays } from 'date-fns';
import { toast } from 'sonner';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';

function StatusBadge({ received, outstanding, credit }) {
  if (credit > 0) return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-violet-50 text-violet-700 border border-violet-200">Credit Owed</span>;
  if (outstanding <= 0) return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Paid in Full</span>;
  if (received > 0) return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">Partial</span>;
  return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">Unpaid</span>;
}

export default function PaymentSummary() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('payments');
  const [cardSearch, setCardSearch] = useState('');
  const [markingPaidId, setMarkingPaidId] = useState(null);
  const [markingConsultantPaidId, setMarkingConsultantPaidId] = useState(null);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterRep, setFilterRep] = useState('all');
  const [filterAging, setFilterAging] = useState(null);
  const [filterConsultantPaid, setFilterConsultantPaid] = useState('all');

  const { data: vaultEntries = [], isLoading: loadingVault } = useQuery({
    queryKey: ['card-vault'],
    queryFn: () => base44.entities.CustomerCardVault.list('-created_date', 500),
    enabled: activeTab === 'cards',
  });

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['payment-summary-quotes'],
    queryFn: () => base44.entities.Quote.list('-created_date', 1000),
  });

  const { data: reports = [], isLoading: loadingReports } = useQuery({
    queryKey: ['payment-summary-reports'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 1000),
  });

  // Add-on quotes (renovation_type === 'AFS Add-on') keyed by parent_quote_id
  const addonQuoteMap = useMemo(() => {
    const map = {};
    quotes.forEach(q => {
      if (q.renovation_type === 'AFS Add-on' && q.parent_quote_id) {
        if (!map[q.parent_quote_id]) map[q.parent_quote_id] = [];
        map[q.parent_quote_id].push(q);
      }
    });
    return map;
  }, [quotes]);

  const reportMap = useMemo(() => {
    const map = {};
    reports.forEach(r => { map[r.quote_id] = r; });
    return map;
  }, [reports]);

  const handleToggleVerified = async (reportId, field, currentValue) => {
    if (!reportId) return;
    const newValue = !currentValue;
    await base44.entities.QuoteReport.update(reportId, { [field]: newValue });
    
    // Send payment verification email when P1 is verified
    if (field === 'payment_1_verified' && newValue === true) {
      try {
        const quoteReport = await base44.entities.QuoteReport.get(reportId);
        if (quoteReport?.quote_id) {
          await base44.functions.invoke('sendPaymentVerificationEmail', {
            quote_id: quoteReport.quote_id,
            quote_report_id: reportId
          });
          toast.success('Payment verified and email sent to customer');
        } else {
          toast.success('Payment verified');
        }
      } catch (error) {
        console.error('Failed to send verification email:', error);
        toast.success('Payment verified');
      }
    } else {
      toast.success(!currentValue ? 'Payment verified' : 'Verification removed');
    }
    
    queryClient.invalidateQueries({ queryKey: ['payment-summary-reports'] });
  };

  const handleMarkPaidInFull = async (row, e) => {
    e.stopPropagation();
    setMarkingPaidId(row.id);
    await base44.entities.Quote.update(row.id, { status: 'Sold Paid in Full' });
    queryClient.invalidateQueries({ queryKey: ['payment-summary-quotes'] });
    toast.success('Marked as Paid in Full');
    setMarkingPaidId(null);
  };

  const handleToggleConsultantPaid = async (row, e) => {
    e.stopPropagation();
    setMarkingConsultantPaidId(row.id);
    const newVal = !row.consultantPaid;
    await base44.entities.Quote.update(row.id, {
      consultant_paid: newVal,
      consultant_paid_date: newVal ? new Date().toISOString().split('T')[0] : null,
      consultant_paid_by: newVal ? user?.email : null,
    });
    queryClient.invalidateQueries({ queryKey: ['payment-summary-quotes'] });
    toast.success(newVal ? 'Consultant marked as paid' : 'Consultant payout removed');
    setMarkingConsultantPaidId(null);
  };

  const handleUpdateDate = async (row, field, value) => {
    if (!row.reportId) {
      // Create a new report record if one doesn't exist yet
      const newReport = await base44.entities.QuoteReport.create({ quote_id: row.id, [field]: value || null });
      queryClient.invalidateQueries({ queryKey: ['payment-summary-reports'] });
      toast.success(value ? 'Payment date saved' : 'Payment date cleared');
      return;
    }
    await base44.entities.QuoteReport.update(row.reportId, { [field]: value || null });
    queryClient.invalidateQueries({ queryKey: ['payment-summary-reports'] });
    toast.success(value ? 'Payment date saved' : 'Payment date cleared');
  };

  const rows = useMemo(() => {
    const soldQuotes = quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
    return soldQuotes.map(q => {
      const r = reportMap[q.id] || {};
      const p1 = r.payment_1_amount || 0;
      const p2 = r.payment_2_amount || 0;
      const p3 = r.payment_3_amount || 0;
      const collected = (r.payment_1_date ? p1 : 0) + (r.payment_2_date ? p2 : 0) + (r.payment_3_date ? p3 : 0);
      const pending = (!r.payment_1_date && p1 > 0 ? p1 : 0) + (!r.payment_2_date && p2 > 0 ? p2 : 0) + (!r.payment_3_date && p3 > 0 ? p3 : 0);
      const totalDefined = p1 + p2 + p3;
      // All installments collected = every defined payment has a date
      const allInstallmentsPaid = totalDefined > 0 &&
        (!p1 || r.payment_1_date) && (!p2 || r.payment_2_date) && (!p3 || r.payment_3_date);
      const outstanding = allInstallmentsPaid ? 0 : (q.total || 0) - collected;
      return {
        id: q.id,
        quoteNumber: q.quote_number,
        customerName: q.customer_name,
        salesRepName: q.sales_rep_name || '—',
        renovationType: q.renovation_type || '—',
        status: q.status,
        total: q.total || 0,
        consultantPaid: q.consultant_paid || false,
        consultantPaidDate: q.consultant_paid_date || null,
        consultantPaidBy: q.consultant_paid_by || null,
        commissionAmount: q.commission_amount || 0,
        reportId: r.id,
        p1, p2, p3,
        p1Date: r.payment_1_date,
        p2Date: r.payment_2_date,
        p3Date: r.payment_3_date,
        p1Verified: r.payment_1_verified || false,
        p1EmailSent: r.payment_1_email_sent || false,
        p1EmailSentAt: r.payment_1_email_sent_at,
        p2Verified: r.payment_2_verified || false,
        p3Verified: r.payment_3_verified || false,
        addonQuotes: addonQuoteMap[q.id] || [],
        addonTotal: (addonQuoteMap[q.id] || []).reduce((s, a) => s + (a.total || 0), 0),
        addonPaymentDate: r.addon_payment_date || null,
        addonPaymentVerified: r.addon_payment_verified || false,
        collected,
        pending,
        outstanding,
        totalDefined,
        credit: collected > (q.total || 0) ? collected - (q.total || 0) : 0,
        paymentStatus: collected > (q.total || 0) ? 'credit' : allInstallmentsPaid || outstanding <= 0 ? 'paid' : collected > 0 ? 'partial' : 'unpaid',
        agingBucket: (() => {
          // Only applies to projects with outstanding balance
          if (outstanding <= 0) return 'current';
          // Find the oldest unpaid installment date anchor: use quote_date as proxy
          const soldDate = q.quote_date ? new Date(q.quote_date) : null;
          if (!soldDate) return 'current';
          const days = differenceInDays(new Date(), soldDate);
          if (days <= 30) return 'current';
          if (days <= 60) return '1-30';
          if (days <= 90) return '31-60';
          return '60+';
        })(),
      };
    });
  }, [quotes, reportMap, addonQuoteMap]);

  const allReps = useMemo(() => [...new Set(rows.map(r => r.salesRepName).filter(n => n !== '—'))].sort(), [rows]);

  const filtered = useMemo(() => {
    return rows.filter(r => {
      if (filterStatus !== 'all' && r.paymentStatus !== filterStatus) return false;
      if (filterRep !== 'all' && r.salesRepName !== filterRep) return false;
      if (filterAging && r.agingBucket !== filterAging) return false;
      if (filterConsultantPaid === 'unpaid' && r.consultantPaid) return false;
      if (filterConsultantPaid === 'paid' && !r.consultantPaid) return false;
      if (search) {
        const s = search.toLowerCase();
        if (!r.customerName?.toLowerCase().includes(s) && !r.quoteNumber?.toLowerCase().includes(s) && !r.salesRepName?.toLowerCase().includes(s)) return false;
      }
      return true;
    });
  }, [rows, filterStatus, filterRep, filterAging, filterConsultantPaid, search]);

  const kpis = useMemo(() => {
    const totalProjected = filtered.reduce((s, r) => s + r.total, 0);
    const totalCollected = filtered.reduce((s, r) => s + r.collected, 0);
    const totalOutstanding = filtered.reduce((s, r) => s + Math.max(r.outstanding, 0), 0);
    const paid = filtered.filter(r => r.paymentStatus === 'paid').length;
    const partial = filtered.filter(r => r.paymentStatus === 'partial').length;
    const unpaid = filtered.filter(r => r.paymentStatus === 'unpaid').length;
    const collectionRate = totalProjected > 0 ? ((totalCollected / totalProjected) * 100).toFixed(1) : '0.0';
    return { totalProjected, totalCollected, totalOutstanding, paid, partial, unpaid, collectionRate };
  }, [filtered]);

  // Chart data: collected vs outstanding by rep
  const chartData = useMemo(() => {
    const map = {};
    filtered.forEach(r => {
      const rep = r.salesRepName;
      if (!map[rep]) map[rep] = { rep, collected: 0, outstanding: 0 };
      map[rep].collected += r.collected;
      map[rep].outstanding += Math.max(r.outstanding, 0);
    });
    return Object.values(map).sort((a, b) => (b.collected + b.outstanding) - (a.collected + a.outstanding)).slice(0, 10);
  }, [filtered]);

  if (user?.role !== 'admin' && user?.role !== 'finance') {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-4">
        <AlertTriangle className="w-12 h-12 text-muted-foreground" />
        <h2 className="text-lg font-semibold">Admin Access Required</h2>
      </div>
    );
  }

  const isLoading = loadingQuotes || loadingReports;

  const filteredVault = vaultEntries.filter(v => {
    if (!cardSearch) return true;
    const s = cardSearch.toLowerCase();
    return v.customer_name?.toLowerCase().includes(s) || v.quote_number?.toLowerCase().includes(s) || v.cardholder_name?.toLowerCase().includes(s);
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Payment Summary</h1>
          <p className="text-sm text-muted-foreground mt-1">Collected vs. outstanding payments across all active renovation projects</p>
        </div>
        <div className="flex gap-1 bg-muted p-1 rounded-lg">
          <button
            onClick={() => setActiveTab('payments')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${activeTab === 'payments' ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            Payments
          </button>
          <button
            onClick={() => setActiveTab('cards')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center gap-1.5 ${activeTab === 'cards' ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <Lock className="w-3.5 h-3.5" />
            Card Vault
          </button>
        </div>
      </div>

      {/* Card Vault Tab */}
      {activeTab === 'cards' && (
        <div className="space-y-4">
          <Card className="p-4 border-blue-200 bg-blue-50">
            <div className="flex items-center gap-2 text-blue-800 text-sm font-medium">
              <ShieldCheck className="w-4 h-4" />
              Finance & Admin Access Only — Encrypted card references stored via Stripe. No raw card numbers are stored.
            </div>
          </Card>
          <Card className="p-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input placeholder="Search by customer, quote #, or cardholder..." value={cardSearch} onChange={e => setCardSearch(e.target.value)} className="pl-9" />
            </div>
          </Card>
          {loadingVault ? (
            <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
          ) : filteredVault.length === 0 ? (
            <Card className="p-16 text-center">
              <CreditCard className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
              <p className="text-muted-foreground">No card details on file yet.</p>
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Cardholder</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Card</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Expiry</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Submitted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredVault.map(v => (
                      <tr key={v.id} className="border-b last:border-0 hover:bg-muted/20">
                        <td className="px-4 py-3 font-mono font-medium text-primary">{v.quote_number || '—'}</td>
                        <td className="px-4 py-3 font-medium">{v.customer_name || '—'}</td>
                        <td className="px-4 py-3">{v.cardholder_name || '—'}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <CreditCard className="w-4 h-4 text-muted-foreground" />
                            <span className="capitalize font-medium">{v.card_brand || 'Card'}</span>
                            <span className="font-mono text-muted-foreground">•••• {v.card_last4}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{v.card_exp_month}/{v.card_exp_year}</td>
                        <td className="px-4 py-3 text-muted-foreground text-xs">{v.submitted_at ? new Date(v.submitted_at).toLocaleString() : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {activeTab !== 'cards' && <>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Total Project Value</p>
          <p className="text-xl font-bold">{formatCurrency(kpis.totalProjected)}</p>
          <p className="text-xs text-muted-foreground mt-1">{filtered.length} projects</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Collected</p>
          <p className="text-xl font-bold text-emerald-600">{formatCurrency(kpis.totalCollected)}</p>
          <p className="text-xs text-muted-foreground mt-1">{kpis.collectionRate}% collection rate</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Outstanding</p>
          <p className="text-xl font-bold text-amber-600">{formatCurrency(kpis.totalOutstanding)}</p>
          <p className="text-xs text-muted-foreground mt-1">{kpis.partial} partial · {kpis.unpaid} unpaid</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Paid in Full</p>
          <p className="text-xl font-bold text-primary">{kpis.paid}</p>
          <p className="text-xs text-muted-foreground mt-1">of {filtered.length} projects</p>
        </Card>
      </div>

      {/* Aging Breakdown */}
      <PaymentAgingBreakdown rows={rows} activeAging={filterAging} onAgingFilter={setFilterAging} />

      {/* Chart */}
      {chartData.length > 0 && (
        <Card className="p-6">
          <h3 className="text-sm font-semibold mb-4">Collected vs. Outstanding by Sales Rep</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={chartData} layout="vertical" margin={{ left: 8, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="rep" tick={{ fontSize: 11 }} width={100} />
              <Tooltip formatter={v => formatCurrency(v)} />
              <Bar dataKey="collected" name="Collected" fill="#10b981" radius={[0, 0, 0, 0]} stackId="a" />
              <Bar dataKey="outstanding" name="Outstanding" fill="#f59e0b" radius={[0, 4, 4, 0]} stackId="a" />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search by customer, quote #, or rep..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="w-full sm:w-40 h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="paid">Paid in Full</SelectItem>
              <SelectItem value="partial">Partial</SelectItem>
              <SelectItem value="unpaid">Unpaid</SelectItem>
              <SelectItem value="credit">Credit Owed</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterRep} onValueChange={setFilterRep}>
            <SelectTrigger className="w-full sm:w-44 h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Reps</SelectItem>
              {allReps.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filterConsultantPaid} onValueChange={setFilterConsultantPaid}>
            <SelectTrigger className="w-full sm:w-48 h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Consultant Payouts</SelectItem>
              <SelectItem value="unpaid">Consultant Unpaid</SelectItem>
              <SelectItem value="paid">Consultant Paid</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      {/* Table */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-16 text-center">
          <DollarSign className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">No projects match the current filters.</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm" style={{ minWidth: '1620px' }}>
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Sales Rep</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Type</th>
                  <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Project Total</th>
                  <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Collected</th>
                  <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Outstanding</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 min-w-[280px]">Payment Dates</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Verified</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Add-on Payment</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Status</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Consultant Payout</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(row => (
                  <tr
                    key={row.id}
                    className="border-b last:border-0 hover:bg-muted/30 transition-colors cursor-pointer"
                    onClick={() => navigate(`/quote-preview/${row.id}`)}
                  >
                    <td className="px-4 py-3 font-mono font-medium text-primary">{row.quoteNumber}</td>
                    <td className="px-4 py-3 font-medium">{row.customerName}</td>
                    <td className="px-4 py-3 text-muted-foreground">{row.salesRepName}</td>
                    <td className="px-4 py-3 text-muted-foreground">{row.renovationType}</td>
                    <td className="px-4 py-3 text-right font-semibold">{formatCurrency(row.total)}</td>
                    <td className="px-4 py-3 text-right text-emerald-600 font-medium">{formatCurrency(row.collected)}</td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {row.credit > 0 ? (
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="text-violet-600">{formatCurrency(row.credit)} CR</span>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-violet-700 bg-violet-50 border border-violet-200 rounded px-1.5 py-0.5">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            Deduct from final
                          </span>
                        </div>
                      ) : row.outstanding > 0 ? (
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="text-amber-600">{formatCurrency(row.outstanding)}</span>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded px-1.5 py-0.5">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            Take payment now
                          </span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                      <div className="flex flex-col gap-1.5 min-w-[260px]">
                        {[
                          { amount: row.p1, date: row.p1Date, field: 'payment_1_date', label: 'P1 (40%)' },
                          { amount: row.p2, date: row.p2Date, field: 'payment_2_date', label: 'P2 (40%)' },
                          { amount: row.p3, date: row.p3Date, field: 'payment_3_date', label: 'P3 (20%)' },
                        ].map((m, i) => {
                          if (!m.amount) return null;
                          return (
                            <div key={i} className="flex items-center gap-2">
                              <span className={`text-xs font-semibold w-14 shrink-0 ${m.date ? 'text-emerald-600' : 'text-amber-600'}`}>{m.label}</span>
                              <input
                                type="date"
                                value={m.date || ''}
                                onChange={e => handleUpdateDate(row, m.field, e.target.value)}
                                className="h-7 text-xs border border-input rounded px-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                      <div className="flex flex-col gap-1">
                        <div className="flex gap-1">
                          {[
                            { amount: row.p1, verified: row.p1Verified, field: 'payment_1_verified', label: 'P1' },
                            { amount: row.p2, verified: row.p2Verified, field: 'payment_2_verified', label: 'P2' },
                            { amount: row.p3, verified: row.p3Verified, field: 'payment_3_verified', label: 'P3' },
                          ].map((m, i) => {
                            if (!m.amount) return null;
                            return (
                              <button
                                key={i}
                                title={m.verified ? `${m.label} verified — click to remove` : `Click to verify ${m.label}`}
                                onClick={() => handleToggleVerified(row.reportId, m.field, m.verified)}
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-semibold transition-colors ${
                                  m.verified
                                    ? 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                                    : 'bg-muted text-muted-foreground hover:bg-muted/80'
                                }`}
                              >
                                <ShieldCheck className="w-3 h-3" />
                                {m.label}
                              </button>
                            );
                          })}
                        </div>
                        {row.p1EmailSent && (
                          <div className="flex items-center gap-1 text-xs text-emerald-600">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Email sent {row.p1EmailSentAt ? new Date(row.p1EmailSentAt).toLocaleString() : ''}</span>
                          </div>
                        )}
                      </div>
                    </td>
                    {/* Add-on Payment Column */}
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                      {row.addonQuotes.length === 0 ? (
                        <span className="text-muted-foreground text-xs">—</span>
                      ) : (
                        <div className="flex flex-col gap-1.5 min-w-[200px]">
                          <div className="text-xs text-muted-foreground font-medium">
                            {row.addonQuotes.length} add-on · <span className="font-semibold text-foreground">{formatCurrency(row.addonTotal)}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="date"
                              value={row.addonPaymentDate || ''}
                              onChange={e => handleUpdateDate(row, 'addon_payment_date', e.target.value)}
                              className="h-7 text-xs border border-input rounded px-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                            />
                            <button
                              title={row.addonPaymentVerified ? 'Add-on verified — click to remove' : 'Click to verify add-on payment'}
                              onClick={() => handleToggleVerified(row.reportId, 'addon_payment_verified', row.addonPaymentVerified)}
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-semibold transition-colors ${
                                row.addonPaymentVerified
                                  ? 'bg-purple-50 text-purple-700 hover:bg-purple-100'
                                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
                              }`}
                            >
                              <ShieldCheck className="w-3 h-3" />
                              Add-on
                            </button>
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                      <div className="flex items-center gap-2">
                        <StatusBadge received={row.collected} outstanding={row.outstanding} credit={row.credit} />
                        {row.status === 'Sold' && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs gap-1 text-emerald-700 border-emerald-300 hover:bg-emerald-50"
                            disabled={markingPaidId === row.id}
                            onClick={(e) => handleMarkPaidInFull(row, e)}
                          >
                            <BadgeCheck className="w-3.5 h-3.5" />
                            Paid in Full
                          </Button>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                      {row.consultantPaid ? (
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3" /> Paid
                            </span>
                            <button
                              title="Undo consultant paid"
                              onClick={(e) => handleToggleConsultantPaid(row, e)}
                              disabled={markingConsultantPaidId === row.id}
                              className="text-muted-foreground hover:text-destructive transition-colors"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {row.consultantPaidDate && (
                            <span className="text-[10px] text-muted-foreground">{row.consultantPaidDate}</span>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col gap-0.5">
                          {row.commissionAmount > 0 && (
                            <span className="text-xs text-muted-foreground mb-1">{formatCurrency(row.commissionAmount)}</span>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs gap-1 text-purple-700 border-purple-300 hover:bg-purple-50"
                            disabled={markingConsultantPaidId === row.id}
                            onClick={(e) => handleToggleConsultantPaid(row, e)}
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            Mark Paid
                          </Button>
                        </div>
                      )}
                    </td>
                    </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 bg-muted/30">
                  <td colSpan={4} className="px-4 py-3 text-sm font-bold">Totals ({filtered.length} projects)</td>
                  <td className="px-4 py-3 text-right text-sm font-bold">{formatCurrency(kpis.totalProjected)}</td>
                  <td className="px-4 py-3 text-right text-sm font-bold text-emerald-600">{formatCurrency(kpis.totalCollected)}</td>
                  <td className="px-4 py-3 text-right text-sm font-bold text-amber-600">{formatCurrency(kpis.totalOutstanding)}</td>
                  <td colSpan={5} />
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      </>}
    </div>
  );
}