import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FolderOpen, FolderPlus, FileText, Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import FolderBreadcrumb from './documents/FolderBreadcrumb';
import FolderTile from './documents/FolderTile';
import DocumentTile from './documents/DocumentTile';
import NewFolderDialog from './documents/NewFolderDialog';
import MoveDocumentDialog from './documents/MoveDocumentDialog';
import DocumentUploadForm from './documents/DocumentUploadForm';
import { childFolders, folderPath, folderStats, subtreeFolderIds } from './documents/folderTree';

export { DOCUMENT_CATEGORIES } from '@/lib/documentCategories';

// Who may organise the library (folders, uploads, moves, deletes). Consultants only browse.
const MANAGER_ROLES = ['admin', 'sales_manager', 'operations_manager', 'data_admin'];

export default function ConsultantDocumentsLibrary({ user }) {
  const queryClient = useQueryClient();
  const canManage = MANAGER_ROLES.includes(user?.role);
  const [currentFolderId, setCurrentFolderId] = useState('');
  const [search, setSearch] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const [folderDialog, setFolderDialog] = useState(null); // { mode: 'create' | 'rename', folder }
  const [movingDoc, setMovingDoc] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const { data: folders = [], isLoading: foldersLoading } = useQuery({
    queryKey: ['consultant-document-folders'],
    queryFn: () => base44.entities.ConsultantDocumentFolder.list('name', 500),
  });
  const { data: documents = [], isLoading: docsLoading } = useQuery({
    queryKey: ['consultant-documents'],
    queryFn: () => base44.entities.ConsultantDocument.list('-created_date', 500),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['consultant-documents'] });
    queryClient.invalidateQueries({ queryKey: ['consultant-document-folders'] });
  };

  // Documents saved before the folder tree existed carry no folder. The first
  // manager to open the library files each of them into a folder named after
  // their category, so nothing is lost or hidden.
  const migratedRef = useRef(false);
  useEffect(() => {
    if (!canManage || migratedRef.current || foldersLoading || docsLoading) return;
    const legacy = documents.filter((d) => !d.folder_id);
    if (legacy.length === 0) { migratedRef.current = true; return; }
    migratedRef.current = true;
    (async () => {
      const rootFolders = childFolders(folders, '');
      const byName = new Map(rootFolders.map((f) => [(f.name || '').toLowerCase(), f]));
      const groups = new Map();
      legacy.forEach((d) => {
        const cat = d.category || 'Other';
        if (!groups.has(cat)) groups.set(cat, []);
        groups.get(cat).push(d);
      });
      const updates = [];
      for (const [cat, docs] of groups) {
        let folder = byName.get(cat.toLowerCase());
        if (!folder) {
          folder = await base44.entities.ConsultantDocumentFolder.create({
            name: cat,
            parent_id: '',
            created_by_email: user?.email || '',
            created_by_name: user?.display_name || user?.full_name || user?.email || '',
          });
          byName.set(cat.toLowerCase(), folder);
        }
        docs.forEach((d) => updates.push({ id: d.id, folder_id: folder.id }));
      }
      for (let i = 0; i < updates.length; i += 200) {
        await base44.entities.ConsultantDocument.bulkUpdate(updates.slice(i, i + 200));
      }
      invalidate();
    })().catch(() => {
      migratedRef.current = false;
      toast.error('Could not file existing documents into folders');
    });
  }, [canManage, foldersLoading, docsLoading, folders, documents, user, queryClient]);

  const path = useMemo(() => folderPath(folders, currentFolderId), [folders, currentFolderId]);
  const currentFolder = path[path.length - 1] || null;
  const subfolders = useMemo(() => childFolders(folders, currentFolderId), [folders, currentFolderId]);
  const currentDocs = useMemo(
    () => documents.filter((d) => (d.folder_id || '') === (currentFolderId || '')),
    [documents, currentFolderId]
  );

  const searchTerm = search.trim().toLowerCase();
  const searchResults = useMemo(() => {
    if (!searchTerm) return [];
    const ids = new Set(subtreeFolderIds(folders, currentFolderId));
    return documents.filter((d) => {
      if (!ids.has(d.folder_id || '')) return false;
      return (
        (d.title || '').toLowerCase().includes(searchTerm) ||
        (d.description || '').toLowerCase().includes(searchTerm) ||
        (d.file_name || '').toLowerCase().includes(searchTerm)
      );
    });
  }, [documents, folders, currentFolderId, searchTerm]);

  // The open folder can disappear (deleted in another tab) — fall back to the top level.
  useEffect(() => {
    if (currentFolderId && !foldersLoading && !folders.some((f) => f.id === currentFolderId)) {
      setCurrentFolderId('');
    }
  }, [currentFolderId, folders, foldersLoading]);

  const folderLocationLabel = (folderId) => {
    const parts = folderPath(folders, folderId).map((f) => f.name);
    return parts.length > 0 ? parts.join(' / ') : 'Top level';
  };

  const handleCreateFolder = async (name) => {
    try {
      await base44.entities.ConsultantDocumentFolder.create({
        name,
        parent_id: currentFolderId || '',
        created_by_email: user?.email || '',
        created_by_name: user?.display_name || user?.full_name || user?.email || '',
      });
      invalidate();
      toast.success('Folder created');
      return true;
    } catch (err) {
      toast.error(err.message || 'Could not create folder');
      return false;
    }
  };

  const handleRenameFolder = async (name) => {
    try {
      await base44.entities.ConsultantDocumentFolder.update(folderDialog.folder.id, { name });
      invalidate();
      toast.success('Folder renamed');
      return true;
    } catch (err) {
      toast.error(err.message || 'Could not rename folder');
      return false;
    }
  };

  const handleDeleteFolder = async (folder) => {
    const stats = folderStats(folders, documents, folder.id);
    if (stats.documents > 0 || stats.folders > 0) {
      toast.error('This folder still holds documents or subfolders. Empty it first.');
      return;
    }
    if (!window.confirm(`Delete the folder "${folder.name}"?`)) return;
    try {
      await base44.entities.ConsultantDocumentFolder.delete(folder.id);
      invalidate();
      toast.success('Folder deleted');
    } catch (err) {
      toast.error(err.message || 'Could not delete folder');
    }
  };

  const handleUpload = async ({ file, title, description, category }) => {
    if (!file) { toast.error('Choose a file to upload'); return false; }
    if (!title.trim()) { toast.error('Enter a document title'); return false; }
    try {
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      await base44.entities.ConsultantDocument.create({
        title: title.trim(),
        description: description.trim(),
        category,
        folder_id: currentFolderId || '',
        file_uri,
        file_name: file.name,
        file_type: file.type,
        file_size: file.size,
        uploaded_by_email: user?.email || '',
        uploaded_by_name: user?.display_name || user?.full_name || user?.email || '',
        uploaded_at: new Date().toISOString(),
      });
      invalidate();
      toast.success('Document added to the library');
      return true;
    } catch (err) {
      toast.error(err.message || 'Upload failed');
      return false;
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
      invalidate();
      toast.success('Document removed');
    } catch (err) {
      toast.error(err.message || 'Could not remove document');
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (targetFolderId) => {
    try {
      await base44.entities.ConsultantDocument.update(movingDoc.id, { folder_id: targetFolderId });
      invalidate();
      toast.success('Document moved');
    } catch (err) {
      toast.error(err.message || 'Could not move document');
    }
  };

  const isLoading = foldersLoading || docsLoading;
  const folderCount = folders.length;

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
                {documents.length} document{documents.length === 1 ? '' : 's'} in {folderCount} folder{folderCount === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          {canManage && (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="gap-2" onClick={() => setFolderDialog({ mode: 'create' })}>
                <FolderPlus className="w-4 h-4" />
                New Folder
              </Button>
              <Button size="sm" className="gap-2" onClick={() => setShowUpload((v) => !v)}>
                {showUpload ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                {showUpload ? 'Cancel' : 'Add Document'}
              </Button>
            </div>
          )}
        </div>

        {canManage && showUpload && (
          <DocumentUploadForm
            folderName={currentFolder?.name || 'Top level'}
            onUpload={handleUpload}
          />
        )}
      </Card>

      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="flex-1 min-w-0">
          <FolderBreadcrumb path={path} onNavigate={(id) => { setSearch(''); setCurrentFolderId(id); }} />
        </div>
        <div className="relative sm:w-64">
          <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={currentFolder ? `Search in ${currentFolder.name}…` : 'Search all documents…'}
            className="pl-8 h-9 text-sm"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="w-7 h-7 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : searchTerm ? (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {searchResults.length} match{searchResults.length === 1 ? '' : 'es'} in {currentFolder ? currentFolder.name : 'the library'}
          </p>
          {searchResults.length === 0 ? (
            <Card className="p-10 text-center">
              <FileText className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No documents match your search.</p>
            </Card>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {searchResults.map((doc) => (
                <DocumentTile
                  key={doc.id}
                  doc={doc}
                  canManage={canManage}
                  busy={busyId === doc.id}
                  locationLabel={folderLocationLabel(doc.folder_id)}
                  onOpen={() => handleOpen(doc)}
                  onMove={() => setMovingDoc(doc)}
                  onDelete={() => handleDelete(doc)}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {subfolders.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {subfolders.map((folder) => {
                const stats = folderStats(folders, documents, folder.id);
                return (
                  <FolderTile
                    key={folder.id}
                    folder={folder}
                    documentCount={stats.documents}
                    subfolderCount={stats.folders}
                    canManage={canManage}
                    onOpen={() => { setSearch(''); setCurrentFolderId(folder.id); }}
                    onRename={() => setFolderDialog({ mode: 'rename', folder })}
                    onDelete={() => handleDeleteFolder(folder)}
                  />
                );
              })}
            </div>
          )}

          {currentDocs.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {currentDocs.map((doc) => (
                <DocumentTile
                  key={doc.id}
                  doc={doc}
                  canManage={canManage}
                  busy={busyId === doc.id}
                  onOpen={() => handleOpen(doc)}
                  onMove={() => setMovingDoc(doc)}
                  onDelete={() => handleDelete(doc)}
                />
              ))}
            </div>
          )}

          {subfolders.length === 0 && currentDocs.length === 0 && (
            <Card className="p-10 text-center">
              <FileText className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">
                {documents.length === 0
                  ? 'No documents have been shared yet.'
                  : `This folder is empty${canManage ? ' — add a document or a subfolder to get started.' : '.'}`}
              </p>
            </Card>
          )}
        </div>
      )}

      <NewFolderDialog
        open={!!folderDialog}
        onOpenChange={(open) => { if (!open) setFolderDialog(null); }}
        title={folderDialog?.mode === 'rename' ? 'Rename folder' : 'New folder'}
        submitLabel={folderDialog?.mode === 'rename' ? 'Save' : 'Create folder'}
        initialName={folderDialog?.folder?.name || ''}
        parentLabel={folderDialog?.mode === 'create' ? (currentFolder?.name || 'the top level') : null}
        onSubmit={folderDialog?.mode === 'rename' ? handleRenameFolder : handleCreateFolder}
      />

      <MoveDocumentDialog
        open={!!movingDoc}
        onOpenChange={(open) => { if (!open) setMovingDoc(null); }}
        document={movingDoc}
        folders={folders}
        onMove={handleMove}
      />
    </div>
  );
}