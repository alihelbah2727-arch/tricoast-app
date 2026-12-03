import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { CheckCircle2, Loader2, ThumbsUp } from 'lucide-react';
import ContractorJobDetail from '@/components/contractors/ContractorJobDetail';

/**
 * Centered modal showing one assigned job's full details (scope, materials,
 * photos, checklist, notes, issues). Loads the job's photos itself so it can be
 * opened from anywhere — the Job Details view is identical everywhere it appears.
 */
export default function ContractorJobDetailSheet({
  quote,
  open,
  onOpenChange,
  assignedItems = [],
  allMaterials = [],
  contractorLookupName,
  contractorEmail,
  resolvedSubcontractor,
  onAccepted,
}) {
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [acceptedNow, setAcceptedNow] = useState(false);
  const quoteId = quote?.id;
  const isAccepted = acceptedNow || !!quote?.job_accepted_by_contractor;

  const handleAcceptJob = async () => {
    if (!quoteId) return;
    setAccepting(true);
    try {
      const patch = {
        job_accepted_by_contractor: true,
        job_accepted_at: new Date().toISOString(),
        job_accepted_by_name: contractorLookupName,
        job_accepted_by_email: contractorEmail,
      };
      await base44.entities.Quote.update(quoteId, patch);
      setAcceptedNow(true);
      queryClient.invalidateQueries({ queryKey: ['contractorAllQuotes'] });
      toast.success('Job accepted — thank you!');
      onAccepted?.({ ...quote, ...patch });
    } catch (err) {
      toast.error('Failed to accept job');
    } finally {
      setAccepting(false);
    }
  };

  const { data: attachments = [] } = useQuery({
    queryKey: ['contractorJobAttachments', quoteId],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: quoteId }),
    enabled: !!quoteId && open,
    staleTime: 30000,
  });

  const handlePhotoUpload = async (qid, files) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const { file_url } = await base44.integrations.Core.UploadFile({ file });
        await base44.entities.QuoteAttachment.create({
          quote_id: qid,
          file_name: file.name,
          file_url,
          file_type: file.type,
          file_size: file.size,
          attachment_type: 'Photo',
          trade: 'General',
          site_capture: true,
        });
      }
      queryClient.invalidateQueries({ queryKey: ['contractorJobAttachments', qid] });
      toast.success('Photo(s) uploaded successfully');
    } finally {
      setUploading(false);
    }
  };

  const handleDeletePhoto = async (attachmentId) => {
    await base44.entities.QuoteAttachment.delete(attachmentId);
    queryClient.invalidateQueries({ queryKey: ['contractorJobAttachments', quoteId] });
    toast.success('Photo removed');
  };

  const handleToggleRequired = async (materialId, current) => {
    await base44.entities.MaterialLineItem.update(materialId, { is_required: !current });
    queryClient.invalidateQueries({ queryKey: ['subcontractor-dash-materials'] });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {quote && (
        <DialogContent className="w-[96vw] max-w-6xl max-h-[92dvh] p-0 gap-0 flex flex-col overflow-hidden">
          <DialogHeader className="px-5 py-3 border-b pr-12">
            <DialogTitle className="text-sm">
              Job Details · <span className="font-mono">{quote.quote_number}</span>
            </DialogTitle>
          </DialogHeader>
          <div className="px-5 py-3 border-b bg-slate-50">
            {isAccepted ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" /> Job accepted
              </span>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-amber-800">This job is waiting on your acceptance</p>
                  <p className="text-[11px] text-amber-700">Accept it so scheduling can confirm the work.</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs gap-1 border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 font-semibold shrink-0"
                  onClick={handleAcceptJob}
                  disabled={accepting}
                >
                  {accepting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ThumbsUp className="w-3.5 h-3.5" />}
                  {accepting ? 'Accepting...' : 'Accept Job'}
                </Button>
              </div>
            )}
          </div>
          <div className="flex-1 overflow-y-auto">
            <ContractorJobDetail
              quote={quote}
              assignedItems={assignedItems}
              allMaterials={allMaterials}
              allAttachments={attachments}
              scopeLogs={[]}
              contractorLookupName={contractorLookupName}
              contractorEmail={contractorEmail}
              resolvedSubcontractor={resolvedSubcontractor}
              uploadingQuoteId={uploading ? quote.id : null}
              handlePhotoUpload={handlePhotoUpload}
              handleDeletePhoto={handleDeletePhoto}
              setPreviewScope={() => {}}
              handleToggleRequired={handleToggleRequired}
            />
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}