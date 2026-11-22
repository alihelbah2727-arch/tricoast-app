import React, { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Upload, Loader2, Paperclip, X, ExternalLink } from 'lucide-react';
import { format } from 'date-fns';

/**
 * Upload control + list of Home Depot order documents attached to a PO within a
 * given section ("finished" or "rough"). Files are uploaded via the UploadFile
 * integration and the caller persists the resulting {url, name, section} entry
 * on the MaterialOrder.hd_order_attachments array.
 */
export default function HDOrderAttachments({ section, attachments = [], onAdd, onRemove }) {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const { toast } = useToast();

  const sectionAttachments = attachments.filter(a => (a.section || (a.is_rough ? 'rough' : 'finished')) === section);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploading(true);
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      onAdd?.(file_url, file.name);
    } catch (err) {
      toast({ title: 'Upload failed', description: err?.message || 'Could not upload the file.', variant: 'destructive' });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="rounded-lg border border-border p-2.5 bg-muted/20">
      <div className="flex items-center justify-between mb-1.5">
        <Label>HD Order Attachments</Label>
        <input ref={inputRef} type="file" className="hidden" onChange={handleFile} accept="image/*,application/pdf" />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 disabled:opacity-50"
        >
          {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
          {uploading ? 'Uploading…' : 'Upload Order'}
        </button>
      </div>

      {sectionAttachments.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">No Home Depot order attached yet. Upload a PDF or image of the HD order confirmation.</p>
      ) : (
        <div className="space-y-1.5">
          {sectionAttachments.map((a) => {
            const idx = attachments.indexOf(a);
            return (
              <div key={a.url + idx} className="flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1.5">
                <Paperclip className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <a href={a.url} target="_blank" rel="noreferrer" download={a.name} className="flex-1 min-w-0 text-xs text-primary hover:underline truncate flex items-center gap-1">
                  <span className="truncate">{a.name || 'attachment'}</span>
                  <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />
                </a>
                {a.uploaded_by && (
                  <span className="text-[10px] text-muted-foreground hidden sm:inline truncate max-w-[140px]">
                    {a.uploaded_by.split('@')[0]}{a.uploaded_at ? ` · ${format(new Date(a.uploaded_at), 'MMM d')}` : ''}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onRemove?.(idx)}
                  className="text-destructive hover:text-destructive/80 p-0.5"
                  title="Remove attachment"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Label({ children }) {
  return <span className="text-xs font-medium text-muted-foreground">{children}</span>;
}