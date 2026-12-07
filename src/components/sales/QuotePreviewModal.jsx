import React, { useEffect, useState, Suspense, lazy } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Loader2, ExternalLink, GitBranch, FileText, ArrowLeft, Eye } from 'lucide-react';
import { formatCurrency, getAddOnType, ADD_ON_TYPE_BADGES } from '@/lib/quoteUtils';
import QuoteLineItemsSectioned from '@/components/sales/QuoteLineItemsSectioned';
import { fetchCompleteRecords } from '@/lib/kpiFetch';
import { formatPersonName } from '@/lib/displayName';
import { useLanguage } from '@/lib/LanguageContext';
import { localizeQuoteNote } from '@/lib/i18n/quoteNoteFr';

// Lazy-load the full Quote Builder and Quote Preview so the summary-only path
// (and the standalone /quotes page that never opens this modal) doesn't pay
// for either of them until the user asks for them.
const QuoteBuilder = lazy(() => import('@/pages/QuoteBuilder'));
const QuotePreview = lazy(() => import('@/pages/QuotePreview'));

const STATUS_COLORS = {
  'New': 'bg-blue-50 text-blue-700 border-blue-200',
  'Pending': 'bg-amber-50 text-amber-700 border-amber-200',
  'Sent': 'bg-purple-50 text-purple-700 border-purple-200',
  'Sold': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Sold Paid in Full': 'bg-emerald-100 text-emerald-800 border-emerald-300',
  'Merged': 'bg-slate-100 text-slate-600 border-slate-200',
  'Cancelled': 'bg-red-50 text-red-600 border-red-200',
};

function MetaItem({ label, value }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">{label}</dt>
      <dd className="text-sm text-foreground truncate">{value || '—'}</dd>
    </div>
  );
}

function EmbeddedEditor({ quoteId, isAfs, onExit }) {
  return (
    <Suspense fallback={<div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-muted-foreground" /></div>}>
      <QuoteBuilder id={quoteId} afs={isAfs} embedded onExit={onExit} />
    </Suspense>
  );
}

function EmbeddedPreview({ quoteId, onExitToSummary }) {
  return (
    <Suspense fallback={<div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-muted-foreground" /></div>}>
      <QuotePreview id={quoteId} embedded onExit={onExitToSummary} />
    </Suspense>
  );
}

export default function QuotePreviewModal({ quoteId, onClose }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { label, formatDate, isFrench } = useLanguage();
  const [editorMode, setEditorMode] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [afsLaunch, setAfsLaunch] = useState(false);

  const { data: quote, isLoading } = useQuery({
    queryKey: ['quote-preview-modal', quoteId],
    queryFn: async () => base44.entities.Quote.get(quoteId),
    enabled: !!quoteId,
    staleTime: 30_000,
  });

  // Read the quote's lines the same way the Quote Builder and Quote Preview do
  // (fetchCompleteRecords): it pages until the quote is complete, and — unlike a
  // bare filter — it surfaces a failed read instead of handing back an empty
  // list, so a quote can never look like it has no services or materials.
  const {
    data: services = [],
    isLoading: servicesLoading,
    isError: servicesError,
    refetch: refetchServices,
  } = useQuery({
    queryKey: ['quote-preview-modal-services', quoteId],
    queryFn: () => fetchCompleteRecords('ServiceLineItem', { quote_id: quoteId }, { sort: 'sort_order' }),
    enabled: !!quoteId,
    staleTime: 30_000,
  });

  const {
    data: materials = [],
    isLoading: materialsLoading,
    isError: materialsError,
    refetch: refetchMaterials,
  } = useQuery({
    queryKey: ['quote-preview-modal-materials', quoteId],
    queryFn: () => fetchCompleteRecords('MaterialLineItem', { quote_id: quoteId }),
    enabled: !!quoteId,
    staleTime: 30_000,
  });

  // Reset editor/preview mode and invalidate the quotes list when the modal
  // closes so any edits made in the embedded editor are reflected on return.
  useEffect(() => {
    if (!quoteId) {
      setEditorMode(false);
      setPreviewMode(false);
      setAfsLaunch(false);
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
    }
  }, [quoteId, queryClient]);

  const open = !!quoteId;
  const isAfs = quote ? getAddOnType(quote) === 'afs' : false;
  // Material AFS is only offered on sold parent quotes (an AFS add-on child
  // uses "Update AFS" inside the editor instead).
  const isSold = !!quote && !quote.parent_quote_id && !isAfs
    && (quote.status === 'Sold' || quote.status === 'Sold Paid in Full');

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent
        className={
          (editorMode || previewMode)
            ? 'max-w-[96vw] w-[96vw] h-[94vh] max-h-[94vh] flex flex-col p-0 overflow-hidden'
            : 'max-w-3xl w-[95vw] flex flex-col max-h-[88vh] p-0'
        }
      >
        {editorMode ? (
          <>
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[#ddd4c7] bg-background shrink-0">
              <Button variant="ghost" size="sm" onClick={() => setEditorMode(false)} className="gap-1.5 -ml-2">
                <ArrowLeft className="w-4 h-4" /> {label('Back to summary')}
              </Button>
              <div className="text-xs text-muted-foreground truncate pr-10 mr-0.5">
                {quote ? `${label('Editing')} ${quote.quote_number}` : label('Loading…')}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">
              <EmbeddedEditor
                quoteId={quoteId}
                isAfs={isAfs || afsLaunch}
                onExit={(path) => {
                  // The builder's Preview action asks for the preview route; show it
                  // inline in this dialog instead of leaving to a separate page.
                  if (typeof path === 'string' && path.startsWith('/quote-preview/')) {
                    setEditorMode(false);
                    setPreviewMode(true);
                  } else {
                    setEditorMode(false);
                    setAfsLaunch(false);
                  }
                }}
              />
            </div>
          </>
        ) : previewMode ? (
          <>
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[#ddd4c7] bg-background shrink-0">
              <Button variant="ghost" size="sm" onClick={() => setPreviewMode(false)} className="gap-1.5 -ml-2">
                <ArrowLeft className="w-4 h-4" /> {label('Back to summary')}
              </Button>
              <div className="text-xs text-muted-foreground truncate pr-10 mr-0.5">
                {quote ? `${label('Previewing')} ${quote.quote_number}` : label('Loading…')}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">
              <EmbeddedPreview quoteId={quoteId} onExitToSummary={(path) => {
                if (typeof path === 'string' && path.startsWith('/quote/')) {
                  setPreviewMode(false);
                  setEditorMode(true);
                } else {
                  setPreviewMode(false);
                }
              }} />
            </div>
          </>
        ) : (
          <>
            <DialogHeader className="px-6 pt-6 pb-4 border-b border-[#ddd4c7]">
              <DialogTitle className="flex items-center gap-2 flex-wrap text-lg">
                {isLoading ? (
                  <span className="text-muted-foreground">{label('Loading quote…')}</span>
                ) : quote ? (
                  <>
                    <FileText className="w-5 h-5 text-primary" />
                    <span className="font-mono text-primary">{quote.quote_number}</span>
                    {quote.status && (
                      <Badge variant="outline" className={`text-xs ${STATUS_COLORS[quote.status] || ''}`}>{label(quote.status)}</Badge>
                    )}
                    {(() => {
                      const type = getAddOnType(quote);
                      if (!type) return null;
                      const b = ADD_ON_TYPE_BADGES[type];
                      return <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${b.cls}`}>{b.label}</span>;
                    })()}
                  </>
                ) : (
                  <span className="text-muted-foreground">{label('Quote not found')}</span>
                )}
              </DialogTitle>
            </DialogHeader>

            {isLoading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="w-7 h-7 animate-spin text-muted-foreground" />
              </div>
            ) : !quote ? (
              <div className="px-6 py-16 text-center text-sm text-muted-foreground">{label('This quote could not be loaded.')}</div>
            ) : (
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
                {/* Customer + meta */}
                <div>
                  <h3 className="text-base font-bold text-foreground mb-3">{quote.customer_name || label('Unknown customer')}</h3>
                  <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3">
                    <MetaItem label={label('Renovation')} value={label(quote.renovation_type)} />
                    <MetaItem label={label('Region')} value={label(quote.region)} />
                    <MetaItem label={label('Sales Rep')} value={formatPersonName(quote.sales_rep_name)} />
                    <MetaItem label={label('Quote Date')} value={formatDate(quote.quote_date)} />
                    <MetaItem label={label('Site Visit')} value={formatDate(quote.site_visit_date)} />
                    <MetaItem label={label('Store')} value={quote.store_number ? `#${quote.store_number}` : null} />
                  </dl>
                  {(quote.customer_email || quote.customer_phone || quote.customer_address) && (
                    <div className="mt-3 text-sm text-muted-foreground space-y-0.5">
                      {quote.customer_email && <div className="truncate">{quote.customer_email}</div>}
                      {quote.customer_phone && <div>{quote.customer_phone}</div>}
                      {quote.customer_address && <div className="truncate">{quote.customer_address}</div>}
                    </div>
                  )}
                </div>

                {/* Line items — grouped by renovation section when more than one */}
                <QuoteLineItemsSectioned
                  quote={quote}
                  services={services}
                  materials={materials}
                  loading={servicesLoading || materialsLoading}
                  error={servicesError || materialsError}
                  onRetry={() => { refetchServices(); refetchMaterials(); }}
                />

                {/* Notes */}
                {quote.notes && (
                  <div>
                    <h4 className="text-sm font-bold text-foreground mb-1">{label('Notes')}</h4>
                    <p className="text-sm text-muted-foreground whitespace-pre-wrap">{localizeQuoteNote(quote.notes, isFrench)}</p>
                  </div>
                )}
              </div>
            )}

            {quote && (
              <DialogFooter className="px-6 py-4 border-t border-[#ddd4c7] flex items-center justify-between gap-3">
                <div className="text-sm">
                  <span className="text-muted-foreground">{label('Total:')} </span>
                  <span className="font-bold text-foreground">{formatCurrency(quote.total || 0)}</span>
                  {quote.subtotal != null && quote.subtotal !== quote.total && (
                    <span className="text-xs text-muted-foreground ml-2">({formatCurrency(quote.subtotal)} {label('before tax')})</span>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={onClose}>{label('Close')}</Button>
                  {isSold && (
                    <Button
                      onClick={() => { setAfsLaunch(true); setEditorMode(true); }}
                      className="gap-2 rounded-full bg-[#088755] text-white hover:bg-[#088755]/90"
                      title={label('Open the Material AFS / add-on / credits panel for this sold job')}
                    >
                      <GitBranch className="w-4 h-4" /> {label('Material AFS')}
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => setPreviewMode(true)} className="gap-2">
                    <Eye className="w-4 h-4" /> {label('Preview')}
                  </Button>
                  <Button onClick={() => { setAfsLaunch(false); setEditorMode(true); }} className="gap-2">
                    <ExternalLink className="w-4 h-4" /> {label('Open full editor')}
                  </Button>
                </div>
              </DialogFooter>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}