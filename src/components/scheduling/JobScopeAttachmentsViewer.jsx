import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Loader2, Paperclip, FileText, ImageIcon, PenLine, ExternalLink, Eye, Package } from 'lucide-react';
import AttachmentLightbox from '@/components/quote/AttachmentLightbox';
import { getScopeDesc, getItemTrade } from '@/lib/getScopeDesc';
import { formatCurrency } from '@/lib/quoteUtils';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const TRADE_STYLES = {
  Labour: 'border-red-200 bg-red-50 text-red-700',
  Plumbing: 'border-violet-200 bg-violet-50 text-violet-700',
  Electrical: 'border-orange-200 bg-orange-50 text-orange-700',
  HVAC: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  Other: 'border-slate-200 bg-slate-50 text-slate-700',
};

const ATT_TYPE_CONFIG = {
  Drawing: { label: 'Drawing', icon: PenLine, color: 'text-blue-600 bg-blue-50' },
  Photo: { label: 'Photo', icon: ImageIcon, color: 'text-emerald-600 bg-emerald-50' },
  Material: { label: 'Material', icon: Package, color: 'text-amber-700 bg-amber-50' },
  Other: { label: 'Other', icon: FileText, color: 'text-slate-600 bg-slate-100' },
};

function isImageAtt(att) {
  return att.file_type?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(att.file_name || '');
}

export default function JobScopeAttachmentsViewer({ quote, open, onOpenChange }) {
  const [tab, setTab] = useState('scope');
  const [lightboxIndex, setLightboxIndex] = useState(null);

  const { data: attachments = [], isLoading: loadingAtt } = useQuery({
    queryKey: ['pm-attachments', quote?.id],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: quote.id }),
    enabled: !!quote?.id && open,
  });

  const { data: serviceLines = [], isLoading: loadingSvc } = useQuery({
    queryKey: ['pm-service-lines', quote?.id],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: quote.id }),
    enabled: !!quote?.id && open,
  });

  const { data: scopeLines = [], isLoading: loadingScope } = useQuery({
    queryKey: ['pm-scope-lines', quote?.id],
    queryFn: () => base44.entities.ScopeLineItem.filter({ quote_id: quote.id }),
    enabled: !!quote?.id && open,
  });

  const { data: materialLines = [], isLoading: loadingMat } = useQuery({
    queryKey: ['pm-material-lines', quote?.id],
    queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: quote.id }),
    enabled: !!quote?.id && open,
  });

  const grouped = useMemo(() => {
    const groups = {};
    TRADES.forEach(t => { groups[t] = []; });
    groups.Other = [];

    serviceLines.forEach(s => {
      const trade = getItemTrade(s) || 'Other';
      if (!groups[trade]) groups[trade] = [];
      const price = s.scope_labour_prices?.[trade] || 0;
      groups[trade].push({
        id: s.id,
        name: s.line_item_name || s.description || 'Untitled',
        desc: getScopeDesc(s, trade),
        qty: s.quantity || 1,
        unitPrice: price,
        contractor: s.assigned_contractor_name,
      });
    });

    scopeLines.forEach(s => {
      const trade = s.trade || 'Other';
      if (!groups[trade]) groups[trade] = [];
      const price = s.scope_labour_prices?.[trade] || 0;
      groups[trade].push({
        id: s.id,
        name: s.line_item_name || s.description || 'Untitled',
        desc: getScopeDesc(s, trade) || s.description || '',
        qty: s.quantity || 1,
        unitPrice: price,
        contractor: s.assigned_contractor_name,
      });
    });

    // Remove empty trades
    return Object.fromEntries(Object.entries(groups).filter(([, items]) => items.length > 0));
  }, [serviceLines, scopeLines]);

  const loading = loadingAtt || loadingSvc || loadingScope || loadingMat;
  const totalScopeItems = Object.values(grouped).reduce((n, arr) => n + arr.length, 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-4xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary" />
            Scope & Attachments — {quote?.customer_name}
            <span className="text-sm font-normal text-muted-foreground ml-1">{quote?.quote_number}</span>
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-7 h-7 border-2 border-muted border-t-primary rounded-full animate-spin" />
          </div>
        ) : (
          <Tabs value={tab} onValueChange={setTab} className="flex-1 flex flex-col min-h-0">
            <TabsList className="grid w-full grid-cols-3 max-w-md">
              <TabsTrigger value="scope" className="text-xs">Scope of Work</TabsTrigger>
              <TabsTrigger value="materials" className="text-xs">Finished Materials ({materialLines.length})</TabsTrigger>
              <TabsTrigger value="attachments" className="text-xs">Attachments ({attachments.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="scope" className="flex-1 overflow-y-auto mt-3 pr-1">
              {totalScopeItems === 0 && !quote?.optional_line_items ? (
                <p className="text-sm text-muted-foreground text-center py-8">No scope of work items found for this job.</p>
              ) : (
                <div className="space-y-4">
                  {Object.entries(grouped).map(([trade, items]) => (
                    <div key={trade} className="rounded-lg border border-border overflow-hidden">
                      <div className={`px-3 py-2 text-xs font-semibold uppercase tracking-wide border-b ${TRADE_STYLES[trade] || TRADE_STYLES.Other}`}>
                        {trade} · {items.length} item{items.length !== 1 ? 's' : ''}
                      </div>
                      <div className="divide-y divide-border/50">
                        {items.map(it => (
                          <div key={it.id} className="px-3 py-2 flex items-start gap-3 bg-card">
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium">{it.name}</p>
                              {it.desc && it.desc !== it.name && (
                                <p className="text-xs text-muted-foreground mt-0.5 whitespace-pre-wrap">{it.desc}</p>
                              )}
                              {it.contractor && (
                                <p className="text-xs text-muted-foreground mt-0.5">Contractor: {it.contractor}</p>
                              )}
                            </div>
                            <div className="text-right shrink-0 text-xs">
                              <p className="text-muted-foreground">Qty {it.qty}</p>
                              {it.unitPrice > 0 && <p className="font-semibold">{formatCurrency(it.unitPrice)}</p>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  {quote?.optional_line_items && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                      <p className="text-xs font-semibold text-amber-800 uppercase tracking-wide mb-1">Optional Line Items</p>
                      <p className="text-sm text-amber-900 whitespace-pre-wrap">{quote.optional_line_items}</p>
                    </div>
                  )}

                  {quote?.after_sold_notes && (
                    <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
                      <p className="text-xs font-semibold text-blue-800 uppercase tracking-wide mb-1">After-Sold Notes (scope changes)</p>
                      <p className="text-sm text-blue-900 whitespace-pre-wrap">{quote.after_sold_notes}</p>
                    </div>
                  )}
                </div>
              )}
            </TabsContent>

            <TabsContent value="materials" className="flex-1 overflow-y-auto mt-3 pr-1">
              {materialLines.length === 0 ? (
                <div className="text-center py-8">
                  <Package className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">No finished materials found for this job.</p>
                </div>
              ) : (
                <div className="rounded-lg border border-border overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="text-left px-3 py-2 font-semibold">Material</th>
                        <th className="text-left px-3 py-2 font-semibold">Vendor</th>
                        <th className="text-right px-3 py-2 font-semibold">Qty</th>
                        <th className="text-right px-3 py-2 font-semibold">Unit $</th>
                        <th className="text-right px-3 py-2 font-semibold">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {materialLines.map(m => (
                        <tr key={m.id} className="bg-card">
                          <td className="px-3 py-2">
                            <p className="font-medium">{m.material || m.description || 'Untitled'}</p>
                            {m.sku && <p className="text-xs text-muted-foreground">SKU: {m.sku}</p>}
                            {m.description && m.description !== m.material && (
                              <p className="text-xs text-muted-foreground mt-0.5">{m.description}</p>
                            )}
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">{m.vendor_name || '—'}</td>
                          <td className="px-3 py-2 text-right text-muted-foreground">{m.quantity || 0} {m.qty_unit || ''}</td>
                          <td className="px-3 py-2 text-right">{formatCurrency(m.unit_price || 0)}</td>
                          <td className="px-3 py-2 text-right font-semibold">{formatCurrency((m.quantity || 0) * (m.unit_price || 0))}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-muted/30 border-t-2 border-border">
                      <tr>
                        <td colSpan={4} className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">Total</td>
                        <td className="px-3 py-2 text-right font-bold">
                          {formatCurrency(materialLines.reduce((sum, m) => sum + (m.quantity || 0) * (m.unit_price || 0), 0))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </TabsContent>

            <TabsContent value="attachments" className="flex-1 overflow-y-auto mt-3 pr-1">
              {attachments.length === 0 ? (
                <div className="text-center py-8">
                  <Paperclip className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">No attachments uploaded for this job.</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {attachments.map((att, idx) => {
                    const cfg = ATT_TYPE_CONFIG[att.attachment_type] || ATT_TYPE_CONFIG.Other;
                    const Icon = cfg.icon;
                    return (
                      <div key={att.id} className="rounded-lg border border-border overflow-hidden bg-card flex flex-col" title={att.file_name}>
                        <button
                          onClick={() => setLightboxIndex(idx)}
                          className="aspect-video w-full bg-muted/30 flex items-center justify-center hover:bg-muted/60 transition-colors"
                          title={att.file_name}
                        >
                          {isImageAtt(att) ? (
                            <img src={att.file_url} alt={att.file_name} className="w-full h-full object-cover" />
                          ) : (
                            <FileText className="w-8 h-8 text-muted-foreground" />
                          )}
                        </button>
                        <div className="p-2 flex flex-col gap-1 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${cfg.color}`}>
                              <Icon className="w-3 h-3" />{cfg.label}
                            </span>
                          </div>
                          <p className="text-xs font-medium truncate" title={att.file_name}>{att.file_name}</p>
                          <div className="flex items-center gap-1 mt-auto">
                            <button
                              onClick={() => setLightboxIndex(idx)}
                              className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                              title="Preview"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <a href={att.file_url} target="_blank" rel="noopener noreferrer" className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground" title="Open">
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </TabsContent>
          </Tabs>
        )}

        {lightboxIndex !== null && (
          <AttachmentLightbox
            attachments={attachments}
            startIndex={lightboxIndex}
            onClose={() => setLightboxIndex(null)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}