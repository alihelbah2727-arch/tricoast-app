// Email attachments section of the Lead Details Files tab — files that arrived
// with the original lead email, with download and transfer-to-quote actions.
import React from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Paperclip, FileText, Download, Loader2, ArrowUpRight } from 'lucide-react';

export default function LeadEmailAttachmentsSection({
  lead,
  canTransferToQuote,
  quoteNumber,
  selectedCount,
  onToggleSelect,
  isSelected,
  onTransfer,
  transferring,
}) {
  const attachments = lead.email_attachments || [];

  return (
    <section className="rounded-xl border border-border">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
        <Paperclip className="w-4 h-4 text-primary" />
        <h3 className="text-sm font-semibold">Email Attachments</h3>
        <span className="text-xs text-muted-foreground">{attachments.length} file(s)</span>
      </div>

      <div className="p-4 space-y-3">
        {attachments.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">No attachments from the lead email.</p>
        ) : (
          <>
            {canTransferToQuote && (
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-700">
                Select attachments below to transfer them to quote <strong>{quoteNumber}</strong>.
              </div>
            )}
            <div className="space-y-2">
              {attachments.map((att, i) => (
                <div key={i} className="flex items-center gap-3 p-3 bg-muted/30 rounded-lg border">
                  {canTransferToQuote && (
                    <Checkbox
                      checked={isSelected(att.url)}
                      onCheckedChange={() => onToggleSelect({ ...att })}
                    />
                  )}
                  <div className="p-2 bg-red-50 rounded-lg shrink-0">
                    <FileText className="w-5 h-5 text-red-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{att.name}</p>
                    <p className="text-xs text-muted-foreground">{att.content_type}</p>
                  </div>
                  <a
                    href={att.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={att.name}
                    className="flex items-center gap-1.5 text-xs font-medium text-primary hover:underline shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" /> Download
                  </a>
                </div>
              ))}
            </div>
            {canTransferToQuote && (
              <Button onClick={onTransfer} disabled={transferring || selectedCount === 0} size="sm" className="w-full gap-2">
                {transferring ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUpRight className="w-4 h-4" />}
                {transferring ? 'Transferring...' : `Transfer ${selectedCount || ''} to Quote`.trim()}
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  );
}