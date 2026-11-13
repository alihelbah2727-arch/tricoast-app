import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Download, ExternalLink, FileText } from 'lucide-react';

const isPdf = (doc) => doc?.file_type === 'application/pdf' || /\.pdf($|\?)/i.test(doc?.url || '');
const isImage = (doc) =>
  !!doc?.file_type?.startsWith('image/') ||
  /\.(jpg|jpeg|png|gif|webp)($|\?)/i.test(doc?.url || '');

/**
 * In-app preview of one contract document: PDFs render in a viewer, images
 * render inline, and anything else (Word, HEIC, ...) falls back to a download.
 */
export default function ContractDocumentPreview({ doc, onClose }) {
  const open = !!doc;
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose?.()}>
      <DialogContent className="max-w-4xl w-[95vw] h-[85vh] flex flex-col p-0 gap-0">
        <DialogHeader className="px-5 py-3 border-b shrink-0">
          <DialogTitle className="text-sm font-semibold truncate pr-8">
            {doc?.name || 'Contract document'}
          </DialogTitle>
        </DialogHeader>
        <div className="flex-1 min-h-0 bg-muted/30 overflow-auto">
          {doc && isPdf(doc) && (
            <iframe src={doc.url} title={doc.name} className="w-full h-full border-0 bg-white" />
          )}
          {doc && isImage(doc) && (
            <img src={doc.url} alt={doc.name} className="max-w-full mx-auto p-4" />
          )}
          {doc && !isPdf(doc) && !isImage(doc) && (
            <div className="flex flex-col items-center justify-center h-full gap-3 p-6 text-center">
              <FileText className="w-10 h-10 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                This file type can’t be previewed here. Download it to open it.
              </p>
              <a href={doc.url} target="_blank" rel="noopener noreferrer">
                <Button size="sm" className="gap-1.5">
                  <Download className="w-3.5 h-3.5" /> Download
                </Button>
              </a>
            </div>
          )}
        </div>
        <div className="px-5 py-3 border-t shrink-0 flex justify-end gap-2">
          <a href={doc?.url} download target="_blank" rel="noopener noreferrer">
            <Button variant="outline" size="sm" className="gap-1.5">
              <Download className="w-3.5 h-3.5" /> Download
            </Button>
          </a>
          <a href={doc?.url} target="_blank" rel="noopener noreferrer">
            <Button variant="outline" size="sm" className="gap-1.5">
              <ExternalLink className="w-3.5 h-3.5" /> Open in new tab
            </Button>
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}