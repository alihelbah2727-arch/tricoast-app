import { fetchCompleteRecords } from '@/lib/kpiFetch';
import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Paperclip, Upload, Trash2, FileText, Loader2, ExternalLink, ImageIcon, PenLine, Eye, AlertCircle, ChevronDown, Package } from 'lucide-react';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import AttachmentLightbox from '@/components/quote/AttachmentLightbox';
import { isHeicFile, heicFileToPdf } from '@/lib/heicToPdf';
import { useLanguage } from '@/lib/LanguageContext';
import { hasDrawingOrPhoto } from '@/lib/attachmentUtils';

function formatFileSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const TYPE_CONFIG = {
  Drawing: { label: 'Drawing', icon: PenLine, color: 'text-blue-600 bg-blue-50' },
  Photo: { label: 'Photo', icon: ImageIcon, color: 'text-emerald-600 bg-emerald-50' },
  Material: { label: 'Material', icon: Package, color: 'text-amber-700 bg-amber-50' },
};

export default function AttachmentsPanel({ quoteId, tempKey }) {
  const { label } = useLanguage();
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [pendingFiles, setPendingFiles] = useState(null); // array of { file, type }
  const [selectedType, setSelectedType] = useState(null);
  const [editingNames, setEditingNames] = useState({});
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const queryClient = useQueryClient();

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (!files.length) return;
    setPendingFiles(files.map(file => ({ file, type: 'Photo' })));
  };

  const handleDragOver = (e) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = () => setIsDragging(false);

  // For new quotes, use a temp key so uploads show immediately
  const effectiveId = quoteId === 'new' ? (tempKey || 'new') : quoteId;

  const { data: attachments = [], isLoading } = useQuery({
    queryKey: ['attachments', effectiveId],
    queryFn: () => fetchCompleteRecords('QuoteAttachment', { quote_id: effectiveId }),
    enabled: !!effectiveId,
  });

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    setPendingFiles(files.map(file => ({ file, type: 'Photo' })));
    e.target.value = '';
  };

  const setPendingFileType = (index, type) => {
    setPendingFiles(prev => prev.map((item, i) => i === index ? { ...item, type } : item));
  };

  const confirmUpload = async () => {
    if (!pendingFiles) return;
    setUploading(true);
    const filesSnapshot = pendingFiles;
    setPendingFiles(null);
    for (const { file, type } of filesSnapshot) {
      const uploadedFile = isHeicFile(file) ? await heicFileToPdf(file) : file;
      const { file_url } = await base44.integrations.Core.UploadFile({ file: uploadedFile });
      await base44.entities.QuoteAttachment.create({
        quote_id: effectiveId,
        file_name: uploadedFile.name,
        file_url,
        file_type: uploadedFile.type,
        file_size: uploadedFile.size,
        attachment_type: type,
      });
    }
    queryClient.invalidateQueries({ queryKey: ['attachments', effectiveId] });
    setUploading(false);
    toast.success(`${filesSnapshot.length} file(s) uploaded`);
  };

  const handleDelete = async (attachment) => {
    await base44.entities.QuoteAttachment.delete(attachment.id);
    queryClient.invalidateQueries({ queryKey: ['attachments', effectiveId] });
    toast.success('Attachment removed');
  };

  const handleNameChange = (id, value) => {
    setEditingNames(prev => ({ ...prev, [id]: value }));
  };

  const handleNameBlur = async (att) => {
    const newName = editingNames[att.id];
    if (newName === undefined || newName === att.file_name) return;
    await base44.entities.QuoteAttachment.update(att.id, { file_name: newName });
    queryClient.invalidateQueries({ queryKey: ['attachments', effectiveId] });
    setEditingNames(prev => { const n = { ...prev }; delete n[att.id]; return n; });
  };

  const getDisplayName = (att) => editingNames[att.id] !== undefined ? editingNames[att.id] : att.file_name;

  const handleChangeType = async (att, type) => {
    if (att.attachment_type === type) return;
    await base44.entities.QuoteAttachment.update(att.id, { attachment_type: type });
    queryClient.invalidateQueries({ queryKey: ['attachments', effectiveId] });
    toast.success(`Label changed to ${type}`);
  };

  return (
    <div>
      {lightboxIndex !== null && (
        <AttachmentLightbox
          attachments={attachments}
          startIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Type selection dialog */}
      <Dialog open={!!pendingFiles} onOpenChange={open => !open && setPendingFiles(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Categorize Files Before Uploading</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 max-h-[60vh] overflow-y-auto pr-1">
            {(pendingFiles || []).map((item, index) => {
              return (
                <div key={index} className="flex flex-col gap-2 p-3 rounded-lg border border-border bg-muted/20">
                  <div className="flex items-start gap-2">
                    <FileText className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                    <span className="text-sm font-medium break-all">{item.file.name}</span>
                  </div>
                  <div className="flex gap-1.5 flex-wrap pl-6">
                    {Object.entries(TYPE_CONFIG).map(([type, cfg]) => {
                      const Icon = cfg.icon;
                      return (
                        <button
                          key={type}
                          onClick={() => setPendingFileType(index, type)}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all ${item.type === type ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background text-muted-foreground hover:border-primary/50'}`}
                        >
                          <Icon className="w-3.5 h-3.5" />{cfg.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          <DialogFooter className="mt-2">
            <Button variant="outline" onClick={() => setPendingFiles(null)}>{label('Cancel')}</Button>
            <Button onClick={confirmUpload} disabled={uploading}>
              {uploading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              Upload {pendingFiles?.length || 0} File{(pendingFiles?.length || 0) !== 1 ? 's' : ''}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {!hasDrawingOrPhoto(attachments) && attachments.length >= 0 && (
        <div className="flex items-center gap-2 mb-4 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-amber-700 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{label('At least one Drawing or Photo attachment is required. Commission will not be paid until at least one Drawing or Photo is attached.')}</span>
        </div>
      )}
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs text-muted-foreground">
          {attachments.length} attachment{attachments.length !== 1 ? 's' : ''}
        </p>
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
        >
          {uploading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Upload className="w-4 h-4" />
          )}
          {uploading ? label('Uploading...') : label('Upload File')}
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-4">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : attachments.length === 0 ? (
        <div
          className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${isDragging ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50 hover:bg-muted/20'}`}
          onClick={() => fileInputRef.current?.click()}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
        >
          <Paperclip className="w-6 h-6 text-muted-foreground mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">{isDragging ? 'Drop files here' : 'Click or drag & drop to upload'}</p>
          <p className="text-xs text-muted-foreground mt-1">PDF, images, Word docs, etc.</p>
        </div>
      ) : (
        <div
          className={`space-y-2 rounded-lg transition-colors ${isDragging ? 'ring-2 ring-primary ring-offset-2 bg-primary/5' : ''}`}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
        >
          {attachments.map(att => {
            const typeKey = att.attachment_type && TYPE_CONFIG[att.attachment_type] ? att.attachment_type : 'Photo';
            const cfg = TYPE_CONFIG[typeKey];
            const Icon = cfg.icon;
            return (
              <div key={att.id} className="flex items-center gap-3 p-3 rounded-lg border border-border/50 bg-muted/20" title={att.file_name}>
                <button
                  className="shrink-0 hover:opacity-80 transition-opacity"
                  onClick={() => setLightboxIndex(attachments.indexOf(att))}
                  title="Preview"
                >
                  <FileText className="w-4 h-4 text-muted-foreground" />
                </button>
                <div className="flex-1 min-w-0">
                  <Input
                    value={getDisplayName(att)}
                    onChange={e => handleNameChange(att.id, e.target.value)}
                    onBlur={() => handleNameBlur(att)}
                    className="h-7 text-sm px-2 py-0 font-medium border-transparent hover:border-input focus:border-input bg-transparent"
                  />
                  <div className="flex items-center gap-2 mt-0.5">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium transition-colors hover:opacity-80 ${cfg.color}`}>
                          <Icon className="w-3 h-3" />{cfg.label}<ChevronDown className="w-3 h-3" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        {Object.entries(TYPE_CONFIG).map(([type, typeCfg]) => {
                          const TIcon = typeCfg.icon;
                          return (
                            <DropdownMenuItem key={type} onClick={() => handleChangeType(att, type)} className="gap-2">
                              <TIcon className="w-3.5 h-3.5" />{typeCfg.label}
                            </DropdownMenuItem>
                          );
                        })}
                      </DropdownMenuContent>
                    </DropdownMenu>
                    {att.file_size && (
                      <p className="text-xs text-muted-foreground">{formatFileSize(att.file_size)}</p>
                    )}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-foreground"
                  onClick={() => setLightboxIndex(attachments.indexOf(att))}
                  title="Preview"
                >
                  <Eye className="w-4 h-4" />
                </Button>
                <a href={att.file_url} target="_blank" rel="noopener noreferrer">
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground">
                    <ExternalLink className="w-4 h-4" />
                  </Button>
                </a>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-destructive hover:text-destructive"
                  onClick={() => handleDelete(att)}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            );
          })}
          <button
            className="w-full text-xs text-muted-foreground hover:text-foreground flex items-center justify-center gap-1.5 py-2 border-2 border-dashed border-border/50 rounded-lg hover:border-primary/40 transition-colors"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="w-3 h-3" /> {label('Add more files or drag & drop here')}
          </button>
        </div>
      )}
    </div>
  );
}