import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FileText, Image, ExternalLink, Paperclip, Upload, Loader2, X } from 'lucide-react';

function AttachmentItem({ att, onRemove }) {
  const isImage = att.file_type?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|heic)$/i.test(att.file_name || '');
  const isPDF = att.file_type === 'application/pdf' || /\.pdf$/i.test(att.file_name || '');

  return (
    <div className="flex items-center gap-3 p-3 rounded-lg border hover:bg-muted/40 transition-colors group">
      <a
        href={att.file_url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-3 flex-1 min-w-0"
      >
        {isImage ? (
          <div className="w-12 h-12 rounded-md overflow-hidden shrink-0 bg-muted">
            <img src={att.file_url} alt={att.file_name} className="w-full h-full object-cover" />
          </div>
        ) : (
          <div className="w-12 h-12 rounded-md bg-muted flex items-center justify-center shrink-0">
            {isPDF ? <FileText className="w-5 h-5 text-red-500" /> : <FileText className="w-5 h-5 text-muted-foreground" />}
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">{att.file_name}</p>
          <div className="flex flex-wrap gap-2 mt-0.5">
            {att.attachment_type && <span className="text-xs text-muted-foreground">{att.attachment_type}</span>}
            {att.trade && <span className="text-xs bg-secondary/30 text-secondary-foreground px-1.5 py-0.5 rounded">{att.trade}</span>}
            {att.room_type && <span className="text-xs text-muted-foreground">{att.room_type}</span>}
            {att.stage && att.stage !== 'General' && <span className="text-xs text-muted-foreground">{att.stage}</span>}
            {att.hd_section && (
              <span className={`text-xs px-1.5 py-0.5 rounded ${att.hd_section === 'rough' ? 'bg-blue-100 text-blue-700' : 'bg-muted text-muted-foreground'}`}>
                {att.hd_section === 'rough' ? 'Rough' : 'Finished'}
              </span>
            )}
          </div>
        </div>
        <ExternalLink className="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 shrink-0 transition-opacity" />
      </a>
      {onRemove && (
        <button
          onClick={onRemove}
          className="text-destructive hover:text-destructive/80 p-1 shrink-0"
          title="Remove attachment"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

const MANAGE_ROLES = ['admin', 'po_orderer', 'scheduling', 'finance'];

export default function JobAttachmentsDialog({ open, onClose, quoteId, quoteName, quoteNumber }) {
  const { user } = useAuth();
  const canManageHD = MANAGE_ROLES.includes(user?.role);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const finishedInputRef = useRef(null);
  const roughInputRef = useRef(null);
  const [uploading, setUploading] = useState(null); // 'finished' | 'rough' | null
  const [removingIdx, setRemovingIdx] = useState(null);

  const { data: attachments = [], isLoading: loadingAttachments } = useQuery({
    queryKey: ['jobAttachments', quoteId],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: quoteId }),
    enabled: open && !!quoteId,
  });

  // Home Depot order attachments stored on linked MaterialOrder records
  const { data: hdOrders = [], isLoading: loadingHD } = useQuery({
    queryKey: ['poHDAttachments', quoteNumber],
    queryFn: async () => {
      if (!quoteNumber) return [];
      const orders = await base44.entities.MaterialOrder.filter({ order_number: quoteNumber }, null, 50);
      return orders.filter(po => Array.isArray(po.hd_order_attachments) && po.hd_order_attachments.length > 0);
    },
    enabled: open && !!quoteNumber,
  });

  const hdAttachments = hdOrders.flatMap(po =>
    (po.hd_order_attachments || []).map(att => ({
      file_url: att.url,
      file_name: att.name || att.url,
      attachment_type: 'Home Depot Orders',
      hd_section: att.section,
      uploaded_by: att.uploaded_by,
      uploaded_at: att.uploaded_at,
      _po_id: po.id,
    }))
  );

  const allAttachments = [...attachments, ...hdAttachments];
  const isLoading = loadingAttachments || loadingHD;

  const grouped = allAttachments.reduce((acc, att) => {
    const key = att.attachment_type || 'Other';
    if (!acc[key]) acc[key] = [];
    acc[key].push(att);
    return acc;
  }, {});

  const findTargetMaterialOrder = async () => {
    const [byNum, byQid] = await Promise.all([
      quoteNumber ? base44.entities.MaterialOrder.filter({ order_number: quoteNumber }, null, 50) : Promise.resolve([]),
      quoteId ? base44.entities.MaterialOrder.filter({ quote_id: quoteId }, null, 50) : Promise.resolve([]),
    ]);
    const merged = [...byNum, ...byQid];
    const seen = new Set();
    const uniq = merged.filter(mo => { if (seen.has(mo.id)) return false; seen.add(mo.id); return true; });
    return uniq[0] || null;
  };

  const handleAddHD = async (section, e) => {
    const file = e.target.files?.[0];
    if (file) e.target.value = '';
    if (!file) return;
    try {
      setUploading(section);
      const target = await findTargetMaterialOrder();
      if (!target) {
        toast({ title: 'No Purchase Order found', description: 'Create the PO for this job before attaching HD order files.', variant: 'destructive' });
        return;
      }
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      const existing = Array.isArray(target.hd_order_attachments) ? target.hd_order_attachments : [];
      const newEntry = { url: file_url, name: file.name, section, uploaded_by: user?.email, uploaded_at: new Date().toISOString() };
      await base44.entities.MaterialOrder.update(target.id, { hd_order_attachments: [...existing, newEntry] });
      queryClient.invalidateQueries({ queryKey: ['poHDAttachments', quoteNumber] });
      queryClient.invalidateQueries({ queryKey: ['jobAttachments', quoteId] });
      toast({ title: 'Attachment added', description: `${file.name} saved under ${section === 'rough' ? 'Rough' : 'Finished'}.` });
    } catch (err) {
      toast({ title: 'Upload failed', description: err?.message || 'Could not upload the file.', variant: 'destructive' });
    } finally {
      setUploading(null);
    }
  };

  const handleRemoveHD = async (att) => {
    try {
      setRemovingIdx(att.file_url + att.file_name);
      const po = hdOrders.find(po => po.id === att._po_id);
      if (!po) return;
      const next = (po.hd_order_attachments || []).filter(a => a.url !== att.file_url);
      await base44.entities.MaterialOrder.update(po.id, { hd_order_attachments: next });
      queryClient.invalidateQueries({ queryKey: ['poHDAttachments', quoteNumber] });
      queryClient.invalidateQueries({ queryKey: ['jobAttachments', quoteId] });
      toast({ title: 'Attachment removed' });
    } catch (err) {
      toast({ title: 'Remove failed', description: err?.message || 'Could not remove the file.', variant: 'destructive' });
    } finally {
      setRemovingIdx(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Paperclip className="w-4 h-4" />
            Job Attachments — {quoteName}
          </DialogTitle>
        </DialogHeader>

        {isLoading ? (
          <div className="flex justify-center py-10">
            <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
          </div>
        ) : allAttachments.length === 0 && !canManageHD ? (
          <div className="py-10 text-center text-muted-foreground text-sm">No attachments found for this job.</div>
        ) : (
          <div className="space-y-5">
            {Object.entries(grouped).length === 0 && !canManageHD ? (
              <div className="py-10 text-center text-muted-foreground text-sm">No attachments found for this job.</div>
            ) : (
              <>
                {Object.entries(grouped).map(([type, items]) => {
                  const isHD = type === 'Home Depot Orders';
                  return (
                    <div key={type}>
                      <div className="flex items-center justify-between mb-2">
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{type} ({items.length})</p>
                        {isHD && canManageHD && (
                          <div className="flex gap-2">
                            <input ref={finishedInputRef} type="file" className="hidden" accept="image/*,application/pdf" onChange={(e) => handleAddHD('finished', e)} />
                            <input ref={roughInputRef} type="file" className="hidden" accept="image/*,application/pdf" onChange={(e) => handleAddHD('rough', e)} />
                            <button
                              type="button"
                              onClick={() => finishedInputRef.current?.click()}
                              disabled={!!uploading}
                              className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 disabled:opacity-50"
                            >
                              {uploading === 'finished' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                              Add Finished
                            </button>
                            <button
                              type="button"
                              onClick={() => roughInputRef.current?.click()}
                              disabled={!!uploading}
                              className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 disabled:opacity-50"
                            >
                              {uploading === 'rough' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                              Add Rough
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="space-y-2">
                        {items.map((att, i) => {
                          const isHDItem = att.attachment_type === 'Home Depot Orders';
                          const removing = isHDItem && removingIdx === att.file_url + att.file_name;
                          return (
                            <AttachmentItem
                              key={att.id || `${att.file_url}-${i}`}
                              att={att}
                              onRemove={isHDItem && canManageHD ? () => handleRemoveHD(att) : undefined}
                            />
                          );
                        })}
                      </div>
                      {isHD && items.length === 0 && canManageHD && (
                        <p className="text-xs text-muted-foreground mt-1">No Home Depot order files yet. Use “Add Finished” or “Add Rough” to upload.</p>
                      )}
                    </div>
                  );
                })}
                {canManageHD && !grouped['Home Depot Orders'] && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Home Depot Orders (0)</p>
                      <div className="flex gap-2">
                        <input ref={finishedInputRef} type="file" className="hidden" accept="image/*,application/pdf" onChange={(e) => handleAddHD('finished', e)} />
                        <input ref={roughInputRef} type="file" className="hidden" accept="image/*,application/pdf" onChange={(e) => handleAddHD('rough', e)} />
                        <button type="button" onClick={() => finishedInputRef.current?.click()} disabled={!!uploading} className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 disabled:opacity-50">
                          {uploading === 'finished' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                          Add Finished
                        </button>
                        <button type="button" onClick={() => roughInputRef.current?.click()} disabled={!!uploading} className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 disabled:opacity-50">
                          {uploading === 'rough' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                          Add Rough
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">No Home Depot order files yet. Use “Add Finished” or “Add Rough” to upload.</p>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}