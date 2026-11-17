import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { CheckCircle2, Loader2, ThumbsUp, MousePointerClick, Wrench, ChevronDown, ChevronUp } from 'lucide-react';
import ContractorJobDetail from '@/components/contractors/ContractorJobDetail';
import JobInstallerScopeSection from '@/components/contractors/JobInstallerScopeSection';
import { getContractorAssignedTrades, getContractorScopeItems, inferScopeTrades } from '@/lib/contractorScopeTrades';
import { getJobStartDate, isJobCompleted } from '@/lib/subcontractorJobBuckets';
import { format } from 'date-fns';

/**
 * The right-hand panel of the Subcontractor Hub — the counterpart of the
 * Scheduling Hub's job workspace. Shows the selected job's full detail inline
 * (scope, materials, photos, checklist, notes, invoices) plus the accept action,
 * so a subcontractor never leaves the hub to work a job.
 */
export default function SubcontractorJobWorkspace({
  quote,
  tasks = [],
  archivedIds = new Set(),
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
  const [scopesOpen, setScopesOpen] = useState(false);
  const quoteId = quote?.id;

  const { data: attachments = [] } = useQuery({
    queryKey: ['contractorJobAttachments', quoteId],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
    staleTime: 30000,
  });

  // The crew's scope for this job — the same trades and items the job detail shows.
  const jobItems = useMemo(
    () => (assignedItems || []).filter(i => i.quote_id === quoteId),
    [assignedItems, quoteId]
  );
  const scopeItems = useMemo(
    () => getContractorScopeItems(jobItems, contractorLookupName),
    [jobItems, contractorLookupName]
  );
  const assignedTrades = useMemo(() => {
    const assigned = getContractorAssignedTrades(quote, jobItems, contractorLookupName);
    return assigned.length > 0 ? assigned : inferScopeTrades(scopeItems);
  }, [quote, jobItems, contractorLookupName, scopeItems]);

  if (!quote) {
    return (
      <div className="flex flex-col items-center justify-center h-full px-6 py-16 text-center">
        <MousePointerClick className="w-8 h-8 text-muted-foreground/40 mb-2" />
        <p className="text-sm font-semibold text-foreground">Pick a job from the tree</p>
        <p className="text-xs text-muted-foreground mt-1 max-w-xs">
          Its scope, materials, photos, checklist, work log, invoices and messages open right here.
        </p>
      </div>
    );
  }

  const isAccepted = acceptedNow || !!quote.job_accepted_by_contractor;
  const completed = isJobCompleted(quote, tasks, archivedIds);
  const start = getJobStartDate(quote);

  const handleAcceptJob = async () => {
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
    } catch {
      toast.error('Failed to accept job');
    } finally {
      setAccepting(false);
    }
  };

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
    <div className="flex flex-col min-h-0">
      {/* Accept bar — the one action the hub owns itself */}
      <div className="border-b bg-slate-50 px-3 py-2 shrink-0">
        {completed ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="w-4 h-4" /> Completed job — read only
          </span>
        ) : isAccepted ? (
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="w-4 h-4" /> Job accepted
            </span>
            {start && <span className="text-[11px] text-muted-foreground">Starts {format(start, 'MMM d, yyyy')}</span>}
          </div>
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

      {/* Job actions — Scopes opens the scope panel inline, right on the job */}
      {!completed && assignedTrades.length > 0 && (
        <div className="flex flex-wrap gap-2 border-b bg-card px-3 py-2 shrink-0">
          <Button
            size="sm"
            variant="outline"
            className={`h-8 gap-1.5 text-xs ${scopesOpen ? 'bg-secondary/10 border-secondary/40' : ''}`}
            onClick={() => setScopesOpen(o => !o)}
          >
            <Wrench className="w-3.5 h-3.5" /> Scopes
            {scopesOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </Button>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto">
        {scopesOpen && assignedTrades.length > 0 && (
          <div className="border-b bg-card">
            <JobInstallerScopeSection
              quote={quote}
              assignedTrades={assignedTrades}
              resolvedSubcontractor={resolvedSubcontractor}
              items={scopeItems}
              defaultOpen
            />
          </div>
        )}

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
          hideInstallerScope
        />
      </div>
    </div>
  );
}