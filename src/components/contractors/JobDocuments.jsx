import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { FileText, Download, ChevronDown, ChevronUp, Loader2, ExternalLink } from 'lucide-react';
import { format } from 'date-fns';

export default function JobDocuments({ quoteId, quoteNumber, contractorEmail }) {
  const [open, setOpen] = useState(false);

  // Fetch all non-photo attachments for this quote
  const { data: attachments = [], isLoading: loadingAttachments } = useQuery({
    queryKey: ['job-docs-attachments', quoteId],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: quoteId }),
    enabled: !!quoteId && open,
  });

  // Fetch scope email logs sent to this contractor
  const { data: scopeLogs = [], isLoading: loadingScopes } = useQuery({
    queryKey: ['job-docs-scopes', quoteId, contractorEmail],
    queryFn: async () => {
      if (!contractorEmail) return [];
      const logs = await base44.entities.EmailLog.filter({ quote_id: quoteId, type: 'scope', recipient_email: contractorEmail });
      return logs.filter(l => l.status === 'success');
    },
    enabled: !!quoteId && !!contractorEmail && open,
  });

  // Signed contract uploads
  const { data: contractLogs = [], isLoading: loadingContracts } = useQuery({
    queryKey: ['job-docs-contracts', quoteId],
    queryFn: () => base44.entities.SignedContractUploadLog ? base44.entities.SignedContractUploadLog.filter({ quote_id: quoteId }) : Promise.resolve([]),
    enabled: !!quoteId && open,
  });

  const isLoading = loadingAttachments || loadingScopes || loadingContracts;

  // Build a unified document list
  const docs = [];

  // Scope PDF email logs (with PDF URL or viewable HTML)
  scopeLogs.forEach(log => {
    let trade = null, versionLabel = null, pdfUrl = null, htmlContent = null;
    try {
      const d = JSON.parse(log.details || '{}');
      trade = d.trade;
      versionLabel = d.versionLabel;
      pdfUrl = d.pdfUrl;
      htmlContent = d.htmlContent;
    } catch {}
    const label = [versionLabel, trade ? `${trade} Scope` : 'Scope'].filter(Boolean).join(' — ');
    docs.push({
      id: `scope-${log.id}`,
      label,
      subtitle: log.created_date ? `Sent ${format(new Date(log.created_date), 'MMM d, yyyy')}` : 'Scope PDF',
      type: 'scope',
      url: pdfUrl || null,
      html: htmlContent || null,
    });
  });

  // File attachments (PDFs and documents only)
  attachments
    .filter(a => a.attachment_type !== 'Photo' && a.file_url)
    .forEach(a => {
      docs.push({
        id: `att-${a.id}`,
        label: a.file_name || 'Document',
        subtitle: a.created_date ? format(new Date(a.created_date), 'MMM d, yyyy') : 'Attachment',
        type: 'attachment',
        url: a.file_url,
        html: null,
      });
    });

  // Signed contract uploads
  contractLogs.forEach(log => {
    if (log.file_url) {
      docs.push({
        id: `contract-${log.id}`,
        label: 'Signed Contract',
        subtitle: log.uploaded_date ? format(new Date(log.uploaded_date), 'MMM d, yyyy') : 'Contract',
        type: 'contract',
        url: log.file_url,
        html: null,
      });
    }
  });

  const scopeDocs = docs.filter(d => d.type === 'scope');
  const otherDocs = docs.filter(d => d.type !== 'scope');

  const renderDoc = (doc) => (
    <div key={doc.id} className={`flex items-center justify-between px-3 py-2.5 rounded-lg border ${
      doc.type === 'scope' ? 'bg-blue-50 text-blue-700 border-blue-200' :
      doc.type === 'contract' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
      'bg-slate-50 text-slate-700 border-slate-200'
    }`}>
      <div className="flex items-center gap-2.5 min-w-0">
        <FileText className="w-4 h-4 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-medium truncate">{doc.label}</p>
          <p className="text-xs opacity-70">{doc.subtitle}</p>
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0 ml-2">
        {doc.url && (
          <a href={doc.url} target="_blank" rel="noopener noreferrer">
            <Button size="sm" variant="outline" className="h-7 gap-1 text-xs px-2">
              <Download className="w-3 h-3" /> Download
            </Button>
          </a>
        )}
        {doc.html && !doc.url && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-xs px-2"
            onClick={() => {
              const w = window.open('', '_blank');
              w.document.write(doc.html);
              w.document.close();
            }}
          >
            <ExternalLink className="w-3 h-3" /> View
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="border-t">
      <button
        className="w-full px-5 py-3 flex items-center justify-between hover:bg-muted/20 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-indigo-500" />
          <span className="text-sm font-semibold text-indigo-800">Project Documents</span>
          {(docs.length > 0 || !open) && (
            <span className="text-xs bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-full px-2 py-0.5 font-semibold">
              {open ? docs.length : '...'}
            </span>
          )}
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-5 pb-4 space-y-4">
          {isLoading ? (
            <div className="flex justify-center py-6">
              <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
            </div>
          ) : docs.length === 0 ? (
            <p className="text-xs text-muted-foreground italic text-center py-4">No documents available yet.</p>
          ) : (
            <>
              {scopeDocs.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide mb-2">Scope Documents</p>
                  <div className="space-y-2">{scopeDocs.map(renderDoc)}</div>
                </div>
              )}
              {otherDocs.length > 0 && (
                <div>
                  {scopeDocs.length > 0 && <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">Project Files</p>}
                  <div className="space-y-2">{otherDocs.map(renderDoc)}</div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}