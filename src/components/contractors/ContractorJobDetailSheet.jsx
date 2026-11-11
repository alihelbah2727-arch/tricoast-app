import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import ContractorJobDetail from '@/components/contractors/ContractorJobDetail';

/**
 * Side panel showing one assigned job's full details (scope, materials, photos,
 * checklist, notes, issues). Loads the job's photos itself so it can be opened
 * from anywhere — the Job Details view is identical everywhere it appears.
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
}) {
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const quoteId = quote?.id;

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
    <Sheet open={open} onOpenChange={onOpenChange}>
      {quote && (
        <SheetContent side="right" className="w-full sm:max-w-2xl p-0 flex flex-col">
          <SheetHeader className="px-5 py-3 border-b">
            <SheetTitle className="text-sm">
              Job Details · <span className="font-mono">{quote.quote_number}</span>
            </SheetTitle>
          </SheetHeader>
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
        </SheetContent>
      )}
    </Sheet>
  );
}