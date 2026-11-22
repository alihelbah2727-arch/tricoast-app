import React, { useState, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { Upload, Trash2, FileText, Download, FileImage, File } from 'lucide-react';
import { format } from 'date-fns';

const DOC_LABELS = [
  'Signed Contract',
  'Employment Agreement',
  'Certification',
  'ID / Government ID',
  'Background Check',
  'Offer Letter',
  'Non-Disclosure Agreement',
  'Tax Form',
  'Other',
];

const LABEL_COLORS = {
  'Signed Contract': 'bg-emerald-50 text-emerald-700',
  'Employment Agreement': 'bg-blue-50 text-blue-700',
  'Certification': 'bg-purple-50 text-purple-700',
  'ID / Government ID': 'bg-amber-50 text-amber-700',
  'Background Check': 'bg-slate-100 text-slate-700',
  'Offer Letter': 'bg-teal-50 text-teal-700',
  'Non-Disclosure Agreement': 'bg-red-50 text-red-700',
  'Tax Form': 'bg-orange-50 text-orange-700',
  'Other': 'bg-muted text-muted-foreground',
};

function FileIcon({ fileType }) {
  if (fileType?.startsWith('image/')) return <FileImage className="w-4 h-4 text-blue-500" />;
  if (fileType === 'application/pdf') return <FileText className="w-4 h-4 text-red-500" />;
  return <File className="w-4 h-4 text-muted-foreground" />;
}

function formatBytes(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function EmployeeDocumentsPanel({ employee, onUpdated }) {
  const [uploading, setUploading] = useState(false);
  const [pendingLabel, setPendingLabel] = useState('Other');
  const [filterLabel, setFilterLabel] = useState('');
  const fileInputRef = useRef(null);
  const queryClient = useQueryClient();

  const documents = employee?.documents || [];

  const filtered = filterLabel ? documents.filter(d => d.label === filterLabel) : documents;

  const saveDocuments = async (newDocs) => {
    await base44.entities.Employee.update(employee.id, { documents: newDocs });
    queryClient.invalidateQueries({ queryKey: ['employees'] });
    onUpdated?.();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      const newDoc = {
        name: file.name,
        label: pendingLabel,
        url: file_url,
        file_type: file.type,
        file_size: file.size,
        uploaded_date: new Date().toISOString(),
      };
      await saveDocuments([...documents, newDoc]);
      toast.success(`"${file.name}" uploaded.`);
    } catch (err) {
      toast.error('Upload failed. Please try again.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDelete = async (idx) => {
    if (!confirm('Remove this document?')) return;
    await saveDocuments(documents.filter((_, i) => i !== idx));
    toast.success('Document removed.');
  };

  return (
    <div className="space-y-4">
      {/* Upload area */}
      <div className="rounded-xl border border-dashed border-primary/40 bg-primary/5 p-4 space-y-3">
        <p className="text-xs font-semibold text-foreground">Upload Document</p>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            className="h-9 text-sm border border-input rounded-md px-2 bg-white focus:outline-none flex-1 min-w-36"
            value={pendingLabel}
            onChange={e => setPendingLabel(e.target.value)}
          >
            {DOC_LABELS.map(l => <option key={l} value={l}>{l}</option>)}
          </select>
          <Button
            size="sm"
            className="gap-2 h-9 shrink-0"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="w-4 h-4" />
            {uploading ? 'Uploading...' : 'Choose File'}
          </Button>
        </div>
        <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} />
        <p className="text-xs text-muted-foreground">Accepted: PDF, images, Word docs, etc.</p>
      </div>

      {/* Filter */}
      {documents.length > 0 && (
        <div className="flex gap-2 flex-wrap items-center">
          <span className="text-xs text-muted-foreground font-medium">Filter:</span>
          <button
            className={`text-xs rounded-full px-2.5 py-0.5 border transition-colors ${!filterLabel ? 'bg-primary text-primary-foreground border-primary' : 'border-border hover:bg-muted'}`}
            onClick={() => setFilterLabel('')}
          >
            All ({documents.length})
          </button>
          {[...new Set(documents.map(d => d.label))].map(label => (
            <button
              key={label}
              className={`text-xs rounded-full px-2.5 py-0.5 border transition-colors ${filterLabel === label ? 'bg-primary text-primary-foreground border-primary' : 'border-border hover:bg-muted'}`}
              onClick={() => setFilterLabel(l => l === label ? '' : label)}
            >
              {label} ({documents.filter(d => d.label === label).length})
            </button>
          ))}
        </div>
      )}

      {/* Document list */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground gap-2">
          <FileText className="w-8 h-8 opacity-30" />
          <p className="text-sm">{documents.length === 0 ? 'No documents uploaded yet.' : 'No documents match this filter.'}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((doc, idx) => {
            const realIdx = documents.indexOf(doc);
            return (
              <div key={idx} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 hover:shadow-sm transition-shadow">
                <FileIcon fileType={doc.file_type} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{doc.name}</p>
                  <div className="flex items-center gap-2 flex-wrap mt-0.5">
                    <span className={`text-xs font-medium rounded-full px-2 py-0.5 ${LABEL_COLORS[doc.label] || 'bg-muted text-muted-foreground'}`}>{doc.label}</span>
                    {doc.file_size && <span className="text-xs text-muted-foreground">{formatBytes(doc.file_size)}</span>}
                    {doc.uploaded_date && <span className="text-xs text-muted-foreground">{format(new Date(doc.uploaded_date), 'MMM d, yyyy')}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <a href={doc.url} target="_blank" rel="noopener noreferrer">
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-primary">
                      <Download className="w-3.5 h-3.5" />
                    </Button>
                  </a>
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => handleDelete(realIdx)}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}