import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Wrench, MapPin, Calendar, User, CheckCircle2, Clock, AlertCircle,
  Package, Camera, Loader2, ExternalLink, Trash2, BarChart3, FileText,
  X, ChevronDown, ChevronUp, MessageSquare, Search, ThumbsUp, ShieldAlert
} from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import ContractorAvailability from '@/components/contractors/ContractorAvailability';
import JobNotesThread from '@/components/contractors/JobNotesThread';
import JobDocuments from '@/components/contractors/JobDocuments';
import JobInstallerAssigner from '@/components/contractors/JobInstallerAssigner';
import JobCompletionChecklist from '@/components/contractors/JobCompletionChecklist';
import DailyWorkLog from '@/components/contractors/DailyWorkLog';
import JobIssueReporter from '@/components/contractors/JobIssueReporter';
import JobTimeline from '@/components/contractors/JobTimeline';
import DocumentExpiryBanner from '@/components/contractors/DocumentExpiryBanner';
import InvoiceSubmission from '@/components/contractors/InvoiceSubmission';
import JobRoughMaterials from '@/components/contractors/JobRoughMaterials';
import ContractorJobDetail from '@/components/contractors/ContractorJobDetail';
import ContractorCalendarDrawer from '@/components/contractors/ContractorCalendarDrawer';
import GanttChart from '@/components/scheduling/GanttChart';
import { computeArchivedSet } from '@/lib/jobArchived';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';

const SCOPE_COLORS = {
  Labour: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', dot: 'bg-amber-500' },
  Plumbing: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200', dot: 'bg-blue-500' },
  Electrical: { bg: 'bg-yellow-50', text: 'text-yellow-700', border: 'border-yellow-200', dot: 'bg-yellow-500' },
  HVAC: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', dot: 'bg-emerald-500' },
};

const STATUS_CONFIG = {
  'Sold': { icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50', label: 'Sold' },
  'Sold Paid in Full': { icon: CheckCircle2, color: 'text-emerald-700', bg: 'bg-emerald-50', label: 'Paid in Full' },
  'Ready for Scheduling': { icon: Clock, color: 'text-blue-600', bg: 'bg-blue-50', label: 'Ready for Scheduling' },
  'In-progress': { icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50', label: 'In Progress' },
  'Sent': { icon: AlertCircle, color: 'text-slate-600', bg: 'bg-slate-50', label: 'Sent' },
};



function JobCard({ quote, assignedItems, allMaterials, allAttachments, scopeLogs, contractorLookupName, contractorEmail, resolvedSubcontractor, uploadingQuoteId, handlePhotoUpload, handleDeletePhoto, setPreviewScope, handleToggleRequired, onSelect, afsChangeQuoteIds }) {
  const [accepting, setAccepting] = useState(false);
  const queryClient = useQueryClient();

  const handleAcceptJob = async (e) => {
    e.stopPropagation();
    setAccepting(true);
    try {
      await base44.entities.Quote.update(quote.id, {
        job_accepted_by_contractor: true,
        job_accepted_at: new Date().toISOString(),
        job_accepted_by_name: contractorLookupName,
        job_accepted_by_email: contractorEmail,
      });
      queryClient.invalidateQueries({ queryKey: ['contractorAllQuotes'] });
      toast.success('Job accepted successfully!');
    } catch (err) {
      toast.error('Failed to accept job');
    } finally {
      setAccepting(false);
    }
  };

  const statusConfig = STATUS_CONFIG[quote.status] || STATUS_CONFIG['Sold'];
  const StatusIcon = statusConfig.icon;

  const assignedTrades = Object.entries(quote.trade_contractors || {})
    .filter(([, name]) => name && name.toLowerCase() === contractorLookupName?.toLowerCase())
    .map(([trade]) => trade);

  const items = assignedItems.filter(i => i.quote_id === quote.id);
  const quoteMaterials = allMaterials.filter(m => m.quote_id === quote.id && m.material);
  const quotePhotos = allAttachments.filter(a => a.quote_id === quote.id);
  const quoteScopeLogs = scopeLogs.filter(l => l.quote_id === quote.id);
  const noteCount = (quote.scheduling_notes ?? []).length;
  const isUploading = uploadingQuoteId === quote.id;

  const handleMaterialReceived = async (materialId, checked) => {
    await base44.entities.MaterialLineItem.update(materialId, { received_on_site: checked });
    queryClient.invalidateQueries({ queryKey: ['contractorMaterials'] });
  };

  return (
    <Card className="overflow-hidden">
      {/* Compact Header — always visible */}
      <button
        className="w-full text-left px-5 py-4 flex items-center justify-between gap-3 hover:bg-muted/20 transition-colors"
        onClick={() => onSelect(quote.id)}
      >
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-sm font-bold text-primary">{quote.quote_number}</span>
              <span className="text-muted-foreground text-xs">·</span>
              <span className="text-sm font-semibold text-foreground truncate">{quote.customer_name}</span>
              {quote.renovation_type && (
                <span className="text-xs text-muted-foreground truncate hidden sm:inline">{quote.renovation_type}</span>
              )}
              {(quote.scope_change_for_scheduling || afsChangeQuoteIds?.has(quote.id)) && (
                <span
                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-700 border border-rose-200 shrink-0"
                  title="Scope changed after the job was sold — after-sold notes were updated or an AFS change order was raised. Check the current scope before starting."
                >
                  <ShieldAlert className="w-3 h-3" /> Scope Changed
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 mt-0.5 flex-wrap">
              {quote.customer_address && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin className="w-3 h-3" />{quote.customer_address}
                </span>
              )}
              {assignedTrades.map(trade => {
                const entry = quote.trade_start_dates?.[trade];
                const dateStr = typeof entry === 'object' ? entry?.date : entry;
                return dateStr ? (
                  <span key={trade} className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Calendar className="w-3 h-3" />{trade}: {format(new Date(dateStr), 'MMM d, yyyy')}
                  </span>
                ) : null;
              })}
              {!assignedTrades.some(trade => { const e = quote.trade_start_dates?.[trade]; return typeof e === 'object' ? e?.date : e; }) && quote.job_start_date && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Calendar className="w-3 h-3" />Start: {format(new Date(quote.job_start_date), 'MMM d, yyyy')}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {/* Trade badges */}
          <div className="hidden sm:flex gap-1">
            {assignedTrades.map(trade => (
              <span key={trade} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${SCOPE_COLORS[trade]?.bg || 'bg-muted'} ${SCOPE_COLORS[trade]?.text || 'text-foreground'} ${SCOPE_COLORS[trade]?.border || 'border-border'}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${SCOPE_COLORS[trade]?.dot || 'bg-gray-400'}`} />
                {trade}
              </span>
            ))}
          </div>
          {/* Accept Job button or accepted badge */}
          {quote.job_accepted_by_contractor ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="w-3 h-3" /> Accepted
            </span>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs gap-1 border-amber-300 text-amber-700 bg-amber-50 hover:bg-amber-100 font-semibold"
              onClick={handleAcceptJob}
              disabled={accepting}
            >
              {accepting ? <Loader2 className="w-3 h-3 animate-spin" /> : <ThumbsUp className="w-3 h-3" />}
              {accepting ? 'Accepting...' : 'Accept Job'}
            </Button>
          )}
          {/* Quick stats */}
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {noteCount > 0 && (
              <span className="flex items-center gap-0.5"><MessageSquare className="w-3 h-3" />{noteCount}</span>
            )}
            {quotePhotos.length > 0 && (
              <span className="flex items-center gap-0.5"><Camera className="w-3 h-3" />{quotePhotos.length}</span>
            )}
          </div>
          <ChevronDown className="w-4 h-4 text-muted-foreground rotate-[-90deg]" />
        </div>
      </button>

    </Card>
  );
}

export default function ContractorDashboard() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [mainTab, setMainTab] = useState('active'); // 'active' | 'timeline' | 'availability'
  const [previewScope, setPreviewScope] = useState(null);
  const [uploadingQuoteId, setUploadingQuoteId] = useState(null);
  const [search, setSearch] = useState('');
  const [tradeFilter, setTradeFilter] = useState('all');
  const [renoFilter, setRenoFilter] = useState('all');
  const [selectedQuoteId, setSelectedQuoteId] = useState(null);
  const [calendarOpen, setCalendarOpen] = useState(false);

  const { data: resolvedSubcontractor } = useQuery({
    queryKey: ['subcontractor-for-user', user?.email, user?.full_name],
    queryFn: async () => {
      const all = await base44.entities.Subcontractor.list('name', 500);
      let found = all.find(s => s.name === user?.full_name);
      if (!found && user?.email) {
        found = all.find(s =>
          s.installer_email === user.email ||
          (s.installers || []).some(i => i.email === user.email) ||
          (s.contacts || []).some(c => c.email === user.email)
        );
      }
      return found || null;
    },
    enabled: !!(user?.full_name || user?.email),
    staleTime: 5 * 60 * 1000,
  });

  const contractorLookupName = resolvedSubcontractor?.name || user?.full_name;
  const contractorNameNorm = contractorLookupName?.toLowerCase();
  const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
  const normalizeTrade = (t) => (t && TRADES.includes(t) ? t : null);

  // Contractor assignments are managed on scope line items and schedule tasks
  // (assigned_contractor_name) — the source of truth — not the legacy
  // quote.trade_contractors rollup, which is never populated by the scope panel.
  // Match against both so jobs surface regardless of which screen the assignment
  // was made from (Quote Builder scope panel OR scheduling Gantt).
  const { data: contractorLineItems = [], isLoading: loadingContractorItems } = useQuery({
    queryKey: ['contractorAssignedLineItems', contractorNameNorm],
    queryFn: () => base44.entities.ServiceLineItem.filter({ assigned_contractor_name: contractorLookupName }, null, 500),
    enabled: !!contractorLookupName,
    staleTime: 60000,
  });

  const { data: contractorScheduleTasks = [], isLoading: loadingContractorTasks } = useQuery({
    queryKey: ['contractorAssignedScheduleTasks', contractorNameNorm],
    queryFn: () => base44.entities.ScheduleTask.filter({ assigned_contractor_name: contractorLookupName }, null, 500),
    enabled: !!contractorLookupName,
    staleTime: 60000,
  });

  const { assignedQuoteIds, assignedTradesByQuote } = useMemo(() => {
    const ids = new Set();
    const trades = {};
    const addTrade = (qid, trade) => {
      const t = normalizeTrade(trade);
      if (!qid || !t) return;
      ids.add(qid);
      (trades[qid] = trades[qid] || new Set()).add(t);
    };
    contractorLineItems.forEach(li => {
      if ((li.assigned_contractor_name || '').toLowerCase() === contractorNameNorm) {
        ids.add(li.quote_id);
        addTrade(li.quote_id, li.service_type || li.category);
      }
    });
    contractorScheduleTasks.forEach(tk => {
      if ((tk.assigned_contractor_name || '').toLowerCase() === contractorNameNorm) {
        ids.add(tk.quote_id);
        addTrade(tk.quote_id, tk.trade);
      }
    });
    return { assignedQuoteIds: ids, assignedTradesByQuote: trades };
  }, [contractorLineItems, contractorScheduleTasks, contractorNameNorm]);

  const { data: allSoldQuotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['contractorAllQuotes', contractorLookupName],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-updated_date', 500),
    enabled: !!contractorLookupName,
    staleTime: 60000,
  });

  // QuoteReports are needed to detect P3-verified jobs (the archived trigger
  // that isn't captured by the "Sold Paid in Full" status alone).
  const { data: contractorReports = [] } = useQuery({
    queryKey: ['contractorQuoteReports', contractorLookupName],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 1000),
    enabled: !!contractorLookupName,
    staleTime: 60000,
  });

  const quotes = allSoldQuotes.filter(q => {
    const tc = q.trade_contractors || {};
    const tcMatch = Object.values(tc).some(name => name && name.toLowerCase() === contractorNameNorm);
    return tcMatch || assignedQuoteIds.has(q.id);
  });

  const quoteIds = quotes.map(q => q.id);

  // AFS change orders raised on this subcontractor's jobs — each one is a
  // post-sale scope change that has to be flagged on the job card.
  const { data: contractorAfsQuotes = [] } = useQuery({
    queryKey: ['contractorAfsQuotes', quoteIds.join(',')],
    queryFn: () => base44.entities.Quote.filter({ parent_quote_id: { $in: quoteIds } }),
    enabled: quoteIds.length > 0,
    staleTime: 60000,
  });
  const afsChangeQuoteIds = useMemo(
    () => new Set(contractorAfsQuotes.map(a => a.parent_quote_id).filter(Boolean)),
    [contractorAfsQuotes]
  );

  const { data: assignedItems = [], isLoading: loadingItems } = useQuery({
    queryKey: ['contractorServiceLines', quoteIds.join(',')],
    queryFn: () => Promise.all(quoteIds.map(qid => base44.entities.ServiceLineItem.filter({ quote_id: qid }))).then(r => r.flat()),
    enabled: quoteIds.length > 0,
  });

  const { data: allMaterials = [], isLoading: loadingMaterials } = useQuery({
    queryKey: ['contractorMaterials', quoteIds.join(',')],
    queryFn: () => Promise.all(quoteIds.map(qid => base44.entities.MaterialLineItem.filter({ quote_id: qid }))).then(r => r.flat()),
    enabled: quoteIds.length > 0,
  });

  const { data: allAttachments = [] } = useQuery({
    queryKey: ['contractorAttachments', quoteIds.join(',')],
    queryFn: () => Promise.all(quoteIds.map(qid => base44.entities.QuoteAttachment.filter({ quote_id: qid, attachment_type: 'Photo' }))).then(r => r.flat()),
    enabled: quoteIds.length > 0,
  });

  const contractorEmail = resolvedSubcontractor?.email || resolvedSubcontractor?.contacts?.[0]?.email || user?.email;
  const { data: scopeLogs = [] } = useQuery({
    queryKey: ['contractorScopeLogs', contractorEmail, quoteIds.join(',')],
    queryFn: async () => {
      if (!contractorEmail || quoteIds.length === 0) return [];
      const logs = await base44.entities.EmailLog.filter({ type: 'scope', recipient_email: contractorEmail });
      return logs.filter(l => quoteIds.includes(l.quote_id) && l.status === 'success');
    },
    enabled: !!contractorEmail && quoteIds.length > 0,
  });

  const handlePhotoUpload = async (quoteId, files) => {
    if (!files.length) return;
    setUploadingQuoteId(quoteId);
    for (const file of Array.from(files)) {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      await base44.entities.QuoteAttachment.create({ quote_id: quoteId, file_name: file.name, file_url, file_type: file.type, file_size: file.size, attachment_type: 'Photo', trade: 'General' });
    }
    queryClient.invalidateQueries({ queryKey: ['contractorAttachments', quoteIds.join(',')] });
    setUploadingQuoteId(null);
    toast.success('Photo(s) uploaded successfully');
  };

  const handleDeletePhoto = async (attachmentId) => {
    await base44.entities.QuoteAttachment.delete(attachmentId);
    queryClient.invalidateQueries({ queryKey: ['contractorAttachments', quoteIds.join(',')] });
    toast.success('Photo removed');
  };

  const handleToggleRequired = async (materialId, current) => {
    await base44.entities.MaterialLineItem.update(materialId, { is_required: !current });
    queryClient.invalidateQueries({ queryKey: ['contractorMaterials'] });
  };

  // Archived jobs (P3 verified / Sold Paid in Full; add-ons inherit parent).
  const archivedSet = useMemo(() => computeArchivedSet(quotes, contractorReports), [quotes, contractorReports]);
  const activeQuotes = quotes.filter(q => ['Sold', 'Sold Paid in Full'].includes(q.status) && !archivedSet.has(q.id));
  const archivedQuotes = quotes.filter(q => archivedSet.has(q.id));

  const visibleQuotes = useMemo(() => {
    return activeQuotes.filter(q => {
      const matchSearch = !search ||
        q.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
        q.quote_number?.toLowerCase().includes(search.toLowerCase()) ||
        q.customer_address?.toLowerCase().includes(search.toLowerCase());
      const tcTrades = Object.entries(q.trade_contractors || {})
        .filter(([, name]) => name && name.toLowerCase() === contractorNameNorm)
        .map(([trade]) => trade);
      const liTrades = assignedTradesByQuote[q.id] ? Array.from(assignedTradesByQuote[q.id]) : [];
      const assignedTrades = Array.from(new Set([...tcTrades, ...liTrades]));
      const matchTrade = tradeFilter === 'all' || assignedTrades.includes(tradeFilter);
      const matchReno = renoFilter === 'all' || q.renovation_type === renoFilter;
      return matchSearch && matchTrade && matchReno;
    });
  }, [activeQuotes, search, tradeFilter, renoFilter, contractorLookupName]);

  const isLoading = loadingItems || loadingQuotes || loadingMaterials || loadingContractorItems || loadingContractorTasks;

  const sharedCardProps = { assignedItems, allMaterials, allAttachments, scopeLogs, contractorLookupName, contractorEmail, resolvedSubcontractor, uploadingQuoteId, handlePhotoUpload, handleDeletePhoto, setPreviewScope, handleToggleRequired, onSelect: setSelectedQuoteId, afsChangeQuoteIds };

  const selectedQuote = quotes.find(q => q.id === selectedQuoteId) || null;

  // Deep link from the hub dashboard's filtered job list: open that job's details
  useEffect(() => {
    const jobId = new URLSearchParams(window.location.search).get('job');
    if (jobId) setSelectedQuoteId(jobId);
  }, []);

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-5 w-full">
      {/* Scope Document Preview Modal */}
      {previewScope && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/70" onClick={() => setPreviewScope(null)}>
          <div className="flex items-center justify-between px-4 py-2 bg-secondary text-secondary-foreground shrink-0" onClick={e => e.stopPropagation()}>
            <span className="font-semibold text-sm">{previewScope.title}</span>
            <Button size="icon" variant="ghost" className="h-8 w-8 text-secondary-foreground hover:bg-white/10" onClick={() => setPreviewScope(null)}>
              <X className="w-4 h-4" />
            </Button>
          </div>
          <div className="flex-1 overflow-hidden" onClick={e => e.stopPropagation()}>
            <iframe srcDoc={previewScope.html} className="w-full h-full bg-white" title={previewScope.title} />
          </div>
        </div>
      )}

      {/* KPI Strip */}
      {!isLoading && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            {
              label: 'Total Assigned',
              value: quotes.length,
              sub: 'all projects',
              color: 'bg-secondary/10 border-secondary/20 text-secondary',
              dot: 'bg-secondary',
            },
            {
              label: 'Active Jobs',
              value: activeQuotes.length,
              sub: 'Sold / Paid in Full',
              color: 'bg-emerald-50 border-emerald-200 text-emerald-700',
              dot: 'bg-emerald-500',
            },

            {
              label: 'Not Yet Accepted',
              value: quotes.filter(q => !q.job_accepted_by_contractor).length,
              sub: 'pending acknowledgement',
              color: 'bg-amber-50 border-amber-200 text-amber-700',
              dot: 'bg-amber-500',
            },
            {
              label: 'Scope Changed',
              value: quotes.filter(q => q.scope_change_for_scheduling || afsChangeQuoteIds.has(q.id)).length,
              sub: 'After sold notes, new photo or AFS change',
              color: 'bg-gradient-to-br from-amber-50 to-orange-50 border-amber-300 text-amber-800',
              dot: 'bg-amber-600',
            },
          ].map(kpi => (
            <div key={kpi.label} className={`rounded-xl border px-4 py-3 flex flex-col gap-1 ${kpi.color}`}>
              <div className="flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${kpi.dot}`} />
                <span className="text-xs font-medium opacity-75">{kpi.label}</span>
              </div>
              <p className="text-2xl font-bold leading-tight">{kpi.value}</p>
              <p className="text-xs opacity-60">{kpi.sub}</p>
            </div>
          ))}
        </div>
      )}

      {/* Document Expiry Warnings */}
      <DocumentExpiryBanner subcontractor={resolvedSubcontractor} />

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <Wrench className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-xl font-bold">My Assigned Work</h1>
            <p className="text-sm text-muted-foreground">{quotes.length} total project{quotes.length !== 1 ? 's' : ''}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCalendarOpen(true)}
          >
            <Calendar className="w-4 h-4 mr-1" /> On-Site Calendar
          </Button>
          <Button
            variant={mainTab === 'timeline' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setMainTab(t => t === 'timeline' ? 'active' : 'timeline')}
          >
            <Calendar className="w-4 h-4 mr-1" /> Timeline
          </Button>
          <Button
            variant={mainTab === 'availability' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setMainTab(t => t === 'availability' ? 'active' : 'availability')}
          >
            <BarChart3 className="w-4 h-4 mr-1" /> Availability
          </Button>
          <Button
            variant={mainTab === 'gantt' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setMainTab(t => t === 'gantt' ? 'active' : 'gantt')}
          >
            <Calendar className="w-4 h-4 mr-1" /> Schedule Gantt
          </Button>
          <Button
            variant={mainTab === 'archived' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setMainTab(t => t === 'archived' ? 'active' : 'archived')}
          >
            <CheckCircle2 className="w-4 h-4 mr-1" /> Archived
          </Button>
        </div>
      </div>

      {mainTab === 'availability' ? (
        <ContractorAvailability subcontractor={resolvedSubcontractor} />
      ) : mainTab === 'timeline' ? (
        <JobTimeline quotes={quotes} contractorLookupName={contractorLookupName} />
      ) : mainTab === 'gantt' ? (
        <Card className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <Calendar className="w-4 h-4 text-primary" />
            <h2 className="text-sm font-semibold">My Scheduled Jobs</h2>
            <span className="text-xs text-muted-foreground">· booked trade dates only</span>
          </div>
          <GanttChart quotes={quotes} />
        </Card>
      ) : mainTab === 'archived' ? (
        <Card className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <h2 className="text-sm font-semibold">Archived Jobs</h2>
            <span className="text-xs text-muted-foreground">· P3 verified / Paid in Full</span>
          </div>
          {archivedQuotes.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No archived jobs.</p>
          ) : (
            <div className="space-y-2">
              {archivedQuotes.map(q => (
                <div key={q.id} className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg hover:bg-muted/40 transition-colors border">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-primary">{q.quote_number}</span>
                      <span className="text-sm font-semibold truncate">{q.customer_name}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">{q.renovation_type || '—'}{q.customer_address ? ` · ${q.customer_address}` : ''}</p>
                  </div>
                  <button onClick={() => setSelectedQuoteId(q.id)} className="text-xs text-primary hover:underline shrink-0">Open</button>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : (
        <>
          {/* Invoice Submission */}
          <Card className="overflow-hidden">
            <InvoiceSubmission quotes={quotes} contractorEmail={contractorEmail} contractorName={contractorLookupName} />
          </Card>

          {/* Search & Filters */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search by customer, quote #, or address..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={tradeFilter} onValueChange={setTradeFilter}>
              <SelectTrigger className="w-full sm:w-36 h-9 text-sm">
                <SelectValue placeholder="All Trades" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Trades</SelectItem>
                <SelectItem value="Labour">Labour</SelectItem>
                <SelectItem value="Plumbing">Plumbing</SelectItem>
                <SelectItem value="Electrical">Electrical</SelectItem>
                <SelectItem value="HVAC">HVAC</SelectItem>
              </SelectContent>
            </Select>
            <Select value={renoFilter} onValueChange={setRenoFilter}>
              <SelectTrigger className="w-full sm:w-48 h-9 text-sm">
                <SelectValue placeholder="All Reno Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Reno Types</SelectItem>
                {['3PC Bathroom','4 Piece Bathroom','Powder Room','Basement Bath New Build','Full Kitchen Renovation','Tub to Shower Conversion','Tile Install','Miscellaneous Fees'].map(t => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {(search || tradeFilter !== 'all' || renoFilter !== 'all') && (
              <Button variant="ghost" size="sm" onClick={() => { setSearch(''); setTradeFilter('all'); setRenoFilter('all'); }} className="gap-1 text-muted-foreground">
                <X className="w-3.5 h-3.5" /> Clear
              </Button>
            )}
          </div>

          {/* Job Cards */}
          {visibleQuotes.length === 0 ? (
            <Card className="p-12 text-center">
              <Wrench className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="font-semibold text-foreground">No {mainTab} jobs</p>
              <p className="text-sm text-muted-foreground mt-1">No assignments in this category right now.</p>
            </Card>
          ) : (
            <div className="space-y-3">
              {visibleQuotes.map(quote => (
                <JobCard key={quote.id} quote={quote} {...sharedCardProps} />
              ))}
            </div>
          )}
        </>
      )}

      {/* Job Detail Side Panel */}
      <Sheet open={!!selectedQuote} onOpenChange={(o) => !o && setSelectedQuoteId(null)}>
        {selectedQuote && (
          <SheetContent side="right" className="w-full sm:max-w-2xl p-0 flex flex-col">
            <SheetHeader className="px-5 py-3 border-b">
              <SheetTitle className="text-sm">
                Job Details · <span className="font-mono">{selectedQuote.quote_number}</span>
              </SheetTitle>
            </SheetHeader>
            <div className="flex-1 overflow-y-auto">
              <ContractorJobDetail quote={selectedQuote} {...sharedCardProps} />
            </div>
          </SheetContent>
        )}
      </Sheet>

      {/* On-Site Calendar Snapshot Drawer */}
      <ContractorCalendarDrawer
        open={calendarOpen}
        onOpenChange={setCalendarOpen}
        quotes={quotes}
        contractorLookupName={contractorLookupName}
      />
    </div>
  );
}