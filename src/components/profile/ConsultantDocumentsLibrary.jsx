import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FolderOpen, Upload, Download, Trash2, Loader2, FileText, Search, Plus, X } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';

export const DOCUMENT_CATEGORIES = [
  'Sales & Quoting',
  'Contracts & Legal',
  'Pricing & Catalog',
  'Scheduling & Jobs',
  'Materials & Purchasing',
  'Finance & Commissions',
  'HR & Policies',
  'Training',
  'Other',
];

// Who may add or remove library documents. Consultants (role 'user') only read.
const MANAGER_ROLES = ['admin', 'sales_manager', 'operations_manager', 'data_admin'];

function formatSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ConsultantDocumentsLibrary({ user }) {
  const queryClient = useQueryClient();
  const canManage = MANAGER_ROLES.includes(user?.role);

  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(DOCUMENT_CATEGORIES[0]);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const { data: documents = [], isLoading } = useQuery({
    queryKey: ['consultant-documents'],
    queryFn: () => base44.entities.ConsultantDocument.list('-created_date', 500),
  });

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (categoryFilter !== 'all' && d.category !== categoryFilter) return false;
      if (!s) return true;
      return (
        (d.title || '').toLowerCase().includes(s) ||
        (d.description || '').toLowerCase().includes(s) ||
        (d.file_name || '').toLowerCase().includes(s)
      );
    });
  }, [documents, categoryFilter, search]);

  // Group by category, keeping the library's category order and hiding empty ones.
  const grouped = useMemo(() => {
    return DOCUMENT_CATEGORIES
      .map((cat) => [cat, filtered.filter((d) => (d.category || 'Other') === cat)])
      .filter(([, items]) => items.length > 0);
  }, [filtered]);

  const resetForm = () => {
    setFile(null);
    setTitle('');
    setDescription('');
    setCategory(DOCUMENT_CATEGORIES[0]);
  };

  const handleUpload = async () => {
    if (!file) { toast.error('Choose a file to upload'); return; }
    if (!title.trim()) { toast.error('Enter a document title'); return; }
    setUploading(true);
    try {
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      await base44.entities.ConsultantDocument.create({
        title: title.trim(),
        description: description.trim(),
        category,
        file_uri,
        file_name: file.name,
        file_type: file.type,
        file_size: file.size,
        uploaded_by_email: user?.email || '',
        uploaded_by_name: user?.display_name || user?.full_name || user?.email || '',
        uploaded_at: new Date().toISOString(),
      });
      queryClient.invalidateQueries({ queryKey: ['consultant-documents'] });
      resetForm();
      setShowUpload(false);
      toast.success('Document added to the library');
    } catch (err) {
      toast.error(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleOpen = async (doc) => {
    setBusyId(doc.id);
    try {
      const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: doc.file_uri, expires_in: 900 });
      window.open(signed_url, '_blank', 'noopener');
    } catch (err) {
      toast.error(err.message || 'Could not open document');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (doc) => {
    if (!window.confirm(`Remove "${doc.title}" from the library?`)) return;
    setBusyId(doc.id);
    try {
      await base44.entities.ConsultantDocument.delete(doc.id);
      queryClient.invalidateQueries({ queryKey: ['consultant-documents'] });
      toast.success('Document removed');
    } catch (err) {
      toast.error(err.message || 'Could not remove document');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10">
              <FolderOpen className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h2 className="font-semibold">Company Documents</h2>
              <p className="text-sm text-muted-foreground">
                {documents.length} document{documents.length === 1 ? '' : 's'} shared with consultants
              </p>
            </div>
          </div>
          {canManage && (
            <Button size="sm" className="gap-2" onClick={() => setShowUpload((v) => !v)}>
              {showUpload ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {showUpload ? 'Cancel' : 'Add Document'}
            </Button>
          )}
        </div>

        {canManage && showUpload && (
          <div className="mt-4 pt-4 border-t space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Title</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. 2026 Price Book" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Category</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {DOCUMENT_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Note for consultants (optional)</Label>
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="What this document is for…" />
            </div>
            <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-muted-foreground/30 rounded-lg p-5 cursor-pointer hover:bg-muted/40">
              <Upload className="w-5 h-5 text-muted-foreground" />
              <span className="text-xs text-muted-foreground text-center">
                {file ? file.name : 'Click to choose a file (PDF, Word, Excel, image)'}
              </span>
              <input type="file" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>
            <Button onClick={handleUpload} disabled={uploading} className="gap-2">
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {uploading ? 'Uploading…' : 'Upload Document'}
            </Button>
          </div>
        )}
      </Card>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search documents…" className="pl-8 h-9 text-sm" />
        </div>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="sm:w-56 h-9 text-sm"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {DOCUMENT_CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="w-7 h-7 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : grouped.length === 0 ? (
        <Card className="p-10 text-center">
          <FileText className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">
            {documents.length === 0 ? 'No documents have been shared yet.' : 'No documents match your search.'}
          </p>
        </Card>
      ) : (
        <div className="space-y-5">
          {grouped.map(([cat, items]) => (
            <div key={cat}>
              <div className="flex items-center gap-2 mb-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{cat}</h3>
                <span className="text-xs text-muted-foreground">({items.length})</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {items.map((doc) => (
                  <Card key={doc.id} className="p-3 flex items-start gap-3">
                    <div className="p-2 rounded-lg bg-muted shrink-0">
                      <FileText className="w-4 h-4 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">{doc.title}</p>
                      {doc.description && <p className="text-xs text-muted-foreground line-clamp-2">{doc.description}</p>}
                      <p className="text-[11px] text-muted-foreground mt-1 truncate">
                        {doc.uploaded_at ? format(new Date(doc.uploaded_at), 'MMM d, yyyy') : doc.created_date ? format(new Date(doc.created_date), 'MMM d, yyyy') : ''}
                        {doc.file_size ? ` · ${formatSize(doc.file_size)}` : ''}
                        {doc.uploaded_by_name ? ` · ${doc.uploaded_by_name}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" disabled={busyId === doc.id} onClick={() => handleOpen(doc)}>
                        {busyId === doc.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                        Open
                      </Button>
                      {canManage && (
                        <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-destructive hover:text-destructive hover:bg-destructive/10" disabled={busyId === doc.id} onClick={() => handleDelete(doc)}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}