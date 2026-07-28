import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Wrench, MapPin, Calendar, User, CheckCircle2, Clock, AlertCircle, Package, Camera, Loader2, ExternalLink, Trash2, BarChart3, FileText, X, ClipboardList, TrendingUp } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import ContractorAvailability from '@/components/contractors/ContractorAvailability';
import InstallerAssignPicker from '@/components/contractors/InstallerAssignPicker';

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

export default function ContractorDashboard() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('work'); // 'work' or 'availability'

  // Resolve the subcontractor company this user belongs to
  const { data: resolvedSubcontractor } = useQuery({
    queryKey: ['subcontractor-for-user', user?.email, user?.full_name],
    queryFn: async () => {
      const all = await base44.entities.Subcontractor.list('name', 500);
      // Match by company name, installer_email, or any contact/installer email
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

  // Wait for subcontractor resolution before determining lookup name.
  // If resolvedSubcontractor is still loading (undefined), hold off — don't fall back to full_name prematurely.
  const subcontractorResolved = resolvedSubcontractor !== undefined;
  const contractorLookupName = resolvedSubcontractor?.name || (subcontractorResolved ? user?.full_name : null);

  // Fetch all service line items assigned to this contractor
  const { data: assignedItems = [], isLoading: loadingItems } = useQuery({
    queryKey: ['contractorItems', contractorLookupName],
    queryFn: () => base44.entities.ServiceLineItem.filter({ assigned_contractor_name: contractorLookupName }),
    // Only run after subcontractor lookup has resolved, so we use the right name
    enabled: !!contractorLookupName && subcontractorResolved,
  });

  // Get unique quote IDs
  const quoteIds = [...new Set(assignedItems.map(i => i.quote_id).filter(Boolean))];

  // Fetch quote details for each unique quote
  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['contractorQuotes', quoteIds.join(',')],
    queryFn: () => Promise.all(quoteIds.map(qid => base44.entities.Quote.filter({ id: qid }).then(r => r[0]))),
    enabled: quoteIds.length > 0,
  });

  // Fetch material line items for all assigned quotes
  const { data: allMaterials = [], isLoading: loadingMaterials } = useQuery({
    queryKey: ['contractorMaterials', quoteIds.join(',')],
    queryFn: () => Promise.all(quoteIds.map(qid => base44.entities.MaterialLineItem.filter({ quote_id: qid }))).then(results => results.flat()),
    enabled: quoteIds.length > 0,
  });

  const handleMaterialReceived = async (materialId, checked) => {
    await base44.entities.MaterialLineItem.update(materialId, { received_on_site: checked });
    queryClient.invalidateQueries({ queryKey: ['contractorMaterials', quoteIds.join(',')] });
  };

  // Fetch contractor-uploaded photos (attachments tagged as Photo)
  const { data: allAttachments = [] } = useQuery({
    queryKey: ['contractorAttachments', quoteIds.join(',')],
    queryFn: () => Promise.all(quoteIds.map(qid => base44.entities.QuoteAttachment.filter({ quote_id: qid, attachment_type: 'Photo' }))).then(r => r.flat()),
    enabled: quoteIds.length > 0,
  });

  const [uploadingQuoteId, setUploadingQuoteId] = useState(null);
  const [previewScope, setPreviewScope] = useState(null); // { html, title }

  // Fetch scope email logs sent to this contractor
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
      await base44.entities.QuoteAttachment.create({
        quote_id: quoteId,
        file_name: file.name,
        file_url,
        file_type: file.type,
        file_size: file.size,
        attachment_type: 'Photo',
        trade: 'General',
      });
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

  const quotesMap = Object.fromEntries(quotes.filter(Boolean).map(q => [q.id, q]));

  // Group items by quote
  const groupedByQuote = quoteIds.map(qid => ({
    quote: quotesMap[qid],
    items: assignedItems.filter(i => i.quote_id === qid),
    materials: allMaterials.filter(m => m.quote_id === qid && m.material),
  })).filter(g => g.quote);

  // Active = Sold or Sold Paid in Full
  const activeProjects = groupedByQuote.filter(g => g.quote.status === 'Sold' || g.quote.status === 'Sold Paid in Full');
  const totalMaterials = allMaterials.filter(m => m.material).length;
  const receivedMaterials = allMaterials.filter(m => m.material && m.received_on_site).length;

  // Helper: get job start date for a quote
  const getJobStartDate = (quote) => {
    if (quote.job_start_date) return quote.job_start_date;
    const tradeDates = quote.trade_start_dates || {};
    const dates = Object.values(tradeDates)
      .map(v => (typeof v === 'object' && v?.date ? v.date : v))
      .filter(Boolean)
      .sort();
    return dates[0] || null;
  };

  const isLoading = !subcontractorResolved || loadingItems || loadingQuotes || loadingMaterials;

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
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
            <iframe
              srcDoc={previewScope.html}
              className="w-full h-full bg-white"
              title={previewScope.title}
            />
          </div>
        </div>
      )}
      {/* Header with Tabs */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            {activeTab === 'work' ? <Wrench className="w-5 h-5 text-primary" /> : <BarChart3 className="w-5 h-5 text-primary" />}
          </div>
          <div>
            <h1 className="text-xl font-bold">{activeTab === 'work' ? 'My Assigned Work' : 'Trade Availability'}</h1>
            <p className="text-sm text-muted-foreground">
              {user?.trade ? `Trade: ${user.trade}` : ''} · {activeTab === 'work' ? `${groupedByQuote.length} project${groupedByQuote.length !== 1 ? 's' : ''}` : 'Capacity planning view'}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant={activeTab === 'work' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setActiveTab('work')}
          >
            <Wrench className="w-4 h-4 mr-1" /> My Work
          </Button>
          <Button
            variant={activeTab === 'availability' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setActiveTab('availability')}
          >
            <BarChart3 className="w-4 h-4 mr-1" /> Availability
          </Button>
        </div>
      </div>

      {/* Summary KPI Bar — only show on work tab */}
      {activeTab === 'work' && groupedByQuote.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border bg-card p-4 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10"><ClipboardList className="w-4 h-4 text-primary" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Total Projects</p>
              <p className="text-xl font-bold">{groupedByQuote.length}</p>
            </div>
          </div>
          <div className="rounded-xl border bg-card p-4 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-emerald-100"><CheckCircle2 className="w-4 h-4 text-emerald-600" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Active Jobs</p>
              <p className="text-xl font-bold">{activeProjects.length}</p>
            </div>
          </div>
          <div className="rounded-xl border bg-card p-4 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-100"><Package className="w-4 h-4 text-blue-600" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Scope Items</p>
              <p className="text-xl font-bold">{assignedItems.length}</p>
            </div>
          </div>
          <div className="rounded-xl border bg-card p-4 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-100"><TrendingUp className="w-4 h-4 text-amber-600" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Materials Received</p>
              <p className="text-xl font-bold">{totalMaterials > 0 ? `${receivedMaterials}/${totalMaterials}` : '—'}</p>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'availability' ? (
        <ContractorAvailability subcontractor={resolvedSubcontractor} />
      ) : groupedByQuote.length === 0 ? (
        <Card className="p-10 text-center space-y-3">
          <Wrench className="w-10 h-10 text-muted-foreground mx-auto" />
          <p className="font-semibold text-foreground">No assignments found</p>
          <p className="text-sm text-muted-foreground">No scope items are currently assigned to your account.</p>
          <div className="mt-4 text-left bg-muted/50 rounded-lg p-4 text-xs text-muted-foreground space-y-1 max-w-sm mx-auto">
            <p className="font-semibold text-foreground text-sm mb-2">Diagnostic Info</p>
            <p><span className="font-medium">Logged in as:</span> {user?.full_name} ({user?.email})</p>
            <p><span className="font-medium">Matched subcontractor:</span> {resolvedSubcontractor?.name || <span className="text-destructive">None found</span>}</p>
            <p><span className="font-medium">Looking up assignments for:</span> <span className="font-mono bg-muted px-1 rounded">{contractorLookupName || '—'}</span></p>
            <p className="pt-1 text-muted-foreground">Make sure the service line item's "Assigned Contractor" name exactly matches the subcontractor company name above.</p>
          </div>
        </Card>
      ) : (
        groupedByQuote.map(({ quote, items, materials }) => {
          const statusConfig = STATUS_CONFIG[quote.status] || STATUS_CONFIG['In-progress'];
          const StatusIcon = statusConfig.icon;
          const jobStartDate = getJobStartDate(quote);
          const trades = [...new Set(items.map(i => i.assigned_contractor_trade).filter(Boolean))];
          const matReceived = materials.filter(m => m.received_on_site).length;
          const matTotal = materials.length;
          const matPct = matTotal > 0 ? Math.round((matReceived / matTotal) * 100) : null;
          return (
            <Card key={quote.id} className="overflow-hidden">
              {/* Project Header */}
              <div className="px-6 py-4 border-b bg-muted/30">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-semibold text-primary">{quote.quote_number}</span>
                      <span className="text-muted-foreground">·</span>
                      <span className="font-semibold text-foreground">{quote.renovation_type}</span>
                    </div>
                    <div className="flex items-center gap-4 mt-1 flex-wrap">
                      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <User className="w-3.5 h-3.5" />
                        {quote.customer_name}
                      </div>
                      {quote.customer_address && (
                        <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                          <MapPin className="w-3.5 h-3.5" />
                          {quote.customer_address}
                        </div>
                      )}
                      {jobStartDate && (
                        <div className="flex items-center gap-1.5 text-sm font-medium text-primary">
                          <Calendar className="w-3.5 h-3.5" />
                          Start: {format(new Date(jobStartDate + 'T12:00:00'), 'MMM d, yyyy')}
                        </div>
                      )}
                    </div>
                    {/* Scope + Materials summary row */}
                    <div className="flex items-center gap-2 mt-2.5 flex-wrap">
                      {trades.map(trade => {
                        const tc = SCOPE_COLORS[trade] || SCOPE_COLORS['Labour'];
                        const count = items.filter(i => i.assigned_contractor_trade === trade).length;
                        return (
                          <span key={trade} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${tc.bg} ${tc.text} ${tc.border}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${tc.dot}`} />
                            {trade} · {count} item{count !== 1 ? 's' : ''}
                          </span>
                        );
                      })}
                      {matTotal > 0 && (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                          <Package className="w-3 h-3" />
                          {matReceived}/{matTotal} materials received
                          {matPct !== null && (
                            <span className={`font-bold ${matPct === 100 ? 'text-emerald-600' : 'text-amber-600'}`}>({matPct}%)</span>
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${statusConfig.bg} ${statusConfig.color} shrink-0`}>
                    <StatusIcon className="w-3.5 h-3.5" />
                    {statusConfig.label}
                  </div>
                </div>
              </div>

              {/* Scope Items */}
              <div className="divide-y">
                {items.map((item, i) => {
                  const tradeColor = SCOPE_COLORS[item.assigned_contractor_trade] || SCOPE_COLORS['Labour'];
                  return (
                    <div key={item.id || i} className="px-6 py-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="font-semibold text-sm text-foreground">{item.line_item_name}</span>
                            {item.assigned_contractor_trade && (
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${tradeColor.bg} ${tradeColor.text} ${tradeColor.border}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${tradeColor.dot}`} />
                                {item.assigned_contractor_trade}
                              </span>
                            )}
                          </div>
                          {/* Trade-specific description */}
                          {(() => {
                            const trade = item.assigned_contractor_trade;
                            const tradeDesc =
                              trade === 'Labour' ? item.labour_description :
                              trade === 'Plumbing' ? item.plumbing_description :
                              trade === 'Electrical' ? item.electrical_description :
                              trade === 'HVAC' ? item.hvac_description :
                              item.description;
                            const desc = tradeDesc || item.scope_description || item.description;
                            return desc ? <p className="text-sm text-muted-foreground leading-relaxed">{desc}</p> : null;
                          })()}
                          {item.contractor_notes && (
                            <div className="mt-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-md text-sm text-amber-800">
                              <span className="font-semibold">Notes: </span>{item.contractor_notes}
                            </div>
                          )}
                          <InstallerAssignPicker
                            serviceLineItemId={item.id}
                            currentAssigneeName={item.assigned_contractor_name}
                            userFullName={user?.full_name}
                            userEmail={user?.email}
                            onAssigned={() => {
                              queryClient.invalidateQueries({ queryKey: ['contractorItems', user?.email] });
                            }}
                          />
                        </div>
                        <div className="text-right shrink-0">
                          {item.quantity > 1 && (
                            <span className="text-xs text-muted-foreground">Qty: {item.quantity}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Materials Section */}
              {(() => {
                const quoteMaterials = materials;
                if (quoteMaterials.length === 0) return null;
                return (
                  <div className="px-6 py-4 border-t bg-slate-50/60">
                    <div className="flex items-center gap-2 mb-3">
                      <Package className="w-4 h-4 text-slate-500" />
                      <span className="text-sm font-semibold text-slate-700">Materials</span>
                      <span className="text-xs text-muted-foreground">
                        ({quoteMaterials.filter(m => m.received_on_site).length}/{quoteMaterials.length} received)
                      </span>
                    </div>
                    <div className="space-y-2">
                      {quoteMaterials.map((mat) => (
                        <div key={mat.id} className={`flex items-center gap-3 px-3 py-2 rounded-lg border transition-colors ${mat.received_on_site ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-border'}`}>
                          <Checkbox
                            checked={!!mat.received_on_site}
                            onCheckedChange={(checked) => handleMaterialReceived(mat.id, checked)}
                          />
                          <div className="flex-1 min-w-0">
                            <span className={`text-sm font-medium ${mat.received_on_site ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                              {mat.material}
                            </span>
                            {mat.description && <p className="text-xs text-muted-foreground truncate">{mat.description}</p>}
                          </div>
                          {mat.quantity > 1 && <span className="text-xs text-muted-foreground shrink-0">Qty: {mat.quantity}</span>}
                          {mat.received_on_site && (
                            <span className="text-xs font-medium text-emerald-600 shrink-0">Received ✓</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Photos Section */}
              {(() => {
                const quotePhotos = allAttachments.filter(a => a.quote_id === quote.id);
                const isUploading = uploadingQuoteId === quote.id;
                return (
                  <div className="px-6 py-4 border-t">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <Camera className="w-4 h-4 text-slate-500" />
                        <span className="text-sm font-semibold text-slate-700">Site Photos</span>
                        {quotePhotos.length > 0 && (
                          <span className="text-xs text-muted-foreground">({quotePhotos.length})</span>
                        )}
                      </div>
                      <label className="cursor-pointer">
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={e => handlePhotoUpload(quote.id, e.target.files)}
                          disabled={isUploading}
                        />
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
                            <img
                              src={photo.file_url}
                              alt={photo.file_name}
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                              <a href={photo.file_url} target="_blank" rel="noopener noreferrer">
                                <Button variant="secondary" size="icon" className="h-7 w-7">
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </Button>
                              </a>
                              <Button
                                variant="destructive"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => handleDeletePhoto(photo.id)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Scope Documents Section */}
              {(() => {
                const quoteScopeLogs = scopeLogs.filter(l => l.quote_id === quote.id);
                if (quoteScopeLogs.length === 0) return null;
                return (
                  <div className="px-6 py-4 border-t bg-blue-50/40">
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
                              <p className="text-xs text-muted-foreground">
                                Sent {log.created_date ? format(new Date(log.created_date), 'MMM d, yyyy') : ''}
                              </p>
                            </div>
                            {html && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="gap-1.5 text-xs border-blue-300 text-blue-700 hover:bg-blue-50"
                                onClick={() => setPreviewScope({ html, title: log.subject })}
                              >
                                <FileText className="w-3.5 h-3.5" /> View
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Store/Rep Info Footer */}
              <div className="px-6 py-3 bg-muted/20 border-t flex flex-wrap gap-4 text-xs text-muted-foreground">
                {quote.store_name && <span>Store: <strong className="text-foreground">{quote.store_name}</strong></span>}
                {quote.sales_rep_name && <span>Sales Rep: <strong className="text-foreground">{quote.sales_rep_name}</strong></span>}
                {quote.sales_rep_phone && <span>📞 {quote.sales_rep_phone}</span>}
              </div>
            </Card>
          );
        })
      )}
    </div>
  );
}