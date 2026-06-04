import React, { useState, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Send, Paperclip, X, ImageIcon, Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import ReactQuill from 'react-quill';

const QUILL_MODULES = {
  toolbar: [
    [{ header: [2, 3, false] }],
    ['bold', 'italic', 'underline'],
    [{ list: 'ordered' }, { list: 'bullet' }],
    ['link'],
    ['clean'],
  ],
};

const QUILL_FORMATS = ['header', 'bold', 'italic', 'underline', 'list', 'bullet', 'link'];

export default function SoftwareUpdatePanel() {
  const [version, setVersion] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [previewing, setPreviewing] = useState(false);
  const fileInputRef = useRef(null);

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    e.target.value = '';

    for (const file of files) {
      const placeholder = { name: file.name, url: null, uploading: true };
      setAttachments(prev => [...prev, placeholder]);
      try {
        const { file_url } = await base44.integrations.Core.UploadFile({ file });
        setAttachments(prev => prev.map(a => a.name === file.name && a.uploading ? { name: file.name, url: file_url, uploading: false } : a));
      } catch {
        toast.error(`Failed to upload ${file.name}`);
        setAttachments(prev => prev.filter(a => !(a.name === file.name && a.uploading)));
      }
    }
  };

  const removeAttachment = (idx) => {
    setAttachments(prev => prev.filter((_, i) => i !== idx));
  };

  const handleSend = async () => {
    if (!subject.trim() || !message.trim()) {
      toast.error('Subject and message are required');
      return;
    }

    setSending(true);
    try {
      const uploadedUrls = attachments.filter(a => a.url).map(a => ({ name: a.name, url: a.url }));
      const res = await base44.functions.invoke('sendSoftwareUpdate', {
        version: version.trim() || null,
        subject: subject.trim(),
        message: message.trim(),
        downloadUrl: downloadUrl.trim() || null,
        attachments: uploadedUrls,
      });

      if (res.data.success) {
        toast.success(`${res.data.message}`);
        setVersion('');
        setSubject('');
        setMessage('');
        setDownloadUrl('');
        setAttachments([]);
        setPreviewing(false);
      } else {
        toast.error(res.data.error || 'Failed to send update');
      }
    } catch (error) {
      toast.error('Failed to send software update');
      console.error(error);
    } finally {
      setSending(false);
    }
  };

  const plainTextFromHtml = (html) => {
    const div = document.createElement('div');
    div.innerHTML = html;
    return div.textContent || div.innerText || '';
  };

  const isEmpty = !plainTextFromHtml(message).trim();

  return (
    <Card className="p-6 mt-6">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-sm font-semibold text-foreground">Send Software Update</h2>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 text-xs h-7"
          onClick={() => setPreviewing(p => !p)}
          disabled={!subject.trim() && isEmpty}
        >
          {previewing ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          {previewing ? 'Edit' : 'Preview'}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground mb-5">Notify all users about a new software version.</p>

      {previewing ? (
        /* ── Email Preview ── */
        <div className="border rounded-xl overflow-hidden">
          <div className="bg-muted/50 px-5 py-3 border-b space-y-1">
            <div className="text-xs text-muted-foreground"><span className="font-medium text-foreground">Subject:</span> {subject || '(no subject)'}</div>
            {version && <div className="text-xs text-muted-foreground"><span className="font-medium text-foreground">Version:</span> {version}</div>}
          </div>
          <div className="p-5 bg-white">
            {isEmpty ? (
              <p className="text-sm text-muted-foreground italic">No message content yet.</p>
            ) : (
              <div
                className="prose prose-sm max-w-none text-foreground"
                dangerouslySetInnerHTML={{ __html: message }}
              />
            )}
            {downloadUrl && (
              <div className="mt-4 pt-4 border-t">
                <a href={downloadUrl} target="_blank" rel="noreferrer" className="text-sm text-primary underline">
                  Download Update
                </a>
              </div>
            )}
            {attachments.filter(a => a.url).length > 0 && (
              <div className="mt-4 pt-4 border-t">
                <p className="text-xs font-medium text-muted-foreground mb-2">Attachments:</p>
                {attachments.filter(a => a.url).map((a, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs text-primary">
                    <Paperclip className="w-3 h-3" />
                    <a href={a.url} target="_blank" rel="noreferrer" className="underline">{a.name}</a>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ── Edit Form ── */
        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-2 block">Version (optional)</label>
            <Input placeholder="e.g., 2.1.0" value={version} onChange={e => setVersion(e.target.value)} disabled={sending} />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground mb-2 block">Subject *</label>
            <Input placeholder="e.g., Important Update - New Features Available" value={subject} onChange={e => setSubject(e.target.value)} disabled={sending} />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground mb-2 block">Message *</label>
            <div className="rounded-md border border-input overflow-hidden [&_.ql-container]:border-0 [&_.ql-toolbar]:border-0 [&_.ql-toolbar]:border-b [&_.ql-toolbar]:bg-muted/30 [&_.ql-editor]:min-h-[120px] [&_.ql-editor]:text-sm">
              <ReactQuill
                theme="snow"
                value={message}
                onChange={setMessage}
                modules={QUILL_MODULES}
                formats={QUILL_FORMATS}
                placeholder="Describe the update, new features, improvements, bug fixes..."
                readOnly={sending}
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground mb-2 block">Download URL (optional)</label>
            <Input placeholder="https://example.com/download" value={downloadUrl} onChange={e => setDownloadUrl(e.target.value)} disabled={sending} type="url" />
          </div>

          {/* Attachments */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-2 block">Attachments / Images (optional)</label>
            <input ref={fileInputRef} type="file" multiple accept="image/*,.pdf,.doc,.docx" className="hidden" onChange={handleFileChange} />
            <Button type="button" variant="outline" size="sm" className="gap-2 mb-3" onClick={() => fileInputRef.current?.click()} disabled={sending}>
              <Paperclip className="w-3.5 h-3.5" /> Attach Files
            </Button>
            {attachments.length > 0 && (
              <div className="space-y-2">
                {attachments.map((a, i) => (
                  <div key={i} className="flex items-center gap-2 bg-muted/40 rounded-md px-3 py-2 text-xs">
                    {a.uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" /> : <ImageIcon className="w-3.5 h-3.5 text-muted-foreground" />}
                    <span className="flex-1 truncate text-foreground">{a.name}</span>
                    {a.uploading ? <span className="text-muted-foreground">Uploading…</span> : (
                      <button onClick={() => removeAttachment(i)} className="text-muted-foreground hover:text-destructive">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <Button
        onClick={handleSend}
        disabled={sending || !subject.trim() || isEmpty || attachments.some(a => a.uploading)}
        className="w-full gap-2 mt-5"
      >
        {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        {sending ? 'Sending...' : 'Send Update to All Users'}
      </Button>
    </Card>
  );
}