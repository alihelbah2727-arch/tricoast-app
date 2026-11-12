import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { FileText, Download, ChevronDown, ChevronUp, Loader2, ExternalLink, Package, ShoppingCart, ImageIcon, PenLine } from 'lucide-react';
import { isImageFile } from '@/lib/jobAttachments';

const ATT_TAG_META = {
  Drawing: { label: 'Drawing', icon: PenLine, color: 'text-blue-700 bg-blue-50' },
  Photo: { label: 'Photo', icon: ImageIcon, color: 'text-emerald-700 bg-emerald-50' },
  Material: { label: 'Material', icon: Package, color: 'text-amber-700 bg-amber-50' },
  Other: { label: 'Document', icon: FileText, color: 'text-slate-700 bg-slate-100' },
};
import { format } from 'date-fns';

export default function JobDocuments({ quoteId, quoteNumber, contractorEmail }) {
  const [open, setOpen] = useState(false);

  // Fetch all non-photo attachments for this quote
  const { data: attachments = [], isLoading: loadingAttachments } = useQuery({
    queryKey: ['job-docs-attachments', quoteId],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: quoteId }),
    enabled: !!quoteId && open,
  });

  // Fetch scope email logs sent to this contractor
  const { data: scopeLogs = [], isLoading: loadingScopes } = useQuery({
    queryKey: ['job-docs-scopes', quoteId, contractorEmail],
    queryFn: async () => {
      if (!contractorEmail) return [];
      const logs = await base44.entities.EmailLog.filter({ quote_id: quoteId, type: 'scope', recipient_email: contractorEmail });
      return logs.filter(l => l.status === 'success');
    },
    enabled: !!quoteId && !!contractorEmail && open,
  });

  // Signed contract uploads
  const { data: contractLogs = [], isLoading: loadingContracts } = useQuery({
    queryKey: ['job-docs-contracts', quoteId],
    queryFn: () => base44.entities.SignedContractUploadLog ? base44.entities.SignedContractUploadLog.filter({ quote_id: quoteId }) : Promise.resolve([]),
    enabled: !!quoteId && open,
  });

  // Material orders (POs) for this quote
  const { data: materialOrders = [], isLoading: loadingOrders } = useQuery({
    queryKey: ['job-docs-pos', quoteId],
    queryFn: () => base44.entities.MaterialOrder.filter({ quote_id: quoteId }, '-order_date', 20),
    enabled: !!quoteId && open,
  });

  // Material line items for all orders
  const orderIds = materialOrders.map(o => o.id);
  const { data: materialItems = [], isLoading: loadingItems } = useQuery({
    queryKey: ['job-docs-material-items', orderIds.join(',')],
    queryFn: () => Promise.all(orderIds.map(oid => base44.entities.MaterialLineItem.filter({ material_order_id: oid }))).then(r => r.flat()),
    enabled: orderIds.length > 0 && open,
  });

  const isLoading = loadingAttachments || loadingScopes || loadingContracts || loadingOrders || loadingItems;

  // Build a unified document list
  const docs = [];

  // Scope PDF email logs (with PDF URL or viewable HTML)
  scopeLogs.forEach(log => {
    let trade = null, versionLabel = null, pdfUrl = null, htmlContent = null;
    try {
      const d = JSON.parse(log.details || '{}');
      trade = d.trade;
      versionLabel = d.versionLabel;
      pdfUrl = d.pdfUrl;
      htmlContent = d.htmlContent;
    } catch {}
    const label = [versionLabel, trade ? `${trade} Scope` : 'Scope'].filter(Boolean).join(' — ');
    docs.push({
      id: `scope-${log.id}`,
      label,
      subtitle: log.created_date ? `Sent ${format(new Date(log.created_date), 'MMM d, yyyy')}` : 'Scope PDF',
      type: 'scope',
      url: pdfUrl || null,
      html: htmlContent || null,
    });
  });

  // Every Quote Builder attachment (photos, drawings and files) — Photos & Drawings section
  attachments
    .filter(a => a.file_url)
    .forEach(a => {
      docs.push({
        id: `att-${a.id}`,
        label: a.file_name || 'Document',
        subtitle: a.created_date ? format(new Date(a.created_date), 'MMM d, yyyy') : 'Attachment',
        type: 'attachment',
        attachment_type: a.attachment_type,
        url: a.file_url,
        html: null,
      });
    });

  // Signed contract uploads
  contractLogs.forEach(log => {
    if (log.file_url) {
      docs.push({
        id: `contract-${log.id}`,
        label: 'Signed Contract',
        subtitle: log.uploaded_date ? format(new Date(log.uploaded_date), 'MMM d, yyyy') : 'Contract',
        type: 'contract',
        url: log.file_url,
        html: null,
      });
    }
  });

  const scopeDocs = docs.filter(d => d.type === 'scope');
  const photosAndDrawings = docs.filter(d => d.type === 'attachment');
  const contractDocs = docs.filter(d => d.type === 'contract');

  const PO_STATUS_STYLES = {
    Pending:  'bg-amber-50 text-amber-700 border-amber-200',
    Ordered:  'bg-blue-50 text-blue-700 border-blue-200',
    Received: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  };

  const renderDoc = (doc) => {
    const tagMeta = ATT_TAG_META[doc.attachment_type] || ATT_TAG_META.Other;
    const TagIcon = tagMeta.icon;
    return (
    <div key={doc.id} title={doc.label} className={`flex items-center justify-between px-3 py-2.5 rounded-lg border ${
      doc.type === 'scope' ? 'bg-blue-50 text-blue-700 border-blue-200' :
      doc.type === 'contract' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
      'bg-slate-50 text-slate-700 border-slate-200'
    }`}>
      <div className="flex items-center gap-2.5 min-w-0">
        {isImageFile(doc) ? (
          <img src={doc.url} alt={doc.label} className="w-9 h-9 rounded object-cover shrink-0 border border-border" />
        ) : (
          <FileText className="w-4 h-4 shrink-0" />
        )}
        <div className="min-w-0">
          <p className="text-sm font-medium truncate">{doc.label}</p>
          <div className="flex items-center gap-1.5">
            <p className="text-xs opacity-70">{doc.subtitle}</p>
            {doc.type === 'attachment' && (
              <span className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-medium ${tagMeta.color}`}>
                <TagIcon className="w-2.5 h-2.5" />{tagMeta.label}
              </span>
            )}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0 ml-2">
        {doc.url && (
          <a href={doc.url} target="_blank" rel="noopener noreferrer">
            <Button size="sm" variant="outline" className="h-7 gap-1 text-xs px-2">
              <Download className="w-3 h-3" /> Download
            </Button>
          </a>
        )}
        {doc.html && !doc.url && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-xs px-2"
            onClick={() => {
              const w = window.open('', '_blank');
              w.document.write(doc.html);
              w.document.close();
            }}
          >
            <ExternalLink className="w-3 h-3" /> View
          </Button>
        )}
      </div>
    </div>
    );
  };

  const totalDocs = docs.length + materialOrders.length;

  return (
    <div className="border-t">
      <button
        className="w-full px-5 py-3 flex items-center justify-between hover:bg-muted/20 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-indigo-500" />
          <span className="text-sm font-semibold text-indigo-800">Project Documents & Materials</span>
          {(totalDocs > 0 || !open) && (
            <span className="text-xs bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-full px-2 py-0.5 font-semibold">
              {open ? totalDocs : '...'}
            </span>
          )}
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-5 pb-4 space-y-4">
          {isLoading ? (
            <div className="flex justify-center py-6">
              <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <>
              {/* Scope Documents */}
              {scopeDocs.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide mb-2">Scope Documents</p>
                  <div className="space-y-2">{scopeDocs.map(renderDoc)}</div>
                </div>
              )}

              {/* Photos & Drawings — every Quote Builder attachment */}
              {photosAndDrawings.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wide mb-2">Photos &amp; Drawings</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{photosAndDrawings.map(renderDoc)}</div>
                </div>
              )}

              {/* Signed contracts */}
              {contractDocs.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">Signed Contracts</p>
                  <div className="space-y-2">{contractDocs.map(renderDoc)}</div>
                </div>
              )}

              {/* Purchase Orders & Materials */}
              {materialOrders.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-purple-700 uppercase tracking-wide mb-2">Materials</p>
                  <div className="space-y-3">
                    {materialOrders.map(order => {
                      const items = materialItems.filter(i => i.material_order_id === order.id);
                      const statusStyle = PO_STATUS_STYLES[order.po_status] || PO_STATUS_STYLES['Pending'];
                      return (
                        <div key={order.id} className="rounded-lg border border-purple-200 bg-purple-50/40 overflow-hidden">
                          {/* PO Header */}
                          <div className="flex items-center justify-between px-3 py-2.5 bg-purple-50 border-b border-purple-200">
                            <div className="flex items-center gap-2">
                              <ShoppingCart className="w-3.5 h-3.5 text-purple-600" />
                              <span className="text-sm font-semibold text-purple-800">{order.order_number}</span>
                              {order.target_store_name && (
                                <span className="text-xs text-purple-600">· {order.target_store_name}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              {order.delivery_date && (
                                <span className="text-xs text-purple-600">
                                  ETA: {format(new Date(order.delivery_date), 'MMM d')}
                                </span>
                              )}
                              <span className={`text-xs px-2 py-0.5 rounded-full border font-semibold ${statusStyle}`}>
                                {order.po_status || 'Pending'}
                              </span>
                            </div>
                          </div>
                          {/* Material Items */}
                          {items.length > 0 && (
                            <div className="divide-y divide-purple-100">
                              {items.map(item => (
                                <div key={item.id} className="flex items-center justify-between px-3 py-2 gap-3">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Package className="w-3 h-3 text-purple-400 shrink-0" />
                                    <span className="text-sm text-foreground truncate">{item.material || item.description}</span>
                                    {item.sku && <span className="text-xs text-muted-foreground shrink-0">SKU: {item.sku}</span>}
                                  </div>
                                  <div className="flex items-center gap-3 shrink-0">
                                    {item.quantity > 0 && (
                                      <span className="text-xs text-muted-foreground">Qty: {item.quantity}</span>
                                    )}
                                    {item.received_on_site ? (
                                      <span className="text-xs font-medium text-emerald-600">Received ✓</span>
                                    ) : item.eta ? (
                                      <span className="text-xs text-blue-600">ETA: {item.eta}</span>
                                    ) : null}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                          {items.length === 0 && (
                            <p className="text-xs text-muted-foreground italic px-3 py-2">No line items on this PO.</p>
                          )}
                          {/* PO / Home Depot quote attachments uploaded by purchasing */}
                          {(order.hd_order_attachments || []).filter(att => att?.url).length > 0 && (
                            <div className="divide-y divide-purple-100 border-t border-purple-200 bg-white/60">
                              {(order.hd_order_attachments || []).filter(att => att?.url).map((att, i) => (
                                <div key={`${order.id}-att-${i}`} className="flex items-center justify-between px-3 py-2 gap-3">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <FileText className="w-3 h-3 text-purple-400 shrink-0" />
                                    <span className="text-sm text-foreground truncate">{att.name || 'PO Attachment'}</span>
                                    {att.section && <span className="text-xs text-muted-foreground shrink-0">{att.section}</span>}
                                  </div>
                                  <a href={att.url} target="_blank" rel="noopener noreferrer" className="shrink-0">
                                    <Button size="sm" variant="outline" className="h-7 gap-1 text-xs px-2">
                                      <Download className="w-3 h-3" /> Download
                                    </Button>
                                  </a>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {totalDocs === 0 && (
                <p className="text-xs text-muted-foreground italic text-center py-4">No documents or materials available yet.</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}