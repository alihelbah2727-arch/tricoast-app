import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export default function POModalPreview({ open, onClose, url, title }) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-5xl w-[95vw] h-[85vh] p-0 flex flex-col gap-0 overflow-hidden">
        <DialogHeader className="px-4 py-3 border-b bg-muted/30 shrink-0">
          <DialogTitle className="text-sm font-semibold truncate">{title || 'PO Preview'}</DialogTitle>
        </DialogHeader>
        <div className="flex-1 min-h-0 bg-muted/20">
          {open && url ? (
            <iframe src={url} title={title || 'PO Preview'} className="w-full h-full border-0 bg-white" />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}