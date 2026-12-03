import React, { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { FileText, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';

/**
 * End of the job checklist: the contractor uploads the completed/signed
 * completion form for the job. Files live in private storage and are opened
 * through a short-lived signed link.
 */
export default function CompletionFormUpload({ quoteId, quoteNumber, contractorEmail, contractorName, checklist, onChanged }) {
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef(null);
  const forms = checklist?.completion_forms || [];

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      const entry = {
        name: file.name,
        file_uri,
        uploaded_at: new Date().toISOString(),
        uploaded_by_name: contractorName || '',
        uploaded_by_email: contractorEmail || '',
      };
      const next = [...forms, entry];
      if (checklist) {
        await base44.entities.JobChecklist.update(checklist.id, { completion_forms: next });
      } else {
        await base44.entities.JobChecklist.create({
          quote_id: quoteId,
          quote_number: quoteNumber,
          contractor_email: contractorEmail,
          items: [],
          completion_forms: next,
        });
      }
      await onChanged?.();
      toast.success('Completion form uploaded');
    } catch (err) {
      toast.error(err?.message || 'Could not upload the completion form');
    } finally {
      setUploading(false);
    }
  };

  const openForm = async (form) => {
    try {
      const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: form.file_uri, expires_in: 3600 });
      window.open(signed_url, '_blank');
    } catch (err) {
      toast.error(err?.message || 'Could not open the completion form');
    }
  };

  return (
    <div className="mt-4 border border-purple-200 rounded-xl overflow-hidden">
      <div className="bg-purple-50 px-4 py-3 border-b border-purple-200">
        <p className="text-sm font-semibold text-purple-800 flex items-center gap-2">
          <FileText className="w-4 h-4" /> Completion Form
        </p>
        <p className="text-xs text-muted-foreground mt-0.5">
          Upload the completed and signed completion form once the job is finished.
        </p>
      </div>

      <div className="p-4 bg-white space-y-2">
        {forms.length > 0 && (
          <div className="space-y-1.5">
            {forms.map((form, i) => (
              <div
                key={`${form.file_uri}-${i}`}
                className="flex items-center gap-3 rounded-lg border bg-muted/20 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-foreground truncate">{form.name}</p>
                  {form.uploaded_at && (
                    <p className="text-[11px] text-muted-foreground">
                      {new Date(form.uploaded_at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}
                      {form.uploaded_by_name ? ` · ${form.uploaded_by_name}` : ''}
                    </p>
                  )}
                </div>
                <Button variant="outline" size="sm" className="h-7 text-xs shrink-0" onClick={() => openForm(form)}>
                  Open
                </Button>
              </div>
            ))}
          </div>
        )}

        <Button
          variant="outline"
          size="sm"
          className="w-full gap-2"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
        >
          {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
          {uploading ? 'Uploading...' : 'Upload Completion Form'}
        </Button>
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          onChange={handleUpload}
          accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.heic"
        />
      </div>
    </div>
  );
}