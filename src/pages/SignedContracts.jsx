import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, FileSignature, Download, User, CheckCircle2, Clock, ExternalLink, DollarSign, History, FileText, X, AlertTriangle } from 'lucide-react';
import { format } from 'date-fns';
import { buildContractHTML } from '@/lib/contractUtils';
import { formatCurrency } from '@/lib/quoteUtils';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';

export default function SignedContracts() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin' || user?.role === 'finance';
  const isSalesRep = user?.role === 'user';

  const [activeTab, setActiveTab] = useState('signed');
  const [search, setSearch] = useState('');
  const [renovationFilter, setRenovationFilter] = useState('all');
  const [regionFilter, setRegionFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [viewingLog, setViewingLog] = useState(null);
  const [uploadLogs, setUploadLogs] = useState([]);

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['signed-contracts-quotes', user?.email],
    queryFn: () => {
      if (isAdmin) return base44.entities.Quote.list('-updated_date', 500);
      return base44.entities.Quote.filter({ sales_rep_email: user?.email }, '-updated_date', 500);
    },
    enabled: !!user,
  });

  const { data: allLogs = [] } = useQuery({
    queryKey: ['signed-contract-logs'],
    queryFn: () => base44.entities.SignedContractUploadLog.list('-uploaded_date', 500),
    enabled: !!user,
  });

  const signedQuotes = useMemo(() =>
    quotes.filter(q => q.customer_signature || q.signed_contract_url),
    [quotes]
  );

  const unsignedSoldQuotes = useMemo(() =>
    quotes.filter(q =>
      (q.status === 'Sold' || q.status === 'Sold Paid in Full') &&
      q.is_active !== false &&
      !q.customer_signature &&
      !q.signed_contract_url
    ),
    [quotes]
  );

  const unassignedQuotes = useMemo(() =>
    quotes.filter(q =>
      q.is_active !== false &&
      (!q.sales_rep_email || !q.sales_rep_name)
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

  const filtered = useMemo(() =>
    signedQuotes.filter(q => {
      const matchSearch = !search ||
        q.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
        q.quote_number?.toLowerCase().includes(search.toLowerCase()) ||
        q.sales_rep_name?.toLowerCase().includes(search.toLowerCase());
      const matchReno = renovationFilter === 'all' || q.renovation_type === renovationFilter;
      const matchRegion = regionFilter === 'all' || q.region === regionFilter;
      const matchDateFrom = !dateFrom || (q.customer_signature_date && q.customer_signature_date >= dateFrom);
      const matchDateTo = !dateTo || (q.customer_signature_date && q.customer_signature_date <= dateTo);
      return matchSearch && matchReno && matchRegion && matchDateFrom && matchDateTo;
    }),
    [signedQuotes, search, renovationFilter, regionFilter, dateFrom, dateTo]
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

  const viewUploadLog = async (quote) => {
    const quoteLogs = allLogs.filter(log => log.quote_id === quote.id);
    setUploadLogs(quoteLogs.sort((a, b) => new Date(b.uploaded_date) - new Date(a.uploaded_date)));
    setViewingLog(quote);
  };

  const bothSigned = (q) => q.customer_signature && q.rep_signature;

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
        {isAdmin && (
          <button
            onClick={() => setActiveTab('unassigned')}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 ${activeTab === 'unassigned' ? 'border-slate-500 text-slate-700' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
          >
            <User className="w-3.5 h-3.5" />
            Unassigned Quotes
            {unassignedQuotes.length > 0 && (
              <span className="ml-1 inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">
                {unassignedQuotes.length}
              </span>
            )}
          </button>
        )}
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
          <Card className="overflow-hidden">
            <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <p className="text-sm text-amber-800 font-medium">
                {unsignedSoldQuotes.length} sold job{unsignedSoldQuotes.length !== 1 ? 's' : ''} missing a signed contract
              </p>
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
                    <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {unsignedSoldQuotes.map(q => (
                    <tr key={q.id} className="border-b last:border-0 hover:bg-muted/20 transition-colors">
                      <td className="px-4 py-3 text-sm font-mono font-medium text-primary">{q.quote_number}</td>
                      <td className="px-4 py-3">
                        <div>
                          <p className="text-sm font-medium">{q.customer_name}</p>
                          {q.customer_email && <p className="text-xs text-muted-foreground">{q.customer_email}</p>}
                        </div>
                      </td>
                      {isAdmin && <td className="px-4 py-3 text-sm text-muted-foreground">{q.sales_rep_name || '—'}</td>}
                      <td className="px-4 py-3 text-sm text-muted-foreground">{q.renovation_type || '—'}</td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{q.region || '—'}</td>
                      <td className="px-4 py-3 text-sm font-semibold">{formatCurrency(q.total)}</td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5" onClick={() => navigate(`/quote/${q.id}`)}>
                          <ExternalLink className="w-3.5 h-3.5" /> Open Quote
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )
      )}

      {/* Unassigned Quotes Tab */}
      {activeTab === 'unassigned' && isAdmin && (
        loadingQuotes ? (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
          </div>
        ) : unassignedQuotes.length === 0 ? (
          <Card className="p-12 text-center">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto mb-3" />
            <p className="font-medium text-foreground">All quotes have a sales rep assigned!</p>
            <p className="text-sm text-muted-foreground mt-1">No unassigned quotes found.</p>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
              <User className="w-4 h-4 text-slate-500" />
              <p className="text-sm text-slate-700 font-medium">
                {unassignedQuotes.length} quote{unassignedQuotes.length !== 1 ? 's' : ''} with no assigned sales rep
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Status</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Renovation</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Region</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Total</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Created</th>
                    <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {unassignedQuotes.map(q => (
                    <tr key={q.id} className="border-b last:border-0 hover:bg-muted/20 transition-colors">
                      <td className="px-4 py-3 text-sm font-mono font-medium text-primary">{q.quote_number || '—'}</td>
                      <td className="px-4 py-3">
                        <div>
                          <p className="text-sm font-medium">{q.customer_name}</p>
                          {q.customer_email && <p className="text-xs text-muted-foreground">{q.customer_email}</p>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs px-2 py-0.5 rounded-full bg-muted font-medium">{q.status || '—'}</span>
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{q.renovation_type || '—'}</td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{q.region || '—'}</td>
                      <td className="px-4 py-3 text-sm font-semibold">{formatCurrency(q.total)}</td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        {q.quote_date || (q.created_date ? new Date(q.created_date).toLocaleDateString('en-CA') : '—')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5" onClick={() => navigate(`/quote/${q.id}`)}>
                          <ExternalLink className="w-3.5 h-3.5" /> Open Quote
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )
      )}

      {/* Signed Contracts Tab */}
      {activeTab === 'signed' && <>
        {/* Summary cards */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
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
              <p className="text-2xl font-bold">{signedQuotes.filter(q => q.customer_signature && !q.rep_signature).length}</p>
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
            <Input type="date" className="w-40 h-9 text-sm" value={dateFrom} onChange={e => setDateFrom(e.target.value)} placeholder="From date" />
            <Input type="date" className="w-40 h-9 text-sm" value={dateTo} onChange={e => setDateTo(e.target.value)} placeholder="To date" />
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
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer Signed</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Rep Signed</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Signatures</th>
                    <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(q => (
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
                      <td className="px-4 py-3 text-sm font-semibold">{formatCurrency(q.total)}</td>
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
                        {q.rep_signature ? (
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
                          {q.signed_contract_url ? (
                            <a href={q.signed_contract_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium bg-emerald-50 border border-emerald-200 rounded px-2 py-1 hover:bg-emerald-100">
                              <ExternalLink className="w-3 h-3" /> Manual Upload
                            </a>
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
    </div>
  );
}