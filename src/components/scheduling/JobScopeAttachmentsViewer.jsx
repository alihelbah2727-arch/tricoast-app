import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FileText } from 'lucide-react';
import JobScopeAttachmentsContent from './JobScopeAttachmentsContent';

export default function JobScopeAttachmentsViewer({ quote, open, onOpenChange }) {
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
        <JobScopeAttachmentsContent quote={quote} />
      </DialogContent>
    </Dialog>
  );
}