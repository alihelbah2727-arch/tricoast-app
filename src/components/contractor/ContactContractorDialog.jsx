import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Send } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

export default function ContactContractorDialog({ open, onOpenChange, contractor }) {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const handleSend = async () => {
    if (!contractor?.email) { toast.error('No email on file for this contractor'); return; }
    if (!subject.trim() || !message.trim()) { toast.error('Please fill in subject and message'); return; }
    setSending(true);
    await base44.functions.invoke('sendEmail', {
      to: [contractor.email],
      subject,
      body: `<p>${message.replace(/\n/g, '<br/>')}</p><p style="margin-top:16px;color:#888;font-size:12px">Sent via Tri Coast OS</p>`,
    });
    setSending(false);
    toast.success(`Message sent to ${contractor.name}`);
    onOpenChange(false);
    setSubject('');
    setMessage('');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Contact {contractor?.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-1">
          {contractor?.email && (
            <p className="text-xs text-muted-foreground">To: <span className="font-medium text-foreground">{contractor.email}</span></p>
          )}
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Subject</Label>
            <Input value={subject} onChange={e => setSubject(e.target.value)} placeholder="e.g. Quote Assignment — Q-1234" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Message</Label>
            <Textarea value={message} onChange={e => setMessage(e.target.value)} placeholder="Type your message..." rows={5} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSend} disabled={sending || !contractor?.email} className="gap-2">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? 'Sending...' : 'Send Message'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}