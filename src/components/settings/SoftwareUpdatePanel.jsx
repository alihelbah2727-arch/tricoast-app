import React, { useState, useRef, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Send, Paperclip, X, ImageIcon, Eye, EyeOff, Users, User, Shield, Video } from 'lucide-react';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';
import { toast } from 'sonner';
import { formatPersonName } from '@/lib/displayName';

export default function SoftwareUpdatePanel() {
  const [version, setVersion] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [previewing, setPreviewing] = useState(false);
  const [recipientMode, setRecipientMode] = useState('all'); // 'all' | 'specific' | 'roles'
  const [allUsers, setAllUsers] = useState([]);
  const [selectedEmails, setSelectedEmails] = useState([]);
  const [selectedRoles, setSelectedRoles] = useState([]);
  const fileInputRef = useRef(null);

  useEffect(() => {
    base44.entities.User.list().then(users => setAllUsers(users.filter(u => u.email)));
  }, []);

  // Group users by role
  const usersByRole = useMemo(() => {
    const grouped = {};
    allUsers.forEach(u => {
      const role = u.role || 'user';
      if (!grouped[role]) grouped[role] = [];
      grouped[role].push(u);
    });
    return grouped;
  }, [allUsers]);

  const availableRoles = Object.keys(usersByRole).sort();

  const toggleEmail = (email) => {
    setSelectedEmails(prev =>
      prev.includes(email) ? prev.filter(e => e !== email) : [...prev, email]
    );
  };

  const toggleRole = (role) => {
    setSelectedRoles(prev =>
      prev.includes(role) ? prev.filter(r => r !== role) : [...prev, role]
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

    if (recipientMode === 'roles' && selectedRoles.length === 0) {
      toast.error('Please select at least one role');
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
        targetRoles: recipientMode === 'roles' ? selectedRoles : null,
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
        setSelectedRoles([]);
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

  // Count of distinct users matching the currently selected roles (for the button label)
  const recipientCount = recipientMode === 'roles'
    ? selectedRoles.reduce((sum, r) => sum + (usersByRole[r]?.length || 0), 0)
    : selectedEmails.length;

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
        <div className="rounded-xl overflow-hidden border border-zinc-800" style={{ background: '#0f0f0f' }}>
          {/* Header */}
          <div style={{ background: 'linear-gradient(135deg,#0d1b2e 0%,#1a2d45 100%)', borderBottom: '1px solid #1e3a5f', padding: '28px 32px', textAlign: 'center' }}>
            <img
              src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/6f9ba55e6_Tricoast-OSLogo.png"
              alt="Tricoast OS"
              style={{ height: 64, width: 'auto', display: 'block', margin: '0 auto 16px' }}
            />
            <div style={{ display: 'inline-block', background: 'linear-gradient(90deg,#1e3a5f,#0e2a45)', border: '1px solid #2563eb', borderRadius: 20, padding: '4px 14px', marginBottom: 12 }}>
              <span style={{ color: '#60a5fa', fontSize: 11, fontWeight: 700, letterSpacing: 2, textTransform: 'uppercase' }}>System Update</span>
              {version && <span style={{ color: '#94a3b8', fontSize: 11, marginLeft: 8 }}>v{version}</span>}
            </div>
            <div style={{ color: '#f1f5f9', fontSize: 18, fontWeight: 700 }}>{subject || '(no subject)'}</div>
          </div>
          {/* Body */}
          <div style={{ padding: '28px 32px', background: '#141414' }}>
            {isEmpty ? (
              <p className="text-sm text-muted-foreground italic">No message content yet.</p>
            ) : (
              <div className="prose prose-sm prose-invert max-w-none text-sm" style={{ color: '#cbd5e1' }} dangerouslySetInnerHTML={{ __html: message }} />
            )}
            {attachments.filter(a => a.url).length > 0 && (
              <div style={{ marginTop: 20, padding: 16, background: '#1e1e1e', borderRadius: 10, border: '1px solid #2a2a2a' }}>
                <p style={{ margin: '0 0 12px', color: '#64748b', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1.5 }}>Attachments</p>
                {attachments.filter(a => a.url).map((a, i) => {
                  const isImage = /\.(png|jpg|jpeg|gif|webp|svg)$/i.test(a.name);
                  const isVideo = /\.(mp4|mov|webm|avi|mkv)$/i.test(a.name);
                  return isImage ? (
                    <div key={i} style={{ marginBottom: 12 }}>
                      <img src={a.url} alt={a.name} style={{ maxWidth: '100%', borderRadius: 8, border: '1px solid #2a2a2a' }} />
                    </div>
                  ) : isVideo ? (
                    <div key={i} style={{ marginBottom: 12 }}>
                      <video src={a.url} controls style={{ maxWidth: '100%', borderRadius: 8, border: '1px solid #2a2a2a' }} />
                    </div>
                  ) : (
                    <div key={i} className="flex items-center gap-2 text-xs" style={{ color: '#60a5fa', marginBottom: 6 }}>
                      <Paperclip className="w-3 h-3" />
                      <a href={a.url} target="_blank" rel="noreferrer" className="underline">{a.name}</a>
                    </div>
                  );
                })}
              </div>
            )}
            {downloadUrl && (
              <div style={{ marginTop: 24, textAlign: 'center' }}>
                <a href={downloadUrl} target="_blank" rel="noreferrer" style={{ display: 'inline-block', background: 'linear-gradient(135deg,#f97316,#ea580c)', color: 'white', padding: '12px 32px', borderRadius: 8, textDecoration: 'none', fontWeight: 700, fontSize: 14 }}>
                  ⬇ Download Update
                </a>
              </div>
            )}
          </div>
          {/* Footer */}
          <div style={{ background: '#0d0d0d', padding: '16px 32px', textAlign: 'center', borderTop: '1px solid #1e1e1e' }}>
            <p style={{ margin: 0, color: '#475569', fontSize: 11 }}>Tricoast-OS Platform • Automated System Notification</p>
          </div>
        </div>
      ) : (
        /* ── Edit Form ── */
        <div className="space-y-4">
          {/* Recipient Mode */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-2 block">Recipients</label>
            <div className="flex gap-2 mb-3 flex-wrap">
              <button
                onClick={() => setRecipientMode('all')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${recipientMode === 'all' ? 'bg-primary text-primary-foreground border-primary' : 'border-input text-muted-foreground hover:bg-muted'}`}
              >
                <Users className="w-3.5 h-3.5" /> All Users
              </button>
              <button
                onClick={() => setRecipientMode('roles')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${recipientMode === 'roles' ? 'bg-primary text-primary-foreground border-primary' : 'border-input text-muted-foreground hover:bg-muted'}`}
              >
                <Shield className="w-3.5 h-3.5" /> By Roles
              </button>
              <button
                onClick={() => setRecipientMode('specific')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${recipientMode === 'specific' ? 'bg-primary text-primary-foreground border-primary' : 'border-input text-muted-foreground hover:bg-muted'}`}
              >
                <User className="w-3.5 h-3.5" /> Specific Users
              </button>
            </div>
            {recipientMode === 'roles' && (
              <div className="space-y-3">
                <div className="border rounded-md divide-y max-h-48 overflow-y-auto">
                  {availableRoles.length === 0 ? (
                    <p className="text-xs text-muted-foreground p-3">No roles found.</p>
                  ) : availableRoles.map(role => {
                    const usersInRole = usersByRole[role] || [];
                    const isChecked = selectedRoles.includes(role);
                    return (
                      <label key={role} className="flex items-center gap-2 px-3 py-2.5 cursor-pointer hover:bg-muted/40 text-xs">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleRole(role)}
                          className="rounded"
                        />
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-foreground capitalize">{role.replace('_', ' ')}</span>
                            <span className="text-muted-foreground">({usersInRole.length} user{usersInRole.length !== 1 ? 's' : ''})</span>
                          </div>
                          <div className="text-muted-foreground mt-0.5 truncate">
                            {usersInRole.slice(0, 3).map(u => u.email).join(', ')}
                            {usersInRole.length > 3 && ` +${usersInRole.length - 3} more`}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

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
                    <span className="flex-1 font-medium text-foreground">{formatPersonName(u.full_name) || u.email}</span>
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
            <input ref={fileInputRef} type="file" multiple accept="image/*,video/*,.pdf,.doc,.docx" className="hidden" onChange={handleFileChange} />
            <Button type="button" variant="outline" size="sm" className="gap-2 mb-3" onClick={() => fileInputRef.current?.click()} disabled={sending}>
              <Paperclip className="w-3.5 h-3.5" /> Attach Files
            </Button>
            {attachments.length > 0 && (
              <div className="space-y-2">
                {attachments.map((a, i) => (
                  <div key={i} className="flex items-center gap-2 bg-muted/40 rounded-md px-3 py-2 text-xs">
                    {a.uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" /> : /\.(mp4|mov|webm|avi|mkv)$/i.test(a.name) ? <Video className="w-3.5 h-3.5 text-muted-foreground" /> : <ImageIcon className="w-3.5 h-3.5 text-muted-foreground" />}
                    {a.url ? (
                      <a href={a.url} target="_blank" rel="noreferrer" className="flex-1 truncate text-foreground underline hover:text-primary" title={`Open ${a.name}`}>{a.name}</a>
                    ) : (
                      <span className="flex-1 truncate text-foreground">{a.name}</span>
                    )}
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
        disabled={sending || !subject.trim() || isEmpty || attachments.some(a => a.uploading) || (recipientMode === 'specific' && selectedEmails.length === 0) || (recipientMode === 'roles' && selectedRoles.length === 0)}
        className="w-full gap-2 mt-5"
      >
        {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        {sending ? 'Sending...' : recipientMode === 'all'
          ? 'Send Update to All Users'
          : recipientMode === 'roles'
            ? `Send to ${recipientCount} User${recipientCount !== 1 ? 's' : ''} (${selectedRoles.length} role${selectedRoles.length !== 1 ? 's' : ''})`
            : `Send to ${selectedEmails.length} User${selectedEmails.length !== 1 ? 's' : ''}`}
      </Button>
    </Card>
  );
}