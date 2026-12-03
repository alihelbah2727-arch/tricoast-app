import React, { useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Package, Camera, Loader2, ExternalLink, Trash2, ChevronDown, MessageSquare } from 'lucide-react';
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '@/components/ui/collapsible';
import JobNotesThread from '@/components/contractors/JobNotesThread';
import JobDocuments from '@/components/contractors/JobDocuments';
import JobInstallerScopeSection from '@/components/contractors/JobInstallerScopeSection';
import InstallerPricingSummary from '@/components/contractors/InstallerPricingSummary';
import JobCompletionChecklist from '@/components/contractors/JobCompletionChecklist';
import DailyWorkLog from '@/components/contractors/DailyWorkLog';
import JobInvoiceSection from '@/components/contractors/JobInvoiceSection';
import JobIssueReporter from '@/components/contractors/JobIssueReporter';
import JobRoughMaterials from '@/components/contractors/JobRoughMaterials';
import JobOverviewPanel from '@/components/contractors/JobOverviewPanel';
import { isSiteCapturePhoto } from '@/lib/jobAttachments';
import ScopeChangePanel from '@/components/shared/ScopeChangePanel';
import ScopeReviewAckStatus from '@/components/shared/ScopeReviewAckStatus';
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
  hideInstallerSections = false,
}) {
  const queryClient = useQueryClient();
  const [messagesOpen, setMessagesOpen] = useState(false);
  const messagesRef = useRef(null);

  const openMessages = () => {
    setMessagesOpen(true);
    messagesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const items = assignedItems.filter(i => i.quote_id === quote.id);

  // Trades this contractor holds on the job. Scheduling can assign a trade from
  // the job's trade cards (quote.trade_contractors) or from a trade's scope card,
  // which saves the contractor onto that trade's line items — both count.
  const assignedTrades = useMemo(() => {
    const trades = new Set(
      Object.entries(quote.trade_contractors || {})
        .filter(([, name]) => name && name.toLowerCase() === contractorLookupName?.toLowerCase())
        .map(([trade]) => trade)
    );
    items
      .filter(item => (item.assigned_contractor_name || '').toLowerCase() === contractorLookupName?.toLowerCase())
      .forEach(item => {
        const cat = item.service_type || item.category || '';
        const trade = item.assigned_contractor_trade
          || (['Plumbing', 'Electrical', 'HVAC'].includes(cat) ? cat : 'Labour');
        trades.add(trade);
      });
    return Array.from(trades);
  }, [quote.trade_contractors, contractorLookupName, items]);
  // Scope items this contractor owns — anything unassigned stays in, so a trade
  // assigned from the trade cards still shows its full scope.
  const scopeItems = items.filter(item => {
    const name = (item.assigned_contractor_name || '').toLowerCase();
    return !name || name === contractorLookupName?.toLowerCase();
  });
  const quoteMaterials = allMaterials.filter(m => m.quote_id === quote.id && m.material);
  // Site Capture holds only the images captured on site — project photos and
  // documents attached from the Quote Builder stay in Project Documents & Materials.
  const quotePhotos = allAttachments.filter(a => a.quote_id === quote.id && isSiteCapturePhoto(a));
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
      <JobOverviewPanel quote={quote} allMaterials={allMaterials} hideNotes={hideInstallerSections} />

      {!hideInstallerSections && (
        <>
          {/* Scope of work, installer, document options, send and share link — one section */}
          <JobInstallerScopeSection quote={quote} assignedTrades={assignedTrades} resolvedSubcontractor={resolvedSubcontractor} items={scopeItems} />

          {/* Scope review acknowledgement — confirm you have reviewed this job's scope */}
          <div className="px-5 py-3 border-b">
            <ScopeReviewAckStatus quote={quote} />
          </div>
        </>
      )}

      {/* What changed after sold — so the trade sees the revised scope */}
      <div className="px-5 pt-3">
        <ScopeChangePanel quote={quote} showLink={false} />
      </div>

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
            <span className="text-sm font-semibold text-slate-700">Site Capture</span>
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
          <p className="text-xs text-muted-foreground">No site photos captured yet. Use Upload Photo to capture images on site.</p>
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

      {/* Invoice this job without leaving it */}
      <JobInvoiceSection quote={quote} assignedTrades={assignedTrades} contractorEmail={contractorEmail} contractorName={contractorLookupName} />

      {/* Pricing scheduling set for each trade, applied to installer assignments */}
      <InstallerPricingSummary quote={quote} assignedTrades={assignedTrades} />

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

    </div>
  );
}