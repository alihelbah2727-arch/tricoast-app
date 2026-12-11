import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, FileSignature, Download, User, CheckCircle2, Clock, ExternalLink, DollarSign, History, FileText, X, AlertTriangle, TrendingUp, Calendar, ShieldCheck, ChevronDown, ChevronUp } from 'lucide-react';
import RenovationTotalsBreakdown from '@/components/quote/RenovationTotalsBreakdown';
import ManualUploaderLabel from '@/components/contract/ManualUploaderLabel';
import { format } from 'date-fns';
import { buildContractHTML } from '@/lib/contractUtils';
import { formatCurrency } from '@/lib/quoteUtils';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/components/ui/use-toast';

export default function SignedContracts({ initialTab = 'signed' }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin' || user?.role === 'finance' || user?.role === 'contract_admin';
  const isSalesRep = user?.role === 'user';

  const [activeTab, setActiveTab] = useState(initialTab);
  const [search, setSearch] = useState('');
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
  const [unsignedDateFrom, setUnsignedDateFrom] = useState('');
  const [unsignedDateTo, setUnsignedDateTo] = useState('');
  const [contractTypeFilter, setContractTypeFilter] = useState('all');
  const [unsignedContractTypeFilter, setUnsignedContractTypeFilter] = useState('all');
  const [overrideQuote, setOverrideQuote] = useState(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [overriding, setOverriding] = useState(false);
  // Per-renovation totals load only for the contracts a user opens, so the
  // screen never pulls the line items of every signed contract up front.
  const [expandedTotals, setExpandedTotals] = useState({});
  const [lineItemsByQuote, setLineItemsByQuote] = useState({});
  const [loadingTotals, setLoadingTotals] = useState({});
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['signed-contracts-quotes', user?.email],
    queryFn: async () => {
      if (isAdmin) {
        const [sold, soldPif] = await Promise.all([
          base44.entities.Quote.filter({ status: 'Sold' }, '-updated_date', 1000),
          base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-updated_date', 500),
        ]);
        return [...sold, ...soldPif];
      }
      const [sold, soldPif] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold', sales_rep_email: user?.email }, '-updated_date', 1000),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full', sales_rep_email: user?.email }, '-updated_date', 500),
      ]);
      return [...sold, ...soldPif];
    },
    enabled: !!user,
  });

  const { data: allLogs = [] } = useQuery({
    queryKey: ['signed-contract-logs'],
    queryFn: () => base44.entities.SignedContractUploadLog.list('-uploaded_date', 500),
    enabled: !!user,
  });

  // Latest manual-upload log per quote, so each row can name who uploaded the file.
  const uploaderByQuote = useMemo(() => {
    const map = {};
    allLogs.forEach(log => {
      if (log.quote_id && !map[log.quote_id]) map[log.quote_id] = log;
    });
    return map;
  }, [allLogs]);

  const signedQuotes = useMemo(() =>
    quotes.filter(q => q.customer_signature || q.signed_contract_url),
    [quotes]
  );

  const unsignedSoldQuotes = useMemo(() =>
    quotes.filter(q =>
      (q.status === 'Sold' || q.status === 'Sold Paid in Full') &&
      q.is_active !== false &&
      !q.signed_contract_url &&
      (!q.customer_signature || !q.rep_signature)
    ),
    [quotes]
  );

  const renovationTypes = useMemo(() =>
    [...new Set(signedQuotes.map(q => q.renovation_type).filter(Boolean))].sort(),
    [signedQuotes]
  );

  const regions = useMemo(() =>
    [...new Set(signedQuotes.map(q => q.region).filter(Boolean))].sort(),
    [signedQuotes]
  );

  const totalValue = useMemo(() =>
    signedQuotes.reduce((sum, q) => sum + (q.total || 0), 0),
    [signedQuotes]
  );

  const getLatestSignedDate = (q) => {
    const dates = [q.customer_signature_date, q.rep_signature_date, q.signed_contract_uploaded_date, q.updated_date].filter(Boolean);
    if (!dates.length) return '';
    return dates.reduce((a, b) => (a > b ? a : b));
  };

  const filtered = useMemo(() => {
    const list = signedQuotes.filter(q => {
      const matchSearch = !search ||
        q.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
        q.quote_number?.toLowerCase().includes(search.toLowerCase()) ||
        q.sales_rep_name?.toLowerCase().includes(search.toLowerCase());
      const matchReno = renovationFilter === 'all' || q.renovation_type === renovationFilter;
      const matchRegion = regionFilter === 'all' || q.region === regionFilter;
      const matchDateFrom = !dateFrom || (q.quote_date && q.quote_date >= dateFrom);
      const matchDateTo = !dateTo || (q.quote_date && q.quote_date <= dateTo);
      const matchType = contractTypeFilter === 'all' || (contractTypeFilter === 'addon' ? !!q.parent_quote_id : !q.parent_quote_id);
      return matchSearch && matchReno && matchRegion && matchDateFrom && matchDateTo && matchType;
    });
    return [...list].sort((a, b) => getLatestSignedDate(b).localeCompare(getLatestSignedDate(a)));
  },
    [signedQuotes, search, renovationFilter, regionFilter, dateFrom, dateTo, contractTypeFilter]
  );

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

  const toggleRenovationTotals = async (quote) => {
    const id = quote.id;
    if (expandedTotals[id]) {
      setExpandedTotals(prev => ({ ...prev, [id]: false }));
      return;
    }
    setExpandedTotals(prev => ({ ...prev, [id]: true }));
    if (lineItemsByQuote[id] || loadingTotals[id]) return;
    setLoadingTotals(prev => ({ ...prev, [id]: true }));
    try {
      const [services, materials] = await Promise.all([
        base44.entities.ServiceLineItem.filter({ quote_id: id }),
        base44.entities.MaterialLineItem.filter({ quote_id: id }),
      ]);
      const mergedIds = quote.merged_from_quote_ids || [];
      const sourceQuotes = mergedIds.length
        ? await base44.entities.Quote.filter({ id: { $in: mergedIds } })
        : [];
      setLineItemsByQuote(prev => ({ ...prev, [id]: { services, materials, sourceQuotes } }));
    } catch (e) {
      toast({ title: 'Could not load renovation totals', description: e.message, variant: 'destructive' });
      setExpandedTotals(prev => ({ ...prev, [id]: false }));
    } finally {
      setLoadingTotals(prev => ({ ...prev, [id]: false }));
    }
  };

  const viewUploadLog = async (quote) => {
    const quoteLogs = allLogs.filter(log => log.quote_id === quote.id);
    setUploadLogs(quoteLogs.sort((a, b) => new Date(b.uploaded_date) - new Date(a.uploaded_date)));
    setViewingLog(quote);
  };

  // Finance/admin override: mark an unsigned contract as fully signed without
  // requiring a captured e-signature or uploaded PDF. Sets both signatures,
  // dates, the uploaded-by audit fields, and writes a SignedContractUploadLog
  // entry so the override is traceable in the upload history.
  const handleOverrideMarkSigned = async () => {
    if (!overrideQuote) return;
    setOverriding(true);
    try {
      const today = new Date().toISOString().split('T')[0];
      const now = new Date().toISOString();
      await base44.entities.Quote.update(overrideQuote.id, {
        customer_signature: 'ADMIN_OVERRIDE',
        rep_signature: 'ADMIN_OVERRIDE',
        customer_signature_date: today,
        rep_signature_date: today,
        customer_printed_name: overrideQuote.customer_name || '',
        signed_contract_uploaded_by: user?.email || '',
        signed_contract_uploaded_date: today,
      });
      await base44.entities.SignedContractUploadLog.create({
        quote_id: overrideQuote.id,
        quote_number: overrideQuote.quote_number || '',
        uploaded_by_email: user?.email || '',
        uploaded_by_name: user?.full_name || user?.email || '',
        uploaded_date: now,
        file_url: 'ADMIN_OVERRIDE',
        file_name: 'Admin Override (no file)',
        notes: `Admin override — marked contract as signed${overrideReason ? `: ${overrideReason}` : ''}`,
      });
      await queryClient.invalidateQueries({ queryKey: ['signed-contracts-quotes'] });
      await queryClient.invalidateQueries({ queryKey: ['signed-contract-logs'] });
      toast({ title: 'Contract marked as signed', description: overrideQuote.quote_number || overrideQuote.customer_name });
      setOverrideQuote(null);
      setOverrideReason('');
    } catch (e) {
      toast({ title: 'Failed to mark as signed', description: e.message, variant: 'destructive' });
    } finally {
      setOverriding(false);
    }
  };

  const bothSigned = (q) => (q.customer_signature || q.signed_contract_url) && (q.rep_signature || q.signed_contract_url);

  const getSoldDate = (q) => q.quote_date || null;

  const getDaysSinceSold = (q) => {
    const dateStr = q.quote_date;
    if (!dateStr) return null;
    const diff = Math.floor((new Date() - new Date(dateStr)) / (1000 * 60 * 60 * 24));
    return diff;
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

  const unsignedRegions = useMemo(() =>
    [...new Set(unsignedSoldQuotes.map(q => q.region).filter(Boolean))].sort(),
    [unsignedSoldQuotes]
  );

  const unsignedReps = useMemo(() =>
    [...new Set(unsignedSoldQuotes.map(q => q.sales_rep_name).filter(Boolean))].sort(),
    [unsignedSoldQuotes]
  );

  const filteredUnsigned = useMemo(() => {
    let list = unsignedSoldQuotes.filter(q => {
      const matchSearch = !unsignedSearch ||
        q.customer_name?.toLowerCase().includes(unsignedSearch.toLowerCase()) ||
        q.quote_number?.toLowerCase().includes(unsignedSearch.toLowerCase()) ||
        q.sales_rep_name?.toLowerCase().includes(unsignedSearch.toLowerCase());
      const matchRegion = unsignedRegionFilter === 'all' || q.region === unsignedRegionFilter;
      const matchRep = unsignedRepFilter === 'all' || q.sales_rep_name === unsignedRepFilter;
      const matchDateFrom = !unsignedDateFrom || (q.quote_date && q.quote_date >= unsignedDateFrom);
      const matchDateTo = !unsignedDateTo || (q.quote_date && q.quote_date <= unsignedDateTo);
      const matchType = unsignedContractTypeFilter === 'all' || (unsignedContractTypeFilter === 'addon' ? !!q.parent_quote_id : !q.parent_quote_id);
      return matchSearch && matchRegion && matchRep && matchDateFrom && matchDateTo && matchType;
    });
    if (unsignedSortBy === 'days_desc') list = [...list].sort((a, b) => (getDaysSinceSold(b) || 0) - (getDaysSinceSold(a) || 0));
    else if (unsignedSortBy === 'days_asc') list = [...list].sort((a, b) => (getDaysSinceSold(a) || 0) - (getDaysSinceSold(b) || 0));
    else if (unsignedSortBy === 'total_desc') list = [...list].sort((a, b) => (b.total || 0) - (a.total || 0));
    else if (unsignedSortBy === 'signed_desc') list = [...list].sort((a, b) => (b.updated_date || '').localeCompare(a.updated_date || ''));
    return list;
  },     [unsignedSoldQuotes, unsignedSearch, unsignedRegionFilter, unsignedRepFilter, unsignedSortBy, unsignedContractTypeFilter]);

  const unsignedTotalValue = useMemo(() =>
    unsignedSoldQuotes.reduce((sum, q) => sum + (q.total || 0), 0),
    [unsignedSoldQuotes]
  );

  const criticalCount = useMemo(() =>
    unsignedSoldQuotes.filter(q => urgencyLevel(getDaysSinceSold(q)) === 'critical').length,
    [unsignedSoldQuotes]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold">Signed Contracts</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {signedQuotes.length} contract{signedQuotes.length !== 1 ? 's' : ''} signed by customers
        </p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b">
        <button
          onClick={() => setActiveTab('signed')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === 'signed' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
        >
          Signed Contracts ({signedQuotes.length})
        </button>
        <button
          onClick={() => setActiveTab('unsigned')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 ${activeTab === 'unsigned' ? 'border-amber-500 text-amber-700' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          Unsigned Sold Jobs
          {unsignedSoldQuotes.length > 0 && (
            <span className="ml-1 inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
              {unsignedSoldQuotes.length}
            </span>
          )}
        </button>
      </div>

      {/* Unsigned Sold Jobs Tab */}
      {activeTab === 'unsigned' && (
        loadingQuotes ? (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
          </div>
        ) : unsignedSoldQuotes.length === 0 ? (
          <Card className="p-12 text-center">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto mb-3" />
            <p className="font-medium text-foreground">All sold jobs have signed contracts!</p>
            <p className="text-sm text-muted-foreground mt-1">No unsigned contracts outstanding.</p>
          </Card>
        ) : (
          <div className="space-y-4">
            {/* Summary metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <Card className="p-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-amber-100">
                  <AlertTriangle className="w-5 h-5 text-amber-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-amber-700">{unsignedSoldQuotes.length}</p>
                  <p className="text-xs text-muted-foreground">Total outstanding</p>
                </div>
              </Card>
              <Card className="p-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-red-100">
                  <Clock className="w-5 h-5 text-red-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-red-700">{criticalCount}</p>
                  <p className="text-xs text-muted-foreground">Critical (14+ days)</p>
                </div>
              </Card>
              <Card className="p-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-purple-100">
                  <TrendingUp className="w-5 h-5 text-purple-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{formatCurrency(unsignedTotalValue)}</p>
                  <p className="text-xs text-muted-foreground">Value at risk</p>
                </div>
              </Card>
              <Card className="p-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-blue-100">
                  <Calendar className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold">
                    {unsignedSoldQuotes.length > 0
                      ? Math.round(unsignedSoldQuotes.reduce((sum, q) => sum + (getDaysSinceSold(q) || 0), 0) / unsignedSoldQuotes.length)
                      : 0}
                  </p>
                  <p className="text-xs text-muted-foreground">Avg days outstanding</p>
                </div>
              </Card>
            </div>

            {/* Filters */}
            <Card className="p-4">
              <div className="flex gap-3 flex-wrap">
                <div className="relative flex-1 min-w-48">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by customer, quote #, or rep..."
                    value={unsignedSearch}
                    onChange={e => setUnsignedSearch(e.target.value)}
                    className="pl-9"
                  />
                </div>
                {unsignedRegions.length > 0 && (
                  <Select value={unsignedRegionFilter} onValueChange={setUnsignedRegionFilter}>
                    <SelectTrigger className="w-40">
                      <SelectValue placeholder="All regions" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All regions</SelectItem>
                      {unsignedRegions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
                {isAdmin && unsignedReps.length > 0 && (
                  <Select value={unsignedRepFilter} onValueChange={setUnsignedRepFilter}>
                    <SelectTrigger className="w-44">
                      <SelectValue placeholder="All reps" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All reps</SelectItem>
                      {unsignedReps.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
                <Input type="date" className="w-40 h-9 text-sm" value={unsignedDateFrom} onChange={e => setUnsignedDateFrom(e.target.value)} title="Sold date from" />
                <Input type="date" className="w-40 h-9 text-sm" value={unsignedDateTo} onChange={e => setUnsignedDateTo(e.target.value)} title="Sold date to" />
                <div className="flex gap-1 bg-muted rounded-lg p-1">
                  {[['all','All'], ['regular','Regular'], ['addon','Add-On']].map(([val, label]) => (
                    <button key={val} onClick={() => setUnsignedContractTypeFilter(val)} className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${unsignedContractTypeFilter === val ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>{label}</button>
                  ))}
                </div>
                <Select value={unsignedSortBy} onValueChange={setUnsignedSortBy}>
                  <SelectTrigger className="w-48">
                    <SelectValue placeholder="Sort by" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="days_desc">Oldest first</SelectItem>
                    <SelectItem value="days_asc">Newest first</SelectItem>
                    <SelectItem value="total_desc">Highest value first</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </Card>

            {/* Table */}
            <Card className="overflow-hidden">
              <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <p className="text-sm text-amber-800 font-medium">
                    {filteredUnsigned.length} of {unsignedSoldQuotes.length} job{unsignedSoldQuotes.length !== 1 ? 's' : ''} missing a signed contract
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs text-amber-700">
                  {Object.entries(urgencyConfig).filter(([k]) => k !== 'unknown').map(([k, v]) => (
                    <span key={k} className={`px-2 py-0.5 rounded border text-xs font-medium ${v.className}`}>{v.label}</span>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                      {isAdmin && <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Sales Rep</th>}
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Renovation</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Region</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Total</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Sold Date</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Urgency</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Missing</th>
                      <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUnsigned.map(q => {
                      const days = getDaysSinceSold(q);
                      const level = urgencyLevel(days);
                      const cfg = urgencyConfig[level];
                      return (
                        <tr key={q.id} className="border-b last:border-0 hover:bg-muted/20 transition-colors">
                          <td className="px-4 py-3 text-sm font-mono font-medium text-primary">{q.quote_number}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                                <User className="w-3.5 h-3.5 text-primary" />
                              </div>
                              <div>
                                <p className="text-sm font-medium">{q.customer_name}</p>
                                {q.customer_email && <p className="text-xs text-muted-foreground">{q.customer_email}</p>}
                              </div>
                            </div>
                          </td>
                          {isAdmin && <td className="px-4 py-3 text-sm text-muted-foreground">{q.sales_rep_name || '—'}</td>}
                          <td className="px-4 py-3 text-sm text-muted-foreground">{q.renovation_type || '—'}</td>
                          <td className="px-4 py-3 text-sm text-muted-foreground">{q.region || '—'}</td>
                          <td className="px-4 py-3 text-sm font-semibold">{formatCurrency(q.total)}</td>
                          <td className="px-4 py-3 text-sm text-muted-foreground">
                            {q.quote_date ? format(new Date(q.quote_date), 'MMM d, yyyy') : '—'}
                          </td>
                          <td className="px-4 py-3">
                             <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs font-medium ${cfg.className}`}>
                               <Clock className="w-3 h-3" />
                               {days !== null ? `${days}d` : '—'}
                             </span>
                           </td>
                           <td className="px-4 py-3">
                             <div className="flex flex-wrap gap-1">
                               {!q.rep_signature && <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">Rep signature</span>}
                               {!q.customer_signature && <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-orange-100 text-orange-700">Customer signature</span>}
                               {!q.rep_signature && !q.customer_signature && !q.signed_contract_url && <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">Signed PDF</span>}
                             </div>
                           </td>
                           <td className="px-4 py-3 text-right">
                             <div className="flex items-center justify-end gap-1">
                               {isAdmin && (
                                 <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5 border-indigo-200 text-indigo-700 hover:bg-indigo-50" onClick={() => setOverrideQuote(q)}>
                                   <ShieldCheck className="w-3.5 h-3.5" /> Mark Signed
                                 </Button>
                               )}
                               <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5" onClick={() => navigate(`/quote/${q.id}`)}>
                                 <ExternalLink className="w-3.5 h-3.5" /> Open Quote
                               </Button>
                             </div>
                           </td>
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

      {/* Signed Contracts Tab */}
      {activeTab === 'signed' && <>
        {/* Summary cards */}
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
          <Card className="p-4 flex items-center gap-4">
            <div className="p-2 rounded-lg bg-emerald-100">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{signedQuotes.filter(bothSigned).length}</p>
              <p className="text-xs text-muted-foreground">Fully signed (both parties)</p>
            </div>
          </Card>
          <Card className="p-4 flex items-center gap-4">
            <div className="p-2 rounded-lg bg-amber-100">
              <Clock className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{quotes.filter(q => q.customer_signature && !q.rep_signature && !q.signed_contract_url).length}</p>
              <p className="text-xs text-muted-foreground">Awaiting rep signature</p>
            </div>
          </Card>
          <Card className="p-4 flex items-center gap-4">
            <div className="p-2 rounded-lg bg-blue-100">
              <FileSignature className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{signedQuotes.length}</p>
              <p className="text-xs text-muted-foreground">Total customer-signed</p>
            </div>
          </Card>
          <Card className="p-4 flex items-center gap-4">
            <div className="p-2 rounded-lg bg-purple-100">
              <DollarSign className="w-5 h-5 text-purple-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{formatCurrency(totalValue)}</p>
              <p className="text-xs text-muted-foreground">Total contract value</p>
            </div>
          </Card>
          <Card className="p-4 flex items-center gap-4 cursor-pointer hover:bg-amber-50 transition-colors border-amber-200" onClick={() => setActiveTab('unsigned')}>
            <div className="p-2 rounded-lg bg-amber-100">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-amber-700">{unsignedSoldQuotes.length}</p>
              <p className="text-xs text-muted-foreground">Unsigned sold jobs</p>
            </div>
          </Card>
        </div>

        {/* Search & Filters */}
        <Card className="p-4">
          <div className="flex gap-3 flex-wrap">
            <div className="relative flex-1 min-w-48">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search by customer, quote #, or sales rep..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            {renovationTypes.length > 0 && (
              <Select value={renovationFilter} onValueChange={setRenovationFilter}>
                <SelectTrigger className="w-52">
                  <SelectValue placeholder="All renovation types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All renovation types</SelectItem>
                  {renovationTypes.map(r => (
                    <SelectItem key={r} value={r}>{r}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {regions.length > 0 && (
              <Select value={regionFilter} onValueChange={setRegionFilter}>
                <SelectTrigger className="w-44">
                  <SelectValue placeholder="All regions" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All regions</SelectItem>
                  {regions.map(r => (
                    <SelectItem key={r} value={r}>{r}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Input type="date" className="w-40 h-9 text-sm" value={dateFrom} onChange={e => setDateFrom(e.target.value)} title="Sold date from" />
            <Input type="date" className="w-40 h-9 text-sm" value={dateTo} onChange={e => setDateTo(e.target.value)} title="Sold date to" />
            <div className="flex gap-1 bg-muted rounded-lg p-1">
              {[['all','All'], ['regular','Regular'], ['addon','Add-On']].map(([val, label]) => (
                <button key={val} onClick={() => setContractTypeFilter(val)} className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${contractTypeFilter === val ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>{label}</button>
              ))}
            </div>
          </div>
        </Card>

        {/* Table */}
        {loadingQuotes ? (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <Card className="p-12 text-center">
            <FileSignature className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
            <p className="text-muted-foreground font-medium">No signed contracts found</p>
            <p className="text-sm text-muted-foreground mt-1">Contracts will appear here once customers sign them.</p>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                    {isAdmin && <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Sales Rep</th>}
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Renovation</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Total</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Sold Date</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer Signed</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Rep Signed</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Signatures</th>
                    <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(q => (
                    <React.Fragment key={q.id}>
                    <tr className="border-b last:border-0 hover:bg-muted/20 transition-colors">
                      <td className="px-4 py-3 text-sm font-mono font-medium text-primary">{q.quote_number}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                            <User className="w-3.5 h-3.5 text-primary" />
                          </div>
                          <div>
                            <p className="text-sm font-medium">{q.customer_name}</p>
                            {q.customer_email && <p className="text-xs text-muted-foreground">{q.customer_email}</p>}
                          </div>
                        </div>
                      </td>
                      {isAdmin && <td className="px-4 py-3 text-sm text-muted-foreground">{q.sales_rep_name || '—'}</td>}
                      <td className="px-4 py-3 text-sm text-muted-foreground">{q.renovation_type || '—'}</td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleRenovationTotals(q)}
                          className="flex items-center gap-1 text-sm font-semibold hover:text-primary transition-colors"
                          title="Per-renovation totals"
                        >
                          {formatCurrency(q.total)}
                          {expandedTotals[q.id] ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        {q.quote_date ? format(new Date(q.quote_date), 'MMM d, yyyy') : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs text-emerald-600 font-medium flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Signed
                          </span>
                          {q.customer_signature_date && (
                            <span className="text-xs text-muted-foreground">{q.customer_signature_date}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {(q.rep_signature || q.signed_contract_url) ? (
                          <div className="flex flex-col gap-0.5">
                            <span className="text-xs text-emerald-600 font-medium flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Signed
                            </span>
                            {q.rep_signature_date && (
                              <span className="text-xs text-muted-foreground">{q.rep_signature_date}</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-amber-600 font-medium flex items-center gap-1">
                            <Clock className="w-3 h-3" /> Pending
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {q.customer_signature === 'ADMIN_OVERRIDE' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
                              <ShieldCheck className="w-3 h-3" /> Admin Override
                            </span>
                          ) : q.signed_contract_url ? (
                            <div className="flex flex-col items-start gap-0.5">
                              <a href={q.signed_contract_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium bg-emerald-50 border border-emerald-200 rounded px-2 py-1 hover:bg-emerald-100">
                                <ExternalLink className="w-3 h-3" /> {q.signed_contract_uploaded_by ? 'Manual Upload' : 'Signed Contract'}
                              </a>
                              {q.signed_contract_uploaded_by && (
                                <ManualUploaderLabel quote={q} log={uploaderByQuote[q.id]} />
                              )}
                            </div>
                          ) : (
                            <>
                              {q.customer_signature && (
                                <div className="flex flex-col gap-0.5">
                                  <img src={q.customer_signature} alt="Customer sig" className="h-8 w-20 object-contain border rounded bg-white" />
                                  {q.customer_printed_name && <span className="text-xs text-muted-foreground italic">{q.customer_printed_name}</span>}
                                </div>
                              )}
                              {q.rep_signature && (
                                <img src={q.rep_signature} alt="Rep sig" className="h-8 w-20 object-contain border rounded bg-white" />
                              )}
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="sm" className="gap-1.5 h-8 text-xs" onClick={() => viewUploadLog(q)}>
                            <History className="w-3.5 h-3.5" /> Log
                          </Button>
                          <Button variant="ghost" size="sm" className="gap-1.5 h-8 text-xs" onClick={() => navigate(`/quote-preview/${q.id}`)}>
                            <ExternalLink className="w-3.5 h-3.5" /> View
                          </Button>
                          <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs" onClick={() => downloadContract(q)}>
                            <Download className="w-3.5 h-3.5" /> Download
                          </Button>
                        </div>
                      </td>
                    </tr>
                    {expandedTotals[q.id] && (
                      <tr className="border-b bg-muted/20">
                        <td colSpan={isAdmin ? 10 : 9} className="px-4 py-3">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                            Per-renovation totals
                          </p>
                          <RenovationTotalsBreakdown
                            quote={q}
                            services={lineItemsByQuote[q.id]?.services}
                            materials={lineItemsByQuote[q.id]?.materials}
                            sourceQuotes={lineItemsByQuote[q.id]?.sourceQuotes}
                            loading={!!loadingTotals[q.id]}
                          />
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </>}

      {/* Upload Log Dialog */}
      <Dialog open={!!viewingLog} onOpenChange={(open) => { if (!open) setViewingLog(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="w-5 h-5" />
              Upload History - {viewingLog?.quote_number}
            </DialogTitle>
            <DialogClose />
          </DialogHeader>
          <ScrollArea className="max-h-[60vh] pr-4">
            {uploadLogs.length === 0 ? (
              <div className="text-center py-12">
                <FileText className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-muted-foreground font-medium">No upload history</p>
                <p className="text-sm text-muted-foreground mt-1">This contract hasn't been manually uploaded yet.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {uploadLogs.map((log, idx) => (
                  <Card key={log.id} className="p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3 flex-1">
                        <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                          <User className="w-4 h-4 text-primary" />
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-semibold text-sm">{log.uploaded_by_name || log.uploaded_by_email}</p>
                            <Badge variant="outline" className="text-xs">
                              <FileText className="w-3 h-3 mr-1" />
                              {log.file_name || 'Contract'}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            Uploaded on {new Date(log.uploaded_date).toLocaleString('en-CA', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                              timeZone: 'America/Toronto'
                            })}
                          </p>
                          {log.notes && (
                            <div className="mt-3 p-2 bg-muted/50 rounded text-sm">
                              <p className="text-muted-foreground font-medium text-xs mb-1">Notes:</p>
                              <p className="text-sm">{log.notes}</p>
                            </div>
                          )}
                          <a href={log.file_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline mt-2">
                            <ExternalLink className="w-3 h-3" />
                            View uploaded file
                          </a>
                        </div>
                      </div>
                      {idx > 0 && (
                        <div className="text-xs text-muted-foreground text-right shrink-0">
                          Upload #{uploadLogs.length - idx}
                        </div>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>

      {/* Admin Override — Mark as Signed */}
      <Dialog open={!!overrideQuote} onOpenChange={(open) => { if (!open && !overriding) { setOverrideQuote(null); setOverrideReason(''); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-indigo-600" />
              Mark Contract as Signed
            </DialogTitle>
            <DialogClose />
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Override the signature requirement and mark <span className="font-medium text-foreground">{overrideQuote?.customer_name}</span> ({overrideQuote?.quote_number}) as fully signed. This sets both customer and rep signatures and records an audit entry.
            </p>
            <div>
              <label className="text-sm font-medium">Reason / notes (optional)</label>
              <textarea
                className="mt-1 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                rows={3}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g. Signed copy received offline"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" disabled={overriding} onClick={() => { setOverrideQuote(null); setOverrideReason(''); }}>
                Cancel
              </Button>
              <Button size="sm" disabled={overriding} onClick={handleOverrideMarkSigned} className="bg-indigo-600 hover:bg-indigo-700 text-white">
                {overriding ? 'Saving…' : 'Mark as Signed'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}