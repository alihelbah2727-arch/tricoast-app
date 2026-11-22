// Documents section of the Lead Details Files tab — files uploaded to the lead
// plus text documents/notes created directly on the lead.
import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { format } from 'date-fns';
import { FileText, Upload, Loader2, ExternalLink, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

export default function LeadDocumentsSection({ lead, onLeadUpdate }) {
  const [uploading, setUploading] = useState(false);
  const [showNewDoc, setShowNewDoc] = useState(false);
  const [newDocName, setNewDocName] = useState('');
  const [newDocContent, setNewDocContent] = useState('');
  const [creating, setCreating] = useState(false);
  const documents = lead.lead_documents || [];

  const handleUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    setUploading(true);
    const existing = lead.lead_documents || [];
    const newDocs = [];
    for (const file of files) {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      newDocs.push({ url: file_url, name: file.name, type: 'file', uploaded_at: new Date().toISOString() });
    }
    await base44.entities.Lead.update(lead.id, { lead_documents: [...existing, ...newDocs] });
    onLeadUpdate();
    setUploading(false);
    toast.success(`${newDocs.length} document(s) uploaded`);
    e.target.value = '';
  };

  const handleCreate = async () => {
    if (!newDocName.trim()) return;
    setCreating(true);
    const existing = lead.lead_documents || [];
    const doc = { name: newDocName.trim(), content: newDocContent, type: 'note', created_at: new Date().toISOString() };
    await base44.entities.Lead.update(lead.id, { lead_documents: [...existing, doc] });
    onLeadUpdate();
    setNewDocName('');
    setNewDocContent('');
    setShowNewDoc(false);
    setCreating(false);
    toast.success('Document created');
  };

  const handleDelete = async (idx) => {
    const updated = (lead.lead_documents || []).filter((_, i) => i !== idx);
    await base44.entities.Lead.update(lead.id, { lead_documents: updated });
    onLeadUpdate();
  };

  return (
    <section className="rounded-xl border border-border">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
        <FileText className="w-4 h-4 text-primary" />
        <h3 className="text-sm font-semibold">Documents</h3>
        <span className="text-xs text-muted-foreground">{documents.length} item(s)</span>
      </div>

      <div className="p-4 space-y-4">
        <div className="flex gap-2">
          <label className={`flex-1 flex items-center justify-center gap-2 border-2 border-dashed rounded-xl p-3 cursor-pointer transition-colors hover:border-primary/50 hover:bg-primary/5 text-sm text-muted-foreground ${uploading ? 'opacity-50 pointer-events-none' : ''}`}>
            <input type="file" multiple className="hidden" onChange={handleUpload} />
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {uploading ? 'Uploading...' : 'Upload File'}
          </label>
          <button
            onClick={() => setShowNewDoc(v => !v)}
            className="flex-1 flex items-center justify-center gap-2 border-2 border-dashed rounded-xl p-3 text-sm text-muted-foreground hover:border-primary/50 hover:bg-primary/5 transition-colors"
          >
            <FileText className="w-4 h-4" /> Create Document
          </button>
        </div>

        {showNewDoc && (
          <div className="border rounded-xl p-4 space-y-3 bg-muted/20">
            <p className="text-sm font-semibold">New Document</p>
            <Input placeholder="Document name..." value={newDocName} onChange={e => setNewDocName(e.target.value)} />
            <Textarea placeholder="Document content / notes..." value={newDocContent} onChange={e => setNewDocContent(e.target.value)} rows={5} />
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setShowNewDoc(false)} className="flex-1">Cancel</Button>
              <Button size="sm" onClick={handleCreate} disabled={creating || !newDocName.trim()} className="flex-1 gap-1">
                {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                Save
              </Button>
            </div>
          </div>
        )}

        {documents.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">No documents yet. Upload a file or create a new document.</p>
        ) : (
          <div className="space-y-2">
            {documents.map((doc, i) => (
              <div key={i} className="flex items-start gap-3 p-3 bg-muted/30 rounded-lg border">
                <div className={`p-2 rounded-lg shrink-0 ${doc.type === 'note' ? 'bg-amber-50' : 'bg-blue-50'}`}>
                  <FileText className={`w-4 h-4 ${doc.type === 'note' ? 'text-amber-500' : 'text-blue-500'}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{doc.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {doc.type === 'note' ? 'Text Document' : 'Uploaded File'} ·{' '}
                    {doc.uploaded_at || doc.created_at ? format(new Date(doc.uploaded_at || doc.created_at), 'MMM d, yyyy') : ''}
                  </p>
                  {doc.type === 'note' && doc.content && (
                    <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap line-clamp-3">{doc.content}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {doc.url && (
                    <a href={doc.url} target="_blank" rel="noopener noreferrer" className="p-1.5 rounded hover:bg-muted transition-colors" title="Open">
                      <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
                    </a>
                  )}
                  <button onClick={() => handleDelete(i)} className="p-1.5 rounded hover:bg-red-50 transition-colors" title="Delete">
                    <Trash2 className="w-3.5 h-3.5 text-muted-foreground hover:text-red-500" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}