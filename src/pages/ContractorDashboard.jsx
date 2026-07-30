import React, { useState, useMemo } from 'react';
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
  X, ChevronDown, ChevronUp, MessageSquare, Search, ThumbsUp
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

const STATUS_TABS = [
  { key: 'active', label: 'Active', statuses: ['Sold', 'Sold Paid in Full'] },
  { key: 'upcoming', label: 'Upcoming', statuses: ['Sent', 'Ready for Scheduling'] },
];

function JobCard({ quote, assignedItems, allMaterials, allAttachments, scopeLogs, contractorLookupName, contractorEmail, resolvedSubcontractor, uploadingQuoteId, handlePhotoUpload, handleDeletePhoto, setPreviewScope, handleToggleRequired }) {
  const [expanded, setExpanded] = useState(false);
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
        onClick={() => setExpanded(e => !e)}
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
          {expanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {/* Expanded Detail */}
      {expanded && (
        <div className="border-t">
          {/* Scope Items */}
          <div className="divide-y">
            {assignedTrades.map(trade => {
              const tradeColor = SCOPE_COLORS[trade] || SCOPE_COLORS['Labour'];
              const tradeItems = items.filter(s => {
                const cat = s.service_type || s.category || '';
                if (trade === 'Labour') return !['Plumbing', 'Electrical', 'HVAC'].includes(cat);
                return cat === trade;
              });
              const descField = trade === 'Labour' ? 'labour_description' : trade === 'Plumbing' ? 'plumbing_description' : trade === 'Electrical' ? 'electrical_description' : 'hvac_description';
              return (
                <div key={trade} className="px-5 py-4">
                  <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border mb-3 ${tradeColor.bg} ${tradeColor.text} ${tradeColor.border}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${tradeColor.dot}`} />
                    {trade} Scope
                  </div>
                  {tradeItems.length === 0 ? (
                    <p className="text-sm text-muted-foreground italic">No scope items for this trade.</p>
                  ) : (
                    <div className="space-y-2">
                      {tradeItems.map((item, i) => {
                        const desc = item[descField] || item.description || item.scope_description;
                        return (
                          <div key={item.id || i} className="flex items-start justify-between gap-3">
                            <div className="flex-1 min-w-0">
                              {desc && <p className="text-sm text-foreground leading-relaxed">{desc}</p>}
                              {item.contractor_notes && (
                                <div className="mt-1 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-md text-sm text-amber-800">
                                  <span className="font-semibold">Notes: </span>{item.contractor_notes}
                                </div>
                              )}
                            </div>
                            {item.quantity > 1 && <span className="text-xs text-muted-foreground shrink-0">Qty: {item.quantity}</span>}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Materials */}
          {quoteMaterials.length > 0 && (
            <div className="px-5 py-4 border-t bg-slate-50/60">
              <div className="flex items-center gap-2 mb-3">
                <Package className="w-4 h-4 text-slate-500" />
                <span className="text-sm font-semibold text-slate-700">Materials</span>
                <span className="text-xs text-muted-foreground">({quoteMaterials.filter(m => m.received_on_site).length}/{quoteMaterials.length} received)</span>
              </div>
              <div className="space-y-2">
                {quoteMaterials.map(mat => (
                  <div key={mat.id} className={`flex items-center gap-3 px-3 py-2 rounded-lg border transition-colors ${mat.received_on_site ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-border'}`}>
                    <Checkbox checked={!!mat.received_on_site} onCheckedChange={(checked) => handleMaterialReceived(mat.id, checked)} />
                    <div className="flex-1 min-w-0">
                      <span className={`text-sm font-medium ${mat.received_on_site ? 'line-through text-muted-foreground' : 'text-foreground'}`}>{mat.material}</span>
                      {mat.description && <p className="text-xs text-muted-foreground truncate">{mat.description}</p>}
                    </div>
                    {mat.quantity > 1 && <span className="text-xs text-muted-foreground shrink-0">Qty: {mat.quantity}</span>}
                    {!mat.received_on_site && mat.eta && (
                      <span className="text-xs text-blue-600 font-medium shrink-0">ETA: {mat.eta}</span>
                    )}
                    {!mat.received_on_site && (
                      <button
                        onClick={() => handleToggleRequired(mat.id, mat.is_required)}
                        className={`shrink-0 text-xs px-1.5 py-0.5 rounded border font-medium transition-colors ${mat.is_required ? 'bg-red-50 border-red-300 text-red-600 hover:bg-red-100' : 'bg-muted border-border text-muted-foreground hover:bg-muted/80'}`}
                        title={mat.is_required ? 'Unmark as required' : 'Mark as required'}
                      >
                        {mat.is_required ? '★ Required' : '☆ Required'}
                      </button>
                    )}
                    {mat.received_on_site && <span className="text-xs font-medium text-emerald-600 shrink-0">Received ✓</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Photos */}
          <div className="px-5 py-4 border-t">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-slate-500" />
                <span className="text-sm font-semibold text-slate-700">Site Photos</span>
                {quotePhotos.length > 0 && <span className="text-xs text-muted-foreground">({quotePhotos.length})</span>}
              </div>
              <label className="cursor-pointer">
                <input type="file" accept="image/*" multiple className="hidden" onChange={e => handlePhotoUpload(quote.id, e.target.files)} disabled={isUploading} />
                <Button variant="outline" size="sm" className="gap-1.5 text-xs pointer-events-none" asChild>
                  <span>
                    {isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                    {isUploading ? 'Uploading...' : 'Upload Photo'}
                  </span>
                </Button>
              </label>
            </div>
            {quotePhotos.length === 0 ? (
              <p className="text-xs text-muted-foreground">No photos uploaded yet.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {quotePhotos.map(photo => (
                  <div key={photo.id} className="relative group rounded-lg overflow-hidden border border-border aspect-square bg-muted">
                    <img src={photo.file_url} alt={photo.file_name} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                      <a href={photo.file_url} target="_blank" rel="noopener noreferrer">
                        <Button variant="secondary" size="icon" className="h-7 w-7"><ExternalLink className="w-3.5 h-3.5" /></Button>
                      </a>
                      <Button variant="destructive" size="icon" className="h-7 w-7" onClick={() => handleDeletePhoto(photo.id)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Scope Documents */}
          {quoteScopeLogs.length > 0 && (
            <div className="px-5 py-4 border-t bg-blue-50/40">
              <div className="flex items-center gap-2 mb-3">
                <FileText className="w-4 h-4 text-blue-600" />
                <span className="text-sm font-semibold text-blue-800">Scope Documents</span>
                <span className="text-xs text-blue-600">({quoteScopeLogs.length})</span>
              </div>
              <div className="space-y-2">
                {quoteScopeLogs.map(log => {
                  let html = null;
                  try { html = log.details ? JSON.parse(log.details).htmlContent : null; } catch {}
                  return (
                    <div key={log.id} className="flex items-center justify-between px-3 py-2 bg-white rounded-lg border border-blue-200">
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          {(() => {
                            let trade = null, versionLabel = null;
                            try { const d = JSON.parse(log.details); trade = d.trade; versionLabel = d.versionLabel; } catch {}
                            const lastName = (log.customer_name || '').split(' ').pop();
                            const parts = [versionLabel, trade, lastName].filter(Boolean);
                            return parts.length > 0 ? parts.join(' - ') : log.subject;
                          })()}
                        </p>
                        <p className="text-xs text-muted-foreground">Sent {log.created_date ? format(new Date(log.created_date), 'MMM d, yyyy') : ''}</p>
                      </div>
                      {html && (
                        <Button size="sm" variant="outline" className="gap-1.5 text-xs border-blue-300 text-blue-700 hover:bg-blue-50" onClick={() => setPreviewScope({ html, title: log.subject })}>
                          <FileText className="w-3.5 h-3.5" /> View
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Issue / Deficiency Reporting */}
          <JobIssueReporter
            quoteId={quote.id}
            quoteNumber={quote.quote_number}
            customerName={quote.customer_name}
            contractorEmail={contractorEmail}
            contractorName={contractorLookupName}
          />

          {/* Job Completion Checklist */}
          <JobCompletionChecklist quoteId={quote.id} quoteNumber={quote.quote_number} contractorEmail={contractorEmail} />

          {/* Daily Work Log */}
          <DailyWorkLog
            quoteId={quote.id}
            quoteNumber={quote.quote_number}
            assignedTrades={assignedTrades}
            contractorEmail={contractorEmail}
            contractorName={contractorLookupName}
          />

          {/* Installer Assignment */}
          <JobInstallerAssigner quote={quote} assignedTrades={assignedTrades} resolvedSubcontractor={resolvedSubcontractor} />

          {/* Rough Materials */}
          <JobRoughMaterials quoteId={quote.id} />

          {/* Project Documents */}
          <JobDocuments quoteId={quote.id} quoteNumber={quote.quote_number} contractorEmail={contractorEmail} />

          {/* Job Messages Thread */}
          <JobNotesThread quoteId={quote.id} quoteNumber={quote.quote_number} />

          {/* Footer */}
          <div className="px-5 py-3 bg-muted/20 border-t flex flex-wrap gap-4 text-xs text-muted-foreground">
            {quote.store_name && <span>Store: <strong className="text-foreground">{quote.store_name}</strong></span>}
            {quote.sales_rep_name && <span>Sales Rep: <strong className="text-foreground">{quote.sales_rep_name}</strong></span>}
            {quote.sales_rep_phone && <span>📞 {quote.sales_rep_phone}</span>}
          </div>
        </div>
      )}
    </Card>
  );
}

export default function ContractorDashboard() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [mainTab, setMainTab] = useState('active'); // 'active' | 'upcoming' | 'timeline' | 'availability'
  const [statusTab, setStatusTab] = useState('active');
  const [previewScope, setPreviewScope] = useState(null);
  const [uploadingQuoteId, setUploadingQuoteId] = useState(null);
  const [search, setSearch] = useState('');
  const [tradeFilter, setTradeFilter] = useState('all');
  const [renoFilter, setRenoFilter] = useState('all');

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

  const { data: allSoldQuotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['contractorAllQuotes', contractorLookupName],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-updated_date', 500),
    enabled: !!contractorLookupName,
    staleTime: 60000,
  });

  const quotes = allSoldQuotes.filter(q => {
    const tc = q.trade_contractors || {};
    return Object.values(tc).some(name => name && name.toLowerCase() === contractorLookupName?.toLowerCase());
  });

  const quoteIds = quotes.map(q => q.id);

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

  // Tab bucketing: active = Sold/Paid, upcoming = Sent/Ready
  const activeQuotes = quotes.filter(q => ['Sold', 'Sold Paid in Full'].includes(q.status));
  const upcomingQuotes = quotes.filter(q => ['Sent', 'Ready for Scheduling'].includes(q.status));

  const baseQuotes = mainTab === 'active' ? activeQuotes : upcomingQuotes;

  const visibleQuotes = useMemo(() => {
    return baseQuotes.filter(q => {
      const matchSearch = !search ||
        q.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
        q.quote_number?.toLowerCase().includes(search.toLowerCase()) ||
        q.customer_address?.toLowerCase().includes(search.toLowerCase());
      const assignedTrades = Object.entries(q.trade_contractors || {})
        .filter(([, name]) => name && name.toLowerCase() === contractorLookupName?.toLowerCase())
        .map(([trade]) => trade);
      const matchTrade = tradeFilter === 'all' || assignedTrades.includes(tradeFilter);
      const matchReno = renoFilter === 'all' || q.renovation_type === renoFilter;
      return matchSearch && matchTrade && matchReno;
    });
  }, [baseQuotes, search, tradeFilter, renoFilter, contractorLookupName]);

  const isLoading = loadingItems || loadingQuotes || loadingMaterials;

  const sharedCardProps = { assignedItems, allMaterials, allAttachments, scopeLogs, contractorLookupName, contractorEmail, resolvedSubcontractor, uploadingQuoteId, handlePhotoUpload, handleDeletePhoto, setPreviewScope, handleToggleRequired };

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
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
              label: 'Upcoming Jobs',
              value: upcomingQuotes.length,
              sub: 'Sent / Ready',
              color: 'bg-blue-50 border-blue-200 text-blue-700',
              dot: 'bg-blue-500',
            },
            {
              label: 'Not Yet Accepted',
              value: quotes.filter(q => !q.job_accepted_by_contractor).length,
              sub: 'pending acknowledgement',
              color: 'bg-amber-50 border-amber-200 text-amber-700',
              dot: 'bg-amber-500',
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
        </div>
      </div>

      {mainTab === 'availability' ? (
        <ContractorAvailability subcontractor={resolvedSubcontractor} />
      ) : mainTab === 'timeline' ? (
        <JobTimeline quotes={quotes} contractorLookupName={contractorLookupName} />
      ) : (
        <>
          {/* Status Tabs */}
          <div className="flex gap-1 p-1 bg-muted rounded-lg w-fit">
            <button
              onClick={() => setMainTab('active')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${mainTab === 'active' ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Active
              <span className={`ml-2 text-xs px-1.5 py-0.5 rounded-full font-semibold ${mainTab === 'active' ? 'bg-primary text-primary-foreground' : 'bg-muted-foreground/20 text-muted-foreground'}`}>
                {activeQuotes.length}
              </span>
            </button>
            <button
              onClick={() => setMainTab('upcoming')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${mainTab === 'upcoming' ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Upcoming
              <span className={`ml-2 text-xs px-1.5 py-0.5 rounded-full font-semibold ${mainTab === 'upcoming' ? 'bg-primary text-primary-foreground' : 'bg-muted-foreground/20 text-muted-foreground'}`}>
                {upcomingQuotes.length}
              </span>
            </button>
          </div>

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
    </div>
  );
}