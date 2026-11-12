import React, { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Package, Camera, Loader2, ExternalLink, Trash2, ChevronDown, ClipboardList, MessageSquare, Eye } from 'lucide-react';
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '@/components/ui/collapsible';
import JobNotesThread from '@/components/contractors/JobNotesThread';
import JobDocuments from '@/components/contractors/JobDocuments';
import JobInstallerAssigner from '@/components/contractors/JobInstallerAssigner';
import InstallerScopeLinkPanel from '@/components/contractors/InstallerScopeLinkPanel';
import InstallerPricingSummary from '@/components/contractors/InstallerPricingSummary';
import JobCompletionChecklist from '@/components/contractors/JobCompletionChecklist';
import DailyWorkLog from '@/components/contractors/DailyWorkLog';
import JobIssueReporter from '@/components/contractors/JobIssueReporter';
import JobRoughMaterials from '@/components/contractors/JobRoughMaterials';
import JobOverviewPanel from '@/components/contractors/JobOverviewPanel';
import ScopeChangePanel from '@/components/shared/ScopeChangePanel';
import InstallerScopePreviewDialog from '@/components/contractors/InstallerScopePreviewDialog';
import { useTradeInstallerPricing } from '@/lib/useTradeInstallerPricing';

const SCOPE_COLORS = {
  Labour: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', dot: 'bg-amber-500' },
  Plumbing: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200', dot: 'bg-blue-500' },
  Electrical: { bg: 'bg-yellow-50', text: 'text-yellow-700', border: 'border-yellow-200', dot: 'bg-yellow-500' },
  HVAC: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', dot: 'bg-emerald-500' },
};

export default function ContractorJobDetail({
  quote,
  assignedItems,
  allMaterials,
  allAttachments,
  scopeLogs,
  contractorLookupName,
  contractorEmail,
  resolvedSubcontractor,
  uploadingQuoteId,
  handlePhotoUpload,
  handleDeletePhoto,
  setPreviewScope,
  handleToggleRequired,
}) {
  const queryClient = useQueryClient();
  const [messagesOpen, setMessagesOpen] = useState(false);
  const messagesRef = useRef(null);
  const [previewTrade, setPreviewTrade] = useState(null);
  // Pricing options scheduling set for each trade of this job.
  const { byTrade: installerPricing } = useTradeInstallerPricing(quote?.id);

  const openMessages = () => {
    setMessagesOpen(true);
    messagesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const assignedTrades = Object.entries(quote.trade_contractors || {})
    .filter(([, name]) => name && name.toLowerCase() === contractorLookupName?.toLowerCase())
    .map(([trade]) => trade);
  const items = assignedItems.filter(i => i.quote_id === quote.id);
  const quoteMaterials = allMaterials.filter(m => m.quote_id === quote.id && m.material);
  const quotePhotos = allAttachments.filter(a => a.quote_id === quote.id);
  const isUploading = uploadingQuoteId === quote.id;

  const handleMaterialReceived = async (materialId, checked) => {
    await base44.entities.MaterialLineItem.update(materialId, { received_on_site: checked });
    queryClient.invalidateQueries({ queryKey: ['contractorMaterials'] });
  };

  return (
    <div className="space-y-0">
      {/* Sticky quick access to Job Messages */}
      <div className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b bg-card/95 px-5 py-2 backdrop-blur">
        <span className="text-[11px] text-muted-foreground">Sections are collapsed — tap a heading to open it</span>
        <Button
          size="sm"
          className="h-8 gap-1.5 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shrink-0"
          onClick={openMessages}
        >
          <MessageSquare className="w-3.5 h-3.5" /> Job Messages
        </Button>
      </div>

      {/* Header summary */}
      <div className="px-5 py-4 border-b bg-secondary/5">
        <div className="flex items-center gap-2 flex-wrap mb-1">
          <span className="font-mono text-sm font-bold text-primary">{quote.quote_number}</span>
          <span className="text-muted-foreground text-xs">·</span>
          <span className="text-sm font-semibold text-foreground">{quote.customer_name}</span>
          {quote.renovation_type && (
            <span className="text-xs text-muted-foreground">{quote.renovation_type}</span>
          )}
        </div>
        {quote.customer_address && (
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <span>{quote.customer_address}</span>
          </div>
        )}
      </div>

      {/* Job Overview */}
      <JobOverviewPanel quote={quote} allMaterials={allMaterials} />

      {/* What changed after sold — so the trade sees the revised scope */}
      <div className="px-5 pt-3">
        <ScopeChangePanel quote={quote} showLink={false} />
      </div>

      {/* Scope Items */}
      <Collapsible className="border-t">
        <CollapsibleTrigger className="flex w-full items-center gap-2 px-5 py-3 text-left hover:bg-muted/20 transition-colors">
          <ClipboardList className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-slate-700">Scope of Work</span>
          <span className="text-xs text-muted-foreground">
            ({assignedTrades.length} trade{assignedTrades.length !== 1 ? 's' : ''})
          </span>
          <ChevronDown className="w-4 h-4 text-slate-500 ml-auto [[data-state=open]_&]:rotate-180 transition-transform" />
        </CollapsibleTrigger>
        <CollapsibleContent>
        <div className="px-5 pb-4 divide-y">
        {assignedTrades.length === 0 && (
          <p className="text-sm text-muted-foreground italic py-4">No trade assignments for this job yet.</p>
        )}
        {assignedTrades.map(trade => {
          const tradeColor = SCOPE_COLORS[trade] || SCOPE_COLORS['Labour'];
          const tradeItems = items.filter(s => {
            const cat = s.service_type || s.category || '';
            if (trade === 'Labour') return !['Plumbing', 'Electrical', 'HVAC'].includes(cat);
            return cat === trade;
          });
          const descField = trade === 'Labour' ? 'labour_description' : trade === 'Plumbing' ? 'plumbing_description' : trade === 'Electrical' ? 'electrical_description' : 'hvac_description';
          return (
            <div key={trade} className="py-4 first:pt-0">
              <div className="flex items-center gap-2 mb-3">
                <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${tradeColor.bg} ${tradeColor.text} ${tradeColor.border}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${tradeColor.dot}`} />
                  {trade} Scope
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewTrade(trade)}
                  className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <Eye className="w-3.5 h-3.5" /> Preview document
                </button>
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
        </CollapsibleContent>
      </Collapsible>

      {/* Finished Materials */}
      {quoteMaterials.length > 0 && (
        <Collapsible className="px-5 py-4 border-t bg-slate-50/60">
          <CollapsibleTrigger className="flex items-center gap-2 mb-3 w-full text-left">
            <Package className="w-4 h-4 text-slate-500" />
            <span className="text-sm font-semibold text-slate-700">Finished Materials</span>
            <span className="text-xs text-muted-foreground">({quoteMaterials.filter(m => m.received_on_site).length}/{quoteMaterials.length} received)</span>
            <ChevronDown className="w-4 h-4 text-slate-500 ml-auto [[data-state=open]_&]:rotate-180 transition-transform" />
          </CollapsibleTrigger>
          <CollapsibleContent>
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
          </CollapsibleContent>
        </Collapsible>
      )}

      {/* Rough Materials List */}
      <div className="px-5 pt-2 pb-1 border-t bg-slate-50/60">
        <JobRoughMaterials quoteId={quote.id} />
      </div>

      {/* Photos */}
      <Collapsible className="px-5 py-4 border-t">
        <div className="flex items-center justify-between mb-3">
          <CollapsibleTrigger className="flex items-center gap-2 text-left">
            <Camera className="w-4 h-4 text-slate-500" />
            <span className="text-sm font-semibold text-slate-700">Site Photos</span>
            {quotePhotos.length > 0 && <span className="text-xs text-muted-foreground">({quotePhotos.length})</span>}
            <ChevronDown className="w-4 h-4 text-slate-500 [[data-state=open]_&]:rotate-180 transition-transform" />
          </CollapsibleTrigger>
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
        <CollapsibleContent>
        {quotePhotos.length === 0 ? (
          <p className="text-xs text-muted-foreground">No photos uploaded yet.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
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
        </CollapsibleContent>
      </Collapsible>

      {/* Issue / Deficiency Reporting */}
      <JobIssueReporter
        quoteId={quote.id}
        quoteNumber={quote.quote_number}
        customerName={quote.customer_name}
        contractorEmail={contractorEmail}
        contractorName={contractorLookupName}
      />

      {/* Job Completion Checklist */}
      <JobCompletionChecklist quoteId={quote.id} quoteNumber={quote.quote_number} customerName={quote.customer_name} contractorEmail={contractorEmail} contractorName={contractorLookupName} quote={quote} />

      {/* Daily Work Log */}
      <DailyWorkLog quoteId={quote.id} quoteNumber={quote.quote_number} assignedTrades={assignedTrades} contractorEmail={contractorEmail} contractorName={contractorLookupName} />

      {/* Pricing scheduling set for each trade, applied to installer assignments */}
      <InstallerPricingSummary quote={quote} assignedTrades={assignedTrades} />

      {/* Installer Assignment */}
      <JobInstallerAssigner quote={quote} assignedTrades={assignedTrades} resolvedSubcontractor={resolvedSubcontractor} />

      {/* Share a trade scope link with an installer, priced as scheduling set it */}
      <InstallerScopeLinkPanel quote={quote} assignedTrades={assignedTrades} resolvedSubcontractor={resolvedSubcontractor} />

      {/* Project Documents */}
      <JobDocuments quoteId={quote.id} quoteNumber={quote.quote_number} contractorEmail={contractorEmail} />

      {/* Job Messages Thread */}
      <div ref={messagesRef} className="scroll-mt-12">
        <JobNotesThread
          quoteId={quote.id}
          quoteNumber={quote.quote_number}
          open={messagesOpen}
          onOpenChange={setMessagesOpen}
        />
      </div>

      {/* Footer */}
      <div className="px-5 py-3 bg-muted/20 border-t flex flex-wrap gap-4 text-xs text-muted-foreground">
        {quote.store_name && <span>Store: <strong className="text-foreground">{quote.store_name}</strong></span>}
        {quote.sales_rep_name && <span>Sales Rep: <strong className="text-foreground">{quote.sales_rep_name}</strong></span>}
        {quote.sales_rep_phone && <span>📞 {quote.sales_rep_phone}</span>}
      </div>

      {previewTrade && (
        <InstallerScopePreviewDialog
          open
          onClose={() => setPreviewTrade(null)}
          quote={quote}
          trade={previewTrade}
          options={installerPricing[previewTrade]?.pricing_options || installerPricing[previewTrade]?.pricing_mode}
          installerName={quote.job_installers?.[previewTrade] || ''}
        />
      )}
    </div>
  );
}