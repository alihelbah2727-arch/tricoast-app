import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Paperclip, Upload, Trash2, FileText, Loader2, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';

function formatFileSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AttachmentsPanel({ quoteId }) {
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const queryClient = useQueryClient();

  const { data: attachments = [], isLoading } = useQuery({
    queryKey: ['attachments', quoteId],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;

    setUploading(true);
    for (const file of files) {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      await base44.entities.QuoteAttachment.create({
        quote_id: quoteId,
        file_name: file.name,
        file_url,
        file_type: file.type,
        file_size: file.size,
      });
    }
    queryClient.invalidateQueries({ queryKey: ['attachments', quoteId] });
    setUploading(false);
    toast.success(`${files.length} file(s) uploaded`);
    e.target.value = '';
  };

  const handleDelete = async (attachment) => {
    await base44.entities.QuoteAttachment.delete(attachment.id);
    queryClient.invalidateQueries({ queryKey: ['attachments', quoteId] });
    toast.success('Attachment removed');
  };

  return (
    <div>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleFileChange}
      />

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
          {uploading ? 'Uploading...' : 'Upload File'}
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-4">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : attachments.length === 0 ? (
        <div
          className="border-2 border-dashed border-border rounded-lg p-6 text-center cursor-pointer hover:border-primary/50 hover:bg-muted/20 transition-colors"
          onClick={() => fileInputRef.current?.click()}
        >
          <Paperclip className="w-6 h-6 text-muted-foreground mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">Click to upload attachments</p>
          <p className="text-xs text-muted-foreground mt-1">PDF, images, Word docs, etc.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {attachments.map(att => (
            <div key={att.id} className="flex items-center gap-3 p-3 rounded-lg border border-border/50 bg-muted/20">
              <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{att.file_name}</p>
                {att.file_size && (
                  <p className="text-xs text-muted-foreground">{formatFileSize(att.file_size)}</p>
                )}
              </div>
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
          ))}
          <button
            className="w-full text-xs text-muted-foreground hover:text-foreground flex items-center justify-center gap-1.5 py-2 border-2 border-dashed border-border/50 rounded-lg hover:border-primary/40 transition-colors"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="w-3 h-3" /> Add more files
          </button>
        </div>
      )}
    </div>
  );
}