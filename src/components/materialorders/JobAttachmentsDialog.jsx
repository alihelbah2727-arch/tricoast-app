import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FileText, Image, ExternalLink, Paperclip } from 'lucide-react';

function AttachmentItem({ att }) {
  const isImage = att.file_type?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|heic)$/i.test(att.file_name || '');
  const isPDF = att.file_type === 'application/pdf' || /\.pdf$/i.test(att.file_name || '');

  return (
    <a
      href={att.file_url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-3 p-3 rounded-lg border hover:bg-muted/40 transition-colors group"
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
        </div>
      </div>
      <ExternalLink className="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 shrink-0 transition-opacity" />
    </a>
  );
}

export default function JobAttachmentsDialog({ open, onClose, quoteId, quoteName }) {
  const { data: attachments = [], isLoading } = useQuery({
    queryKey: ['jobAttachments', quoteId],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: quoteId }),
    enabled: open && !!quoteId,
  });

  const grouped = attachments.reduce((acc, att) => {
    const key = att.attachment_type || 'Other';
    if (!acc[key]) acc[key] = [];
    acc[key].push(att);
    return acc;
  }, {});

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
        ) : attachments.length === 0 ? (
          <div className="py-10 text-center text-muted-foreground text-sm">No attachments found for this job.</div>
        ) : (
          <div className="space-y-5">
            {Object.entries(grouped).map(([type, items]) => (
              <div key={type}>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">{type} ({items.length})</p>
                <div className="space-y-2">
                  {items.map(att => <AttachmentItem key={att.id} att={att} />)}
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}