import React, { useState, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Send, Paperclip, X, ImageIcon } from 'lucide-react';
import { toast } from 'sonner';

export default function SoftwareUpdatePanel() {
  const [version, setVersion] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState([]); // [{name, url, uploading}]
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
        // Reset form
        setVersion('');
        setSubject('');
        setMessage('');
        setDownloadUrl('');
        setAttachments([]);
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

  return (
    <Card className="p-6 mt-6">
      <h2 className="text-sm font-semibold text-foreground mb-1">Send Software Update</h2>
      <p className="text-xs text-muted-foreground mb-5">Notify all users about a new software version.</p>

      <div className="space-y-4">
        <div>
          <label className="text-xs font-medium text-muted-foreground mb-2 block">Version (optional)</label>
          <Input
            placeholder="e.g., 2.1.0"
            value={version}
            onChange={e => setVersion(e.target.value)}
            disabled={sending}
          />
        </div>

        <div>
          <label className="text-xs font-medium text-muted-foreground mb-2 block">Subject *</label>
          <Input
            placeholder="e.g., Important Update - New Features Available"
            value={subject}
            onChange={e => setSubject(e.target.value)}
            disabled={sending}
          />
        </div>

        <div>
          <label className="text-xs font-medium text-muted-foreground mb-2 block">Message *</label>
          <textarea
            className="w-full h-24 px-3 py-2 rounded-md border border-input bg-transparent text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 resize-none"
            placeholder="Describe the update, features, improvements, etc."
            value={message}
            onChange={e => setMessage(e.target.value)}
            disabled={sending}
          />
        </div>

        <div>
          <label className="text-xs font-medium text-muted-foreground mb-2 block">Download URL (optional)</label>
          <Input
            placeholder="https://example.com/download"
            value={downloadUrl}
            onChange={e => setDownloadUrl(e.target.value)}
            disabled={sending}
            type="url"
          />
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

        <Button
          onClick={handleSend}
          disabled={sending || !subject.trim() || !message.trim() || attachments.some(a => a.uploading)}
          className="w-full gap-2"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          {sending ? 'Sending...' : 'Send Update to All Users'}
        </Button>
      </div>
    </Card>
  );
}