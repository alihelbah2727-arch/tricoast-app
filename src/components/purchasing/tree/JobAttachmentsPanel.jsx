import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Paperclip, FileText, ExternalLink, ImageIcon, PenLine, Package, Loader2, Upload, Plus, X } from 'lucide-react';

function fmt(d) {
  if (!d) return null;
  try { return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); }
  catch { return d; }
}

const QUOTE_TYPE_META = {
  Drawing: { label: 'Drawing', icon: PenLine, color: 'text-blue-700 bg-blue-50' },
  Photo: { label: 'Photo', icon: ImageIcon, color: 'text-emerald-700 bg-emerald-50' },
  Material: { label: 'Material', icon: Package, color: 'text-amber-700 bg-amber-50' },
  'Home Depot Orders': { label: 'HD Order', icon: FileText, color: 'text-slate-700 bg-slate-100' },
  Visualizer: { label: 'Visualizer', icon: FileText, color: 'text-slate-700 bg-slate-100' },
  Other: { label: 'Other', icon: FileText, color: 'text-slate-700 bg-slate-100' },
};

const FILE_TYPE_OPTIONS = ['Drawing', 'Photo', 'Material', 'Other'];

function AttachmentRow({ name, url, date, typeKey, onRemove }) {
  const meta = QUOTE_TYPE_META[typeKey] || QUOTE_TYPE_META.Other;
  const Icon = meta.icon;
  return (
    <div className="flex items-center gap-1.5 text-[11px] py-1 px-1.5 rounded hover:bg-muted/50 group">
      <a href={url} target="_blank" rel="noreferrer" title={name || 'attachment'} className="flex items-center gap-1.5 flex-1 min-w-0">
        <Icon className="w-3.5 h-3.5 text-primary shrink-0" />
        <span className="truncate flex-1">{name || 'attachment'}</span>
        <span className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-medium shrink-0 ${meta.color}`}>
          <Icon className="w-2.5 h-2.5" />{meta.label}
        </span>
        {date && <span className="text-[10px] text-muted-foreground shrink-0">{fmt(date)}</span>}
        <ExternalLink className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100 shrink-0" />
      </a>
      {onRemove && (
        <button onClick={onRemove} title="Remove" className="text-destructive hover:text-destructive/80 opacity-0 group-hover:opacity-100 shrink-0">
          <X className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

// Roles allowed to add HD purchase order documents (matches JobAttachmentsDialog).
const MANAGE_HD_ROLES = ['admin', 'po_orderer', 'scheduling', 'finance'];

export default function JobAttachmentsPanel({ orders, quoteId, quoteNumber, canEdit }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef(null);
  const hdInputRef = useRef(null);
  const [fileType, setFileType] = useState('Other');
  const [uploading, setUploading] = useState(null); // 'file' | 'hd' | null
  const [removingKey, setRemovingKey] = useState(null);

  const canManageHD = canEdit && MANAGE_HD_ROLES.includes(user?.role);

  const { data: quoteAttachments = [], isLoading } = useQuery({
    queryKey: ['job-attachments', quoteId],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });

  const hdAttachments = (orders || []).flatMap(o => (o.hd_order_attachments || []).map(a => ({ ...a, order_number: o.order_number, _po_id: o.id })));

  const total = quoteAttachments.length + hdAttachments.length;

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['job-attachments', quoteId] });
    queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
  };

  const handleAddFile = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    try {
      setUploading('file');
      let saved = 0;
      for (const file of files) {
        const { file_url } = await base44.integrations.Core.UploadFile({ file });
        await base44.entities.QuoteAttachment.create({
          quote_id: quoteId,
          attachment_type: fileType,
          file_name: file.name,
          file_url,
          file_type: file.type,
          file_size: file.size,
        });
        saved += 1;
      }
      invalidateAll();
      toast({ title: 'Attachment added', description: `${saved} file${saved !== 1 ? 's' : ''} saved under ${fileType}.` });
    } catch (err) {
      toast({ title: 'Upload failed', description: err?.message || 'Could not upload the file(s).', variant: 'destructive' });
    } finally {
      setUploading(null);
    }
  };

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

  const handleAddHD = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    try {
      setUploading('hd');
      const target = await findTargetMaterialOrder();
      let saved = 0;
      if (target) {
        const existing = Array.isArray(target.hd_order_attachments) ? target.hd_order_attachments : [];
        const newEntries = [];
        for (const file of files) {
          const { file_url } = await base44.integrations.Core.UploadFile({ file });
          newEntries.push({ url: file_url, name: file.name, section: 'finished', uploaded_by: user?.email, uploaded_at: new Date().toISOString() });
        }
        await base44.entities.MaterialOrder.update(target.id, { hd_order_attachments: [...existing, ...newEntries] });
        saved = newEntries.length;
      } else {
        // No linked PO yet — store HD attachments on the QuoteAttachment entity
        // so jobs without a PO can still upload HD order documents.
        for (const file of files) {
          const { file_url } = await base44.integrations.Core.UploadFile({ file });
          await base44.entities.QuoteAttachment.create({
            quote_id: quoteId,
            attachment_type: 'Home Depot Orders',
            hd_section: 'finished',
            file_name: file.name,
            file_url,
            file_type: file.type,
            file_size: file.size,
          });
        }
        saved = files.length;
      }
      invalidateAll();
      toast({ title: 'HD order added', description: `${saved} file${saved !== 1 ? 's' : ''} saved${!target ? ' (no linked PO — stored on the job)' : ''}.` });
    } catch (err) {
      toast({ title: 'Upload failed', description: err?.message || 'Could not upload the file(s).', variant: 'destructive' });
    } finally {
      setUploading(null);
    }
  };

  const handleRemove = async (att) => {
    try {
      setRemovingKey((att.id || '') + (att.file_url || att.url || ''));
      if (att._po_id) {
        // HD attachment stored on a linked MaterialOrder
        const po = orders.find(o => o.id === att._po_id);
        if (!po) return;
        const next = (po.hd_order_attachments || []).filter(a => a.url !== att.url);
        await base44.entities.MaterialOrder.update(po.id, { hd_order_attachments: next });
      } else {
        // QuoteAttachment record (job file or HD fallback)
        await base44.entities.QuoteAttachment.delete(att.id);
      }
      invalidateAll();
      toast({ title: 'Attachment removed' });
    } catch (err) {
      toast({ title: 'Remove failed', description: err?.message || 'Could not remove the file.', variant: 'destructive' });
    } finally {
      setRemovingKey(null);
    }
  };

  return (
    <div className="border border-border rounded-lg p-2.5 bg-card">
      <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleAddFile} />
      <input ref={hdInputRef} type="file" multiple className="hidden" accept="image/*,application/pdf" onChange={handleAddHD} />
      <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
        <Paperclip className="w-3.5 h-3.5" /> Attachments ({total})
        {canEdit && (
          <div className="ml-auto flex items-center gap-1.5">
            <select
              value={fileType}
              onChange={e => setFileType(e.target.value)}
              disabled={!!uploading}
              className="h-6 text-[10px] rounded border border-input bg-transparent px-1 max-w-[90px] disabled:opacity-50"
              title="Attachment type for new files"
            >
              {FILE_TYPE_OPTIONS.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={!!uploading}
              className="inline-flex items-center gap-1 text-[10px] text-primary hover:text-primary/80 disabled:opacity-50 font-medium"
            >
              {uploading === 'file' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
              Add File
            </button>
            {canManageHD && (
              <button
                type="button"
                onClick={() => hdInputRef.current?.click()}
                disabled={!!uploading}
                className="inline-flex items-center gap-1 text-[10px] text-primary hover:text-primary/80 disabled:opacity-50 font-medium"
              >
                {uploading === 'hd' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                Add HD Order
              </button>
            )}
          </div>
        )}
      </div>
      {isLoading ? (
        <div className="flex justify-center py-2">
          <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
        </div>
      ) : total === 0 ? (
        <p className="text-[11px] text-muted-foreground py-2 text-center">No attachments for this job.</p>
      ) : (
        <div className="space-y-2">
          {quoteAttachments.length > 0 && (
            <div>
              <div className="text-[10px] font-medium text-muted-foreground mb-1">Job Files</div>
              <div className="space-y-1">
                {quoteAttachments.map(a => (
                  <AttachmentRow
                    key={a.id}
                    name={a.file_name}
                    url={a.file_url}
                    date={a.created_date}
                    typeKey={a.attachment_type}
                    onRemove={canEdit ? () => handleRemove(a) : undefined}
                  />
                ))}
              </div>
            </div>
          )}
          {hdAttachments.length > 0 && (
            <div>
              <div className="text-[10px] font-medium text-muted-foreground mb-1">HD Order Documents</div>
              <div className="space-y-1">
                {hdAttachments.map((a, i) => {
                  const key = a.id || `${a.url}-${i}`;
                  const removing = removingKey === key;
                  return (
                    <div key={key} className={removing ? 'opacity-50' : ''}>
                      <AttachmentRow
                        name={a.name}
                        url={a.url}
                        date={a.uploaded_at}
                        typeKey="Home Depot Orders"
                        onRemove={canManageHD ? () => handleRemove(a) : undefined}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}