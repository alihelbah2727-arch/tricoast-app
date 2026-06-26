import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose } from '@/components/ui/dialog';
import { formatCurrency } from '@/lib/quoteUtils';
import { differenceInDays, format } from 'date-fns';
import { toast } from 'sonner';
import { buildContractHTML } from '@/lib/contractUtils';
import PaymentAgingBreakdown from '@/components/finance/PaymentAgingBreakdown';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import {
  DollarSign, AlertTriangle, CheckCircle2, Clock, Search, ShieldCheck, BadgeCheck,
  CreditCard, Lock, Wallet, XCircle, FileSignature, Download, User, ExternalLink,
  History, FileText, TrendingUp, Calendar, BellRing, CheckCheck, Link as LinkIcon,
  ShieldAlert
} from 'lucide-react';

const TABS = [
  { key: 'payments', label: 'Payment Summary', icon: DollarSign },
  { key: 'contracts', label: 'Contracts', icon: FileSignature },
  { key: 'alerts', label: 'Reminders', icon: BellRing },
  { key: 'holds', label: 'Payment Holds', icon: ShieldAlert },
  { key: 'cards', label: 'Card Vault', icon: Lock },
];

function StatusBadge({ received, outstanding }) {
  if (outstanding <= 0) return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Paid in Full</span>;
  if (received > 0) return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">Partial</span>;
  return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">Unpaid</span>;
}

export default function FinancialOperations() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isAdmin = user?.role === 'admin' || user?.role === 'finance';

  const [activeTab, setActiveTab] = useState('payments');

  // --- Payment Summary state ---
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterRep, setFilterRep] = useState('all');
  const [filterAging, setFilterAging] = useState(null);
  const [filterConsultantPaid, setFilterConsultantPaid] = useState('all');
  const [markingPaidId, setMarkingPaidId] = useState(null);
  const [markingConsultantPaidId, setMarkingConsultantPaidId] = useState(null);

  // --- Contracts state ---
  const [contractsTab, setContractsTab] = useState('signed');
  const [contractSearch, setContractSearch] = useState('');
  const [renovationFilter, setRenovationFilter] = useState('all');
  const [regionFilter, setRegionFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [viewingLog, setViewingLog] = useState(null);
  const [uploadLogs, setUploadLogs] = useState([]);
  const [unsignedSearch, setUnsignedSearch] = useState('');
  const [unsignedRegionFilter, setUnsignedRegionFilter] = useState('all');
  const [unsignedRepFilter, setUnsignedRepFilter] = useState('all');
  const [unsignedSortBy, setUnsignedSortBy] = useState('days_desc');

  // --- Alerts state ---
  const [alertFilter, setAlertFilter] = useState('All');

  // --- Card Vault state ---
  const [cardSearch, setCardSearch] = useState('');

  // ==================== Queries ====================

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['fin-ops-quotes'],
    queryFn: () => base44.entities.Quote.list('-created_date', 1000),
  });

  const { data: reports = [], isLoading: loadingReports } = useQuery({
    queryKey: ['fin-ops-reports'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 1000),
  });

  const { data: allLogs = [] } = useQuery({
    queryKey: ['fin-ops-contract-logs'],
    queryFn: () => base44.entities.SignedContractUploadLog.list('-uploaded_date', 500),
    enabled: activeTab === 'contracts',
  });

  const { data: notifications = [], isLoading: loadingAlerts } = useQuery({
    queryKey: ['fin-ops-alerts'],
    queryFn: () => base44.entities.Notification.filter({ type: 'scheduling' }, '-created_date', 200),
    enabled: activeTab === 'alerts',
  });

  const { data: vaultEntries = [], isLoading: loadingVault } = useQuery({
    queryKey: ['fin-ops-vault'],
    queryFn: () => base44.entities.CustomerCardVault.list('-created_date', 500),
    enabled: activeTab === 'cards',
  });

  const { data: restrictedInstallers = [] } = useQuery({
    queryKey: ['fin-ops-restricted'],
    queryFn: () => base44.entities.Installer.filter({ is_restricted: true }),
    enabled: activeTab === 'holds',
  });

  const { data: expiredCredentials = [] } = useQuery({
    queryKey: ['fin-ops-expired-creds'],
    queryFn: () => base44.entities.VendorCredential.filter({ status: 'Expired' }),
    enabled: activeTab === 'holds',
  });

  // ==================== Payment Summary Logic ====================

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

  const rows = useMemo(() => {
    return quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full').map(q => {
      const r = reportMap[q.id] || {};
      const p1 = r.payment_1_amount || 0;
      const p2 = r.payment_2_amount || 0;
      const p3 = r.payment_3_amount || 0;
      const collected = (r.payment_1_date ? p1 : 0) + (r.payment_2_date ? p2 : 0) + (r.payment_3_date ? p3 : 0);
      const totalDefined = p1 + p2 + p3;
      const allInstallmentsPaid = totalDefined > 0 && (!p1 || r.payment_1_date) && (!p2 || r.payment_2_date) && (!p3 || r.payment_3_date);
      const outstanding = allInstallmentsPaid ? 0 : (q.total || 0) - collected;
      return {
        id: q.id, quoteNumber: q.quote_number, customerName: q.customer_name,
        salesRepName: q.sales_rep_name || '—', renovationType: q.renovation_type || '—',
        status: q.status, total: q.total || 0,
        consultantPaid: q.consultant_paid || false, consultantPaidDate: q.consultant_paid_date || null,
        consultantPaidBy: q.consultant_paid_by || null, commissionAmount: q.commission_amount || 0,
        reportId: r.id, p1, p2, p3,
        p1Date: r.payment_1_date, p2Date: r.payment_2_date, p3Date: r.payment_3_date,
        p1Verified: r.payment_1_verified || false, p1EmailSent: r.payment_1_email_sent || false,
        p1EmailSentAt: r.payment_1_email_sent_at,
        p2Verified: r.payment_2_verified || false, p3Verified: r.payment_3_verified || false,
        addonQuotes: addonQuoteMap[q.id] || [],
        addonTotal: (addonQuoteMap[q.id] || []).reduce((s, a) => s + (a.total || 0), 0),
        addonPaymentDate: r.addon_payment_date || null, addonPaymentVerified: r.addon_payment_verified || false,
        collected, outstanding, totalDefined,
        paymentStatus: allInstallmentsPaid || outstanding <= 0 ? 'paid' : collected > 0 ? 'partial' : 'unpaid',
        agingBucket: (() => {
          if (outstanding <= 0) return 'current';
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

  const filtered = useMemo(() => rows.filter(r => {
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
  }), [rows, filterStatus, filterRep, filterAging, filterConsultantPaid, search]);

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

  const handleToggleVerified = async (reportId, field, currentValue) => {
    if (!reportId) return;
    const newValue = !currentValue;
    await base44.entities.QuoteReport.update(reportId, { [field]: newValue });
    if (field === 'payment_1_verified' && newValue === true) {
      try {
        const quoteReport = await base44.entities.QuoteReport.get(reportId);
        if (quoteReport?.quote_id) {
          await base44.functions.invoke('sendPaymentVerificationEmail', { quote_id: quoteReport.quote_id, quote_report_id: reportId });
          toast.success('Payment verified and email sent to customer');
        } else toast.success('Payment verified');
      } catch { toast.success('Payment verified'); }
    } else {
      toast.success(!currentValue ? 'Payment verified' : 'Verification removed');
    }
    queryClient.invalidateQueries({ queryKey: ['fin-ops-reports'] });
  };

  const handleMarkPaidInFull = async (row, e) => {
    e.stopPropagation();
    setMarkingPaidId(row.id);
    await base44.entities.Quote.update(row.id, { status: 'Sold Paid in Full' });
    queryClient.invalidateQueries({ queryKey: ['fin-ops-quotes'] });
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
    queryClient.invalidateQueries({ queryKey: ['fin-ops-quotes'] });
    toast.success(newVal ? 'Consultant marked as paid' : 'Consultant payout removed');
    setMarkingConsultantPaidId(null);
  };

  const handleUpdateDate = async (row, field, value) => {
    if (!row.reportId) {
      await base44.entities.QuoteReport.create({ quote_id: row.id, [field]: value || null });
    } else {
      await base44.entities.QuoteReport.update(row.reportId, { [field]: value || null });
    }
    queryClient.invalidateQueries({ queryKey: ['fin-ops-reports'] });
    toast.success(value ? 'Payment date saved' : 'Payment date cleared');
  };

  // ==================== Contracts Logic ====================

  const signedQuotes = useMemo(() => quotes.filter(q => q.customer_signature || q.signed_contract_url), [quotes]);
  const unsignedSoldQuotes = useMemo(() => quotes.filter(q =>
    (q.status === 'Sold' || q.status === 'Sold Paid in Full') && q.is_active !== false && !q.customer_signature && !q.signed_contract_url
  ), [quotes]);

  const renovationTypes = useMemo(() => [...new Set(signedQuotes.map(q => q.renovation_type).filter(Boolean))].sort(), [signedQuotes]);
  const regions = useMemo(() => [...new Set(signedQuotes.map(q => q.region).filter(Boolean))].sort(), [signedQuotes]);

  const filteredSigned = useMemo(() => signedQuotes.filter(q => {
    const matchSearch = !contractSearch || q.customer_name?.toLowerCase().includes(contractSearch.toLowerCase()) || q.quote_number?.toLowerCase().includes(contractSearch.toLowerCase()) || q.sales_rep_name?.toLowerCase().includes(contractSearch.toLowerCase());
    const matchReno = renovationFilter === 'all' || q.renovation_type === renovationFilter;
    const matchRegion = regionFilter === 'all' || q.region === regionFilter;
    const matchDateFrom = !dateFrom || (q.customer_signature_date && q.customer_signature_date >= dateFrom);
    const matchDateTo = !dateTo || (q.customer_signature_date && q.customer_signature_date <= dateTo);
    return matchSearch && matchReno && matchRegion && matchDateFrom && matchDateTo;
  }), [signedQuotes, contractSearch, renovationFilter, regionFilter, dateFrom, dateTo]);

  const unsignedRegions = useMemo(() => [...new Set(unsignedSoldQuotes.map(q => q.region).filter(Boolean))].sort(), [unsignedSoldQuotes]);
  const unsignedReps = useMemo(() => [...new Set(unsignedSoldQuotes.map(q => q.sales_rep_name).filter(Boolean))].sort(), [unsignedSoldQuotes]);

  const getDaysSinceSold = (q) => {
    const dateStr = q.updated_date || q.quote_date;
    if (!dateStr) return null;
    return Math.floor((new Date() - new Date(dateStr)) / (1000 * 60 * 60 * 24));
  };

  const urgencyLevel = (days) => {
    if (days === null) return 'unknown';
    if (days >= 14) return 'critical';
    if (days >= 7) return 'high';
    if (days >= 3) return 'medium';
    return 'low';
  };

  const urgencyConfig = {
    critical: { label: '14+ days', className: 'bg-red-100 text-red-700 border-red-200' },
    high: { label: '7–13 days', className: 'bg-orange-100 text-orange-700 border-orange-200' },
    medium: { label: '3–6 days', className: 'bg-amber-100 text-amber-700 border-amber-200' },
    low: { label: '< 3 days', className: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
    unknown: { label: 'Unknown', className: 'bg-muted text-muted-foreground' },
  };

  const filteredUnsigned = useMemo(() => {
    let list = unsignedSoldQuotes.filter(q => {
      const matchSearch = !unsignedSearch || q.customer_name?.toLowerCase().includes(unsignedSearch.toLowerCase()) || q.quote_number?.toLowerCase().includes(unsignedSearch.toLowerCase()) || q.sales_rep_name?.toLowerCase().includes(unsignedSearch.toLowerCase());
      const matchRegion = unsignedRegionFilter === 'all' || q.region === unsignedRegionFilter;
      const matchRep = unsignedRepFilter === 'all' || q.sales_rep_name === unsignedRepFilter;
      return matchSearch && matchRegion && matchRep;
    });
    if (unsignedSortBy === 'days_desc') list = [...list].sort((a, b) => (getDaysSinceSold(b) || 0) - (getDaysSinceSold(a) || 0));
    else if (unsignedSortBy === 'days_asc') list = [...list].sort((a, b) => (getDaysSinceSold(a) || 0) - (getDaysSinceSold(b) || 0));
    else if (unsignedSortBy === 'total_desc') list = [...list].sort((a, b) => (b.total || 0) - (a.total || 0));
    return list;
  }, [unsignedSoldQuotes, unsignedSearch, unsignedRegionFilter, unsignedRepFilter, unsignedSortBy]);

  const criticalCount = useMemo(() => unsignedSoldQuotes.filter(q => urgencyLevel(getDaysSinceSold(q)) === 'critical').length, [unsignedSoldQuotes]);
  const unsignedTotalValue = useMemo(() => unsignedSoldQuotes.reduce((sum, q) => sum + (q.total || 0), 0), [unsignedSoldQuotes]);
  const bothSigned = (q) => q.customer_signature && q.rep_signature;

  const downloadContract = async (quote) => {
    const [services, materials] = await Promise.all([
      base44.entities.ServiceLineItem.filter({ quote_id: quote.id }),
      base44.entities.MaterialLineItem.filter({ quote_id: quote.id }),
    ]);
    const html = buildContractHTML(quote, services, materials);
    const printWindow = window.open('', '_blank');
    printWindow.document.write(html);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 300);
  };

  const viewUploadLog = (quote) => {
    const quoteLogs = allLogs.filter(log => log.quote_id === quote.id);
    setUploadLogs(quoteLogs.sort((a, b) => new Date(b.uploaded_date) - new Date(a.uploaded_date)));
    setViewingLog(quote);
  };

  // ==================== Alerts Logic ====================

  const markReadMutation = useMutation({
    mutationFn: (id) => base44.entities.Notification.update(id, { read: true }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['fin-ops-alerts'] }),
  });

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      const unread = notifications.filter(n => !n.read);
      await Promise.all(unread.map(n => base44.entities.Notification.update(n.id, { read: true })));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['fin-ops-alerts'] }),
  });

  const filteredAlerts = notifications.filter(n => {
    if (alertFilter === 'Unread') return !n.read;
    if (alertFilter === 'Read') return n.read;
    return true;
  });
  const unreadCount = notifications.filter(n => !n.read).length;

  // ==================== Guard ====================
  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-4">
        <AlertTriangle className="w-12 h-12 text-muted-foreground" />
        <h2 className="text-lg font-semibold">Admin / Finance Access Required</h2>
      </div>
    );
  }

  const totalHolds = restrictedInstallers.length + expiredCredentials.length;
  const filteredVault = vaultEntries.filter(v => {
    if (!cardSearch) return true;
    const s = cardSearch.toLowerCase();
    return v.customer_name?.toLowerCase().includes(s) || v.quote_number?.toLowerCase().includes(s) || v.cardholder_name?.toLowerCase().includes(s);
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold">Financial Operations</h1>
        <p className="text-sm text-muted-foreground mt-1">Payments, contracts, reminders, and compliance — all in one place</p>
      </div>

      {/* Tab Bar */}
      <div className="flex gap-1 bg-muted p-1 rounded-xl overflow-x-auto">
        {TABS.map(({ key, label, icon: Icon }) => {
          const badge = key === 'alerts' && unreadCount > 0 ? unreadCount
            : key === 'contracts' && unsignedSoldQuotes.length > 0 ? unsignedSoldQuotes.length
            : key === 'holds' && totalHolds > 0 ? totalHolds
            : null;
          return (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${activeTab === key ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <Icon className="w-4 h-4" />
              {label}
              {badge && (
                <span className="ml-1 inline-flex items-center justify-center min-w-[18px] h-[18px] rounded-full bg-primary text-primary-foreground text-xs font-bold px-1">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ======================== PAYMENT SUMMARY ======================== */}
      {activeTab === 'payments' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-5"><p className="text-xs text-muted-foreground mb-1">Total Project Value</p><p className="text-xl font-bold">{formatCurrency(kpis.totalProjected)}</p><p className="text-xs text-muted-foreground mt-1">{filtered.length} projects</p></Card>
            <Card className="p-5"><p className="text-xs text-muted-foreground mb-1">Collected</p><p className="text-xl font-bold text-emerald-600">{formatCurrency(kpis.totalCollected)}</p><p className="text-xs text-muted-foreground mt-1">{kpis.collectionRate}% collection rate</p></Card>
            <Card className="p-5"><p className="text-xs text-muted-foreground mb-1">Outstanding</p><p className="text-xl font-bold text-amber-600">{formatCurrency(kpis.totalOutstanding)}</p><p className="text-xs text-muted-foreground mt-1">{kpis.partial} partial · {kpis.unpaid} unpaid</p></Card>
            <Card className="p-5"><p className="text-xs text-muted-foreground mb-1">Paid in Full</p><p className="text-xl font-bold text-primary">{kpis.paid}</p><p className="text-xs text-muted-foreground mt-1">of {filtered.length} projects</p></Card>
          </div>

          <PaymentAgingBreakdown rows={rows} activeAging={filterAging} onAgingFilter={setFilterAging} />

          {chartData.length > 0 && (
            <Card className="p-6">
              <h3 className="text-sm font-semibold mb-4">Collected vs. Outstanding by Sales Rep</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={chartData} layout="vertical" margin={{ left: 8, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="rep" tick={{ fontSize: 11 }} width={100} />
                  <Tooltip formatter={v => formatCurrency(v)} />
                  <Bar dataKey="collected" name="Collected" fill="#10b981" stackId="a" />
                  <Bar dataKey="outstanding" name="Outstanding" fill="#f59e0b" radius={[0, 4, 4, 0]} stackId="a" />
                </BarChart>
              </ResponsiveContainer>
            </Card>
          )}

          <Card className="p-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input placeholder="Search by customer, quote #, or rep..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
              </div>
              <Select value={filterStatus} onValueChange={setFilterStatus}><SelectTrigger className="w-full sm:w-40 h-9 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All Statuses</SelectItem><SelectItem value="paid">Paid in Full</SelectItem><SelectItem value="partial">Partial</SelectItem><SelectItem value="unpaid">Unpaid</SelectItem></SelectContent></Select>
              <Select value={filterRep} onValueChange={setFilterRep}><SelectTrigger className="w-full sm:w-44 h-9 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All Reps</SelectItem>{allReps.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select>
              <Select value={filterConsultantPaid} onValueChange={setFilterConsultantPaid}><SelectTrigger className="w-full sm:w-48 h-9 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All Consultant Payouts</SelectItem><SelectItem value="unpaid">Consultant Unpaid</SelectItem><SelectItem value="paid">Consultant Paid</SelectItem></SelectContent></Select>
            </div>
          </Card>

          {loadingQuotes || loadingReports ? (
            <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <Card className="p-16 text-center"><DollarSign className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" /><p className="text-muted-foreground">No projects match the current filters.</p></Card>
          ) : (
            <div className="space-y-3">
              {filtered.map(row => (
                <Card key={row.id} className="overflow-hidden hover:shadow-md transition-shadow">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 cursor-pointer hover:bg-muted/20 border-b" onClick={() => navigate(`/quote-preview/${row.id}`)}>
                    <span className="font-mono font-semibold text-primary text-sm">{row.quoteNumber}</span>
                    <span className="font-semibold text-sm">{row.customerName}</span>
                    <span className="text-xs text-muted-foreground">{row.salesRepName}</span>
                    <span className="text-xs text-muted-foreground">{row.renovationType}</span>
                    <div className="ml-auto flex items-center gap-3 flex-wrap">
                      <div className="text-right"><div className="text-xs text-muted-foreground">Total</div><div className="text-sm font-bold">{formatCurrency(row.total)}</div></div>
                      <div className="text-right"><div className="text-xs text-muted-foreground">Collected</div><div className="text-sm font-semibold text-emerald-600">{formatCurrency(row.collected)}</div></div>
                      <div className="text-right"><div className="text-xs text-muted-foreground">Outstanding</div><div className={`text-sm font-semibold ${row.outstanding > 0 ? 'text-amber-600' : 'text-muted-foreground'}`}>{row.outstanding > 0 ? formatCurrency(row.outstanding) : '—'}</div></div>
                      <StatusBadge received={row.collected} outstanding={row.outstanding} />
                    </div>
                  </div>
                  <div className="px-4 py-3 flex flex-wrap gap-6" onClick={e => e.stopPropagation()}>
                    <div className="flex flex-wrap gap-4">
                      {row.p1 === 0 && row.p2 === 0 && row.p3 === 0 && <span className="text-xs text-muted-foreground italic self-center">No payment amounts set.</span>}
                      {[
                        { amount: row.p1, date: row.p1Date, dateField: 'payment_1_date', verified: row.p1Verified, verifyField: 'payment_1_verified', label: 'P1' },
                        { amount: row.p2, date: row.p2Date, dateField: 'payment_2_date', verified: row.p2Verified, verifyField: 'payment_2_verified', label: 'P2' },
                        { amount: row.p3, date: row.p3Date, dateField: 'payment_3_date', verified: row.p3Verified, verifyField: 'payment_3_verified', label: 'P3' },
                      ].map((m, i) => {
                        if (!m.amount) return null;
                        return (
                          <div key={i} className="flex flex-col gap-1">
                            <div className="flex items-center gap-1.5">
                              <span className={`text-xs font-semibold ${m.date ? 'text-emerald-600' : 'text-amber-600'}`}>{m.label} · {formatCurrency(m.amount)}</span>
                              <button onClick={() => handleToggleVerified(row.reportId, m.verifyField, m.verified)} className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-semibold transition-colors ${m.verified ? 'bg-blue-50 text-blue-700 hover:bg-blue-100' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
                                <ShieldCheck className="w-3 h-3" />{m.verified ? 'Verified' : 'Verify'}
                              </button>
                            </div>
                            <input type="date" value={m.date || ''} onChange={e => handleUpdateDate(row, m.dateField, e.target.value)} className="h-7 text-xs border border-input rounded px-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring w-36" />
                          </div>
                        );
                      })}
                      {row.p1EmailSent && <div className="flex items-center gap-1 text-xs text-emerald-600 self-end mb-1"><CheckCircle2 className="w-3 h-3" /><span>Email sent {row.p1EmailSentAt ? new Date(row.p1EmailSentAt).toLocaleDateString() : ''}</span></div>}
                    </div>
                    {row.addonQuotes.length > 0 && (
                      <div className="flex flex-col gap-1 border-l pl-6">
                        <span className="text-xs font-semibold text-purple-700">Add-on · {formatCurrency(row.addonTotal)}</span>
                        <div className="flex items-center gap-1.5">
                          <input type="date" value={row.addonPaymentDate || ''} onChange={e => handleUpdateDate(row, 'addon_payment_date', e.target.value)} className="h-7 text-xs border border-input rounded px-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring w-36" />
                          <button onClick={() => handleToggleVerified(row.reportId, 'addon_payment_verified', row.addonPaymentVerified)} className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-semibold transition-colors ${row.addonPaymentVerified ? 'bg-purple-50 text-purple-700 hover:bg-purple-100' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
                            <ShieldCheck className="w-3 h-3" />{row.addonPaymentVerified ? 'Verified' : 'Verify'}
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="ml-auto flex flex-col gap-1.5 items-end justify-center border-l pl-6">
                      {row.status === 'Sold' && <Button size="sm" variant="outline" className="h-7 text-xs gap-1 text-emerald-700 border-emerald-300 hover:bg-emerald-50" disabled={markingPaidId === row.id} onClick={(e) => handleMarkPaidInFull(row, e)}><BadgeCheck className="w-3.5 h-3.5" />Paid in Full</Button>}
                      {row.consultantPaid ? (
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"><CheckCircle2 className="w-3 h-3" />Consultant Paid</span>
                          {row.consultantPaidDate && <span className="text-[10px] text-muted-foreground">{row.consultantPaidDate}</span>}
                          <button onClick={(e) => handleToggleConsultantPaid(row, e)} disabled={markingConsultantPaidId === row.id} className="text-muted-foreground hover:text-destructive"><XCircle className="w-3.5 h-3.5" /></button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          {row.commissionAmount > 0 && <span className="text-xs text-muted-foreground">{formatCurrency(row.commissionAmount)}</span>}
                          <Button size="sm" variant="outline" className="h-7 text-xs gap-1 text-purple-700 border-purple-300 hover:bg-purple-50" disabled={markingConsultantPaidId === row.id} onClick={(e) => handleToggleConsultantPaid(row, e)}><Wallet className="w-3.5 h-3.5" />Mark Consultant Paid</Button>
                        </div>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ======================== CONTRACTS ======================== */}
      {activeTab === 'contracts' && (
        <div className="space-y-4">
          {/* Sub-tabs */}
          <div className="flex gap-1 border-b">
            <button onClick={() => setContractsTab('signed')} className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${contractsTab === 'signed' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>Signed ({signedQuotes.length})</button>
            <button onClick={() => setContractsTab('unsigned')} className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 ${contractsTab === 'unsigned' ? 'border-amber-500 text-amber-700' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
              <AlertTriangle className="w-3.5 h-3.5" />Unsigned Sold Jobs
              {unsignedSoldQuotes.length > 0 && <span className="ml-1 inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">{unsignedSoldQuotes.length}</span>}
            </button>
          </div>

          {contractsTab === 'signed' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-emerald-100"><CheckCircle2 className="w-5 h-5 text-emerald-600" /></div><div><p className="text-2xl font-bold">{signedQuotes.filter(bothSigned).length}</p><p className="text-xs text-muted-foreground">Fully signed</p></div></Card>
                <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-amber-100"><Clock className="w-5 h-5 text-amber-600" /></div><div><p className="text-2xl font-bold">{signedQuotes.filter(q => q.customer_signature && !q.rep_signature).length}</p><p className="text-xs text-muted-foreground">Awaiting rep</p></div></Card>
                <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-blue-100"><FileSignature className="w-5 h-5 text-blue-600" /></div><div><p className="text-2xl font-bold">{signedQuotes.length}</p><p className="text-xs text-muted-foreground">Total signed</p></div></Card>
                <Card className="p-4 flex items-center gap-3 cursor-pointer hover:bg-amber-50 border-amber-200" onClick={() => setContractsTab('unsigned')}><div className="p-2 rounded-lg bg-amber-100"><AlertTriangle className="w-5 h-5 text-amber-600" /></div><div><p className="text-2xl font-bold text-amber-700">{unsignedSoldQuotes.length}</p><p className="text-xs text-muted-foreground">Unsigned sold</p></div></Card>
              </div>

              <Card className="p-4">
                <div className="flex gap-3 flex-wrap">
                  <div className="relative flex-1 min-w-48"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="Search..." value={contractSearch} onChange={e => setContractSearch(e.target.value)} className="pl-9" /></div>
                  {renovationTypes.length > 0 && <Select value={renovationFilter} onValueChange={setRenovationFilter}><SelectTrigger className="w-52"><SelectValue placeholder="All renovation types" /></SelectTrigger><SelectContent><SelectItem value="all">All renovation types</SelectItem>{renovationTypes.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select>}
                  {regions.length > 0 && <Select value={regionFilter} onValueChange={setRegionFilter}><SelectTrigger className="w-44"><SelectValue placeholder="All regions" /></SelectTrigger><SelectContent><SelectItem value="all">All regions</SelectItem>{regions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select>}
                  <Input type="date" className="w-40 h-9 text-sm" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
                  <Input type="date" className="w-40 h-9 text-sm" value={dateTo} onChange={e => setDateTo(e.target.value)} />
                </div>
              </Card>

              {loadingQuotes ? <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
                : filteredSigned.length === 0 ? <Card className="p-12 text-center"><FileSignature className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" /><p className="text-muted-foreground">No signed contracts found.</p></Card>
                : (
                  <Card className="overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead><tr className="border-b bg-muted/50">
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                          {isAdmin && <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Sales Rep</th>}
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Renovation</th>
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Total</th>
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer Signed</th>
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Rep Signed</th>
                          <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>
                        </tr></thead>
                        <tbody>
                          {filteredSigned.map(q => (
                            <tr key={q.id} className="border-b last:border-0 hover:bg-muted/20">
                              <td className="px-4 py-3 text-sm font-mono font-medium text-primary">{q.quote_number}</td>
                              <td className="px-4 py-3"><div className="flex items-center gap-2"><div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0"><User className="w-3.5 h-3.5 text-primary" /></div><div><p className="text-sm font-medium">{q.customer_name}</p>{q.customer_email && <p className="text-xs text-muted-foreground">{q.customer_email}</p>}</div></div></td>
                              {isAdmin && <td className="px-4 py-3 text-sm text-muted-foreground">{q.sales_rep_name || '—'}</td>}
                              <td className="px-4 py-3 text-sm text-muted-foreground">{q.renovation_type || '—'}</td>
                              <td className="px-4 py-3 text-sm font-semibold">{formatCurrency(q.total)}</td>
                              <td className="px-4 py-3"><span className="text-xs text-emerald-600 font-medium flex items-center gap-1"><CheckCircle2 className="w-3 h-3" />Signed</span>{q.customer_signature_date && <span className="text-xs text-muted-foreground">{q.customer_signature_date}</span>}</td>
                              <td className="px-4 py-3">{q.rep_signature ? <span className="text-xs text-emerald-600 font-medium flex items-center gap-1"><CheckCircle2 className="w-3 h-3" />Signed</span> : <span className="text-xs text-amber-600 font-medium flex items-center gap-1"><Clock className="w-3 h-3" />Pending</span>}</td>
                              <td className="px-4 py-3 text-right">
                                <div className="flex items-center justify-end gap-1">
                                  <Button variant="ghost" size="sm" className="gap-1.5 h-8 text-xs" onClick={() => viewUploadLog(q)}><History className="w-3.5 h-3.5" />Log</Button>
                                  <Button variant="ghost" size="sm" className="gap-1.5 h-8 text-xs" onClick={() => navigate(`/quote-preview/${q.id}`)}><ExternalLink className="w-3.5 h-3.5" />View</Button>
                                  <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs" onClick={() => downloadContract(q)}><Download className="w-3.5 h-3.5" />Download</Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                )}
            </>
          )}

          {contractsTab === 'unsigned' && (
            unsignedSoldQuotes.length === 0 ? (
              <Card className="p-12 text-center"><CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto mb-3" /><p className="font-medium">All sold jobs have signed contracts!</p></Card>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-amber-100"><AlertTriangle className="w-5 h-5 text-amber-600" /></div><div><p className="text-2xl font-bold text-amber-700">{unsignedSoldQuotes.length}</p><p className="text-xs text-muted-foreground">Total outstanding</p></div></Card>
                  <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-red-100"><Clock className="w-5 h-5 text-red-600" /></div><div><p className="text-2xl font-bold text-red-700">{criticalCount}</p><p className="text-xs text-muted-foreground">Critical (14+ days)</p></div></Card>
                  <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-purple-100"><TrendingUp className="w-5 h-5 text-purple-600" /></div><div><p className="text-2xl font-bold">{formatCurrency(unsignedTotalValue)}</p><p className="text-xs text-muted-foreground">Value at risk</p></div></Card>
                  <Card className="p-4 flex items-center gap-3"><div className="p-2 rounded-lg bg-blue-100"><Calendar className="w-5 h-5 text-blue-600" /></div><div><p className="text-2xl font-bold">{unsignedSoldQuotes.length > 0 ? Math.round(unsignedSoldQuotes.reduce((sum, q) => sum + (getDaysSinceSold(q) || 0), 0) / unsignedSoldQuotes.length) : 0}</p><p className="text-xs text-muted-foreground">Avg days out</p></div></Card>
                </div>
                <Card className="p-4">
                  <div className="flex gap-3 flex-wrap">
                    <div className="relative flex-1 min-w-48"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="Search..." value={unsignedSearch} onChange={e => setUnsignedSearch(e.target.value)} className="pl-9" /></div>
                    {unsignedRegions.length > 0 && <Select value={unsignedRegionFilter} onValueChange={setUnsignedRegionFilter}><SelectTrigger className="w-40"><SelectValue placeholder="All regions" /></SelectTrigger><SelectContent><SelectItem value="all">All regions</SelectItem>{unsignedRegions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select>}
                    {isAdmin && unsignedReps.length > 0 && <Select value={unsignedRepFilter} onValueChange={setUnsignedRepFilter}><SelectTrigger className="w-44"><SelectValue placeholder="All reps" /></SelectTrigger><SelectContent><SelectItem value="all">All reps</SelectItem>{unsignedReps.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select>}
                    <Select value={unsignedSortBy} onValueChange={setUnsignedSortBy}><SelectTrigger className="w-48"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="days_desc">Oldest first</SelectItem><SelectItem value="days_asc">Newest first</SelectItem><SelectItem value="total_desc">Highest value first</SelectItem></SelectContent></Select>
                  </div>
                </Card>
                <Card className="overflow-hidden">
                  <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
                    <div className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-amber-600" /><p className="text-sm text-amber-800 font-medium">{filteredUnsigned.length} job{filteredUnsigned.length !== 1 ? 's' : ''} missing a signed contract</p></div>
                    <div className="flex items-center gap-2 text-xs text-amber-700">
                      {Object.entries(urgencyConfig).filter(([k]) => k !== 'unknown').map(([k, v]) => <span key={k} className={`px-2 py-0.5 rounded border text-xs font-medium ${v.className}`}>{v.label}</span>)}
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead><tr className="border-b bg-muted/50">
                        <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                        <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                        {isAdmin && <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Sales Rep</th>}
                        <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Total</th>
                        <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Urgency</th>
                        <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Missing</th>
                        <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>
                      </tr></thead>
                      <tbody>
                        {filteredUnsigned.map(q => {
                          const days = getDaysSinceSold(q);
                          const level = urgencyLevel(days);
                          const cfg = urgencyConfig[level];
                          return (
                            <tr key={q.id} className="border-b last:border-0 hover:bg-muted/20">
                              <td className="px-4 py-3 text-sm font-mono font-medium text-primary">{q.quote_number}</td>
                              <td className="px-4 py-3"><p className="text-sm font-medium">{q.customer_name}</p>{q.customer_email && <p className="text-xs text-muted-foreground">{q.customer_email}</p>}</td>
                              {isAdmin && <td className="px-4 py-3 text-sm text-muted-foreground">{q.sales_rep_name || '—'}</td>}
                              <td className="px-4 py-3 text-sm font-semibold">{formatCurrency(q.total)}</td>
                              <td className="px-4 py-3"><span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs font-medium ${cfg.className}`}><Clock className="w-3 h-3" />{days !== null ? `${days}d` : '—'}</span></td>
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap gap-1">
                                  {!q.rep_signature && <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">Rep sig</span>}
                                  {!q.customer_signature && <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-orange-100 text-orange-700">Customer sig</span>}
                                  {!q.signed_contract_url && <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">PDF</span>}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right"><Button variant="outline" size="sm" className="h-8 text-xs gap-1.5" onClick={() => navigate(`/quote/${q.id}`)}><ExternalLink className="w-3.5 h-3.5" />Open</Button></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )
          )}
        </div>
      )}

      {/* ======================== ALERTS ======================== */}
      {activeTab === 'alerts' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">{unreadCount > 0 ? `${unreadCount} unread reminder${unreadCount !== 1 ? 's' : ''}` : 'All caught up'}</p>
            {unreadCount > 0 && <Button variant="outline" size="sm" onClick={() => markAllReadMutation.mutate()} disabled={markAllReadMutation.isPending} className="gap-2"><CheckCheck className="w-4 h-4" />Mark all as read</Button>}
          </div>
          <div className="flex gap-1.5">
            {['All', 'Unread', 'Read'].map(f => (
              <button key={f} onClick={() => setAlertFilter(f)} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${alertFilter === f ? 'bg-secondary text-secondary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
                {f}{f === 'Unread' && unreadCount > 0 && <span className="ml-1.5 bg-primary text-primary-foreground rounded-full px-1.5 py-0.5 text-xs">{unreadCount}</span>}
              </button>
            ))}
          </div>
          {loadingAlerts ? <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
            : filteredAlerts.length === 0 ? <Card className="p-12 text-center"><BellRing className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" /><p className="text-muted-foreground">No reminders found.</p></Card>
            : (
              <div className="space-y-3">
                {filteredAlerts.map(n => (
                  <Card key={n.id} className={`p-4 transition-all ${!n.read ? 'border-primary/30 bg-primary/5' : ''}`}>
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        {!n.read && <span className="w-2 h-2 rounded-full bg-primary shrink-0 mt-2" />}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            {n.quote_number && <Badge variant="outline" className="text-xs font-mono">{n.quote_number}</Badge>}
                            <span className="text-xs text-muted-foreground">{n.user_email}</span>
                          </div>
                          <p className="text-sm text-foreground leading-snug">{n.message}</p>
                          <p className="text-xs text-muted-foreground mt-1.5">{n.created_date ? format(new Date(n.created_date), 'MMM d, yyyy • h:mm a') : ''}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {n.quote_id && <Button size="sm" variant="ghost" className="h-8 text-xs gap-1.5" onClick={() => navigate(`/quote/${n.quote_id}`)}><LinkIcon className="w-3 h-3" />View Quote</Button>}
                        {!n.read && <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => markReadMutation.mutate(n.id)}>Mark read</Button>}
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
        </div>
      )}

      {/* ======================== PAYMENT HOLDS ======================== */}
      {activeTab === 'holds' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="p-5 bg-red-50 border-red-200 flex items-center gap-3"><AlertTriangle className="w-8 h-8 text-red-600" /><div><p className="text-2xl font-bold text-red-900">{totalHolds}</p><p className="text-sm text-red-700">Total Payment Holds</p></div></Card>
            <Card className="p-5 bg-orange-50 border-orange-200 flex items-center gap-3"><FileText className="w-8 h-8 text-orange-600" /><div><p className="text-2xl font-bold text-orange-900">{restrictedInstallers.length}</p><p className="text-sm text-orange-700">Restricted Installers</p></div></Card>
            <Card className="p-5 bg-amber-50 border-amber-200 flex items-center gap-3"><ShieldAlert className="w-8 h-8 text-amber-600" /><div><p className="text-2xl font-bold text-amber-900">{expiredCredentials.length}</p><p className="text-sm text-amber-700">Expired Credentials</p></div></Card>
          </div>

          <Card>
            <div className="p-4 border-b"><h2 className="text-sm font-semibold flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-red-600" />Restricted Installers</h2></div>
            <div className="divide-y">
              {restrictedInstallers.length === 0 ? <div className="p-6 text-center text-sm text-muted-foreground">No restricted installers at this time.</div>
                : restrictedInstallers.map(installer => (
                  <div key={installer.id} className="p-4 flex items-center justify-between hover:bg-muted/30">
                    <div><p className="font-medium text-sm">{installer.name}</p><p className="text-xs text-muted-foreground">Trade: {installer.trade} · {installer.email || 'No email'}</p>{installer.restriction_reason && <p className="text-xs text-red-600 mt-1">{installer.restriction_reason}</p>}</div>
                    <Badge variant="destructive">Restricted</Badge>
                  </div>
                ))}
            </div>
          </Card>

          <Card>
            <div className="p-4 border-b"><h2 className="text-sm font-semibold flex items-center gap-2"><ShieldAlert className="w-4 h-4 text-amber-600" />Expired Credentials</h2></div>
            <div className="divide-y">
              {expiredCredentials.length === 0 ? <div className="p-6 text-center text-sm text-muted-foreground">No expired credentials at this time.</div>
                : expiredCredentials.map(cred => (
                  <div key={cred.id} className="p-4 flex items-center justify-between hover:bg-muted/30">
                    <div><p className="font-medium text-sm">{cred.owner_name}</p><p className="text-xs text-muted-foreground">{cred.credential_type} · Expires: {cred.expiry_date}</p></div>
                    <Badge className="bg-amber-500">Expired</Badge>
                  </div>
                ))}
            </div>
          </Card>
        </div>
      )}

      {/* ======================== CARD VAULT ======================== */}
      {activeTab === 'cards' && (
        <div className="space-y-4">
          <Card className="p-4 border-blue-200 bg-blue-50">
            <div className="flex items-center gap-2 text-blue-800 text-sm font-medium"><ShieldCheck className="w-4 h-4" />Finance & Admin Access Only — Encrypted card references stored via Stripe. No raw card numbers stored.</div>
          </Card>
          <Card className="p-4">
            <div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="Search by customer, quote #, or cardholder..." value={cardSearch} onChange={e => setCardSearch(e.target.value)} className="pl-9" /></div>
          </Card>
          {loadingVault ? <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
            : filteredVault.length === 0 ? <Card className="p-16 text-center"><CreditCard className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" /><p className="text-muted-foreground">No card details on file yet.</p></Card>
            : (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="border-b bg-muted/50">
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Cardholder</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Card</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Expiry</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Submitted</th>
                    </tr></thead>
                    <tbody>
                      {filteredVault.map(v => (
                        <tr key={v.id} className="border-b last:border-0 hover:bg-muted/20">
                          <td className="px-4 py-3 font-mono font-medium text-primary">{v.quote_number || '—'}</td>
                          <td className="px-4 py-3 font-medium">{v.customer_name || '—'}</td>
                          <td className="px-4 py-3">{v.cardholder_name || '—'}</td>
                          <td className="px-4 py-3"><div className="flex items-center gap-2"><CreditCard className="w-4 h-4 text-muted-foreground" /><span className="capitalize font-medium">{v.card_brand || 'Card'}</span><span className="font-mono text-muted-foreground">•••• {v.card_last4}</span></div></td>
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

      {/* Upload Log Dialog */}
      <Dialog open={!!viewingLog} onOpenChange={(open) => { if (!open) setViewingLog(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><History className="w-5 h-5" />Upload History - {viewingLog?.quote_number}</DialogTitle><DialogClose /></DialogHeader>
          <ScrollArea className="max-h-[60vh] pr-4">
            {uploadLogs.length === 0 ? (
              <div className="text-center py-12"><FileText className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" /><p className="text-muted-foreground">No upload history found.</p></div>
            ) : (
              <div className="space-y-4">
                {uploadLogs.map((log, idx) => (
                  <Card key={log.id} className="p-4">
                    <div className="flex items-start gap-3"><div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0"><User className="w-4 h-4 text-primary" /></div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap"><p className="font-semibold text-sm">{log.uploaded_by_name || log.uploaded_by_email}</p><Badge variant="outline" className="text-xs"><FileText className="w-3 h-3 mr-1" />{log.file_name || 'Contract'}</Badge></div>
                        <p className="text-xs text-muted-foreground mt-1">Uploaded on {new Date(log.uploaded_date).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Toronto' })}</p>
                        {log.notes && <div className="mt-2 p-2 bg-muted/50 rounded text-sm"><p className="text-xs text-muted-foreground font-medium mb-1">Notes:</p><p>{log.notes}</p></div>}
                        <a href={log.file_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline mt-2"><ExternalLink className="w-3 h-3" />View uploaded file</a>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </div>
  );
}