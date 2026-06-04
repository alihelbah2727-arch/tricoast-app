import React, { useState, useRef, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Send, Paperclip, X, ImageIcon, Eye, EyeOff, Users, User } from 'lucide-react';
import ReactQuill from 'react-quill';
import 'react-quill/dist/quill.snow.css';
import { toast } from 'sonner';

export default function SoftwareUpdatePanel() {
  const [version, setVersion] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [previewing, setPreviewing] = useState(false);
  const [recipientMode, setRecipientMode] = useState('all'); // 'all' | 'specific'
  const [allUsers, setAllUsers] = useState([]);
  const [selectedEmails, setSelectedEmails] = useState([]);
  const fileInputRef = useRef(null);

  useEffect(() => {
    base44.entities.User.list().then(users => setAllUsers(users.filter(u => u.email)));
  }, []);

  const toggleEmail = (email) => {
    setSelectedEmails(prev =>
      prev.includes(email) ? prev.filter(e => e !== email) : [...prev, email]
    );
  };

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

    if (recipientMode === 'specific' && selectedEmails.length === 0) {
      toast.error('Please select at least one recipient');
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
        targetEmails: recipientMode === 'specific' ? selectedEmails : null,
      });

      if (res.data.success) {
        toast.success(`${res.data.message}`);
        setVersion('');
        setSubject('');
        setMessage('');
        setDownloadUrl('');
        setAttachments([]);
        setPreviewing(false);
        setSelectedEmails([]);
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

  const isEmpty = !message.replace(/<(.|\n)*?>/g, '').trim();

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
      <p className="text-xs text-muted-foreground mb-4">Notify users about a new software version.</p>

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
              <div className="text-sm text-foreground prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: message }} />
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
          {/* Recipient Mode */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-2 block">Recipients</label>
            <div className="flex gap-2 mb-3">
              <button
                onClick={() => setRecipientMode('all')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${recipientMode === 'all' ? 'bg-primary text-primary-foreground border-primary' : 'border-input text-muted-foreground hover:bg-muted'}`}
              >
                <Users className="w-3.5 h-3.5" /> All Users
              </button>
              <button
                onClick={() => setRecipientMode('specific')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${recipientMode === 'specific' ? 'bg-primary text-primary-foreground border-primary' : 'border-input text-muted-foreground hover:bg-muted'}`}
              >
                <User className="w-3.5 h-3.5" /> Specific Users
              </button>
            </div>
            {recipientMode === 'specific' && (
              <div className="border rounded-md divide-y max-h-48 overflow-y-auto">
                {allUsers.length === 0 ? (
                  <p className="text-xs text-muted-foreground p-3">No users found.</p>
                ) : allUsers.map(u => (
                  <label key={u.email} className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-muted/40 text-xs">
                    <input
                      type="checkbox"
                      checked={selectedEmails.includes(u.email)}
                      onChange={() => toggleEmail(u.email)}
                      className="rounded"
                    />
                    <span className="flex-1 font-medium text-foreground">{u.full_name || u.email}</span>
                    <span className="text-muted-foreground">{u.email}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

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
            <div className="rounded-md border border-input overflow-hidden">
              <ReactQuill
                theme="snow"
                value={message}
                onChange={setMessage}
                readOnly={sending}
                placeholder="Describe the update, new features, improvements, bug fixes..."
                modules={{
                  toolbar: [
                    ['bold', 'italic', 'underline', 'strike'],
                    [{ list: 'ordered' }, { list: 'bullet' }],
                    ['link'],
                    ['clean'],
                  ],
                }}
                style={{ minHeight: '160px' }}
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
        disabled={sending || !subject.trim() || isEmpty || attachments.some(a => a.uploading) || (recipientMode === 'specific' && selectedEmails.length === 0)}
        className="w-full gap-2 mt-5"
      >
        {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        {sending ? 'Sending...' : recipientMode === 'all' ? 'Send Update to All Users' : `Send to ${selectedEmails.length} User${selectedEmails.length !== 1 ? 's' : ''}`}
      </Button>
    </Card>
  );
}