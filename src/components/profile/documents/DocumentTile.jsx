import React from 'react';
import { FileText, Loader2, Download, FolderInput, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { format } from 'date-fns';

function formatSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function DocumentTile({ doc, canManage, busy, locationLabel, onOpen, onMove, onDelete }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-border bg-card p-3">
      <div className="p-2 rounded-lg bg-muted shrink-0">
        <FileText className="w-4 h-4 text-muted-foreground" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium truncate">{doc.title}</p>
        {doc.description && <p className="text-xs text-muted-foreground line-clamp-2">{doc.description}</p>}
        <p className="text-[11px] text-muted-foreground mt-1 truncate">
          {doc.uploaded_at ? format(new Date(doc.uploaded_at), 'MMM d, yyyy') : doc.created_date ? format(new Date(doc.created_date), 'MMM d, yyyy') : ''}
          {doc.file_size ? ` · ${formatSize(doc.file_size)}` : ''}
          {doc.uploaded_by_name ? ` · ${doc.uploaded_by_name}` : ''}
        </p>
        {locationLabel && <p className="text-[11px] text-primary/80 mt-0.5 truncate">{locationLabel}</p>}
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" disabled={busy} onClick={onOpen}>
          {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
          Open
        </Button>
        {canManage && (
          <>
            <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground" title="Move to another folder" disabled={busy} onClick={onMove}>
              <FolderInput className="w-3.5 h-3.5" />
            </Button>
            <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-destructive hover:text-destructive hover:bg-destructive/10" title="Remove document" disabled={busy} onClick={onDelete}>
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}