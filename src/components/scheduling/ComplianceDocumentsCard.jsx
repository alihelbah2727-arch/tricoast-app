import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { FileText, Eye, Download, ShieldCheck } from 'lucide-react';
import { format } from 'date-fns';

/**
 * Quick view of the company-wide compliance certificates (WSIB / WorkSafeBC /
 * WCB / CNESST) on the Scheduling Hub overview. View and download only — the
 * files are managed in the HR document repository.
 */
export default function ComplianceDocumentsCard() {
  const { data: docs = [], isLoading } = useQuery({
    queryKey: ['scheduling-compliance-documents'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getComplianceDocuments', {});
      return res.data?.documents || [];
    },
    staleTime: 5 * 60 * 1000,
  });

  if (isLoading || docs.length === 0) return null;

  return (
    <div className="border border-border rounded-lg bg-card overflow-hidden">
      <div className="flex items-center gap-2 px-2.5 py-1.5 border-b bg-muted/30">
        <ShieldCheck className="w-4 h-4 text-teal-600" />
        <span className="text-sm font-semibold">Company Compliance</span>
        <span className="text-xs text-muted-foreground">
          WSIB / WorkSafeBC / WCB / CNESST · {docs.length} file{docs.length !== 1 ? 's' : ''}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 p-2.5">
        {docs.map((doc) => (
          <div key={doc.id} className="border border-border rounded-lg p-2.5 bg-background flex flex-col gap-2">
            <div className="flex items-start gap-2">
              <div className="w-8 h-8 rounded-md bg-rose-50 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4 text-rose-600" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold leading-snug line-clamp-2" title={doc.file_name}>{doc.file_name}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Company-wide</p>
              </div>
            </div>
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>{doc.uploaded_date ? format(new Date(doc.uploaded_date), 'MMM d, yyyy') : '—'}</span>
              {doc.file_size ? <span>{Math.max(1, Math.round(doc.file_size / 1024))} KB</span> : null}
            </div>
            <div className="flex gap-1.5">
              <a
                href={doc.file_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-1 h-7 rounded-md border border-border text-[11px] font-medium text-foreground hover:bg-muted transition-colors"
              >
                <Eye className="w-3 h-3" /> View
              </a>
              <a
                href={doc.file_url}
                download={doc.file_name}
                className="flex items-center justify-center gap-1 h-7 px-2 rounded-md border border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                title={`Download ${doc.file_name}`}
              >
                <Download className="w-3 h-3" /> Download
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}