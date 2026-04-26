import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';

export default function SoftwareUpdatePanel() {
  const [version, setVersion] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [sending, setSending] = useState(false);

  const handleSend = async () => {
    if (!subject.trim() || !message.trim()) {
      toast.error('Subject and message are required');
      return;
    }

    setSending(true);
    try {
      const res = await base44.functions.invoke('sendSoftwareUpdate', {
        version: version.trim() || null,
        subject: subject.trim(),
        message: message.trim(),
        downloadUrl: downloadUrl.trim() || null,
      });

      if (res.data.success) {
        toast.success(`${res.data.message}`);
        // Reset form
        setVersion('');
        setSubject('');
        setMessage('');
        setDownloadUrl('');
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

        <Button
          onClick={handleSend}
          disabled={sending || !subject.trim() || !message.trim()}
          className="w-full gap-2"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          {sending ? 'Sending...' : 'Send Update to All Users'}
        </Button>
      </div>
    </Card>
  );
}