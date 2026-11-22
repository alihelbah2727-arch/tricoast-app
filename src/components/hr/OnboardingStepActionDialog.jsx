import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Loader2, Send } from 'lucide-react';

// Email composer launched from a single onboarding checklist step, turning a
// passive checkbox into a real action: HR sends a templated onboarding email
// for that step (via the sendOnboardingEmail backend function) and the step is
// marked complete on send.
export default function OnboardingStepActionDialog({ open, step, employee, onOpenChange, onSent }) {
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open || !step || !employee) return;
    setTo(employee.email || '');
    setSubject(`${step.label} — Onboarding`);
    setBody(
      `<p>Hi ${employee.full_name?.split(' ')[0] || 'there'},</p>` +
      `<p>This is a notification regarding an onboarding step:</p>` +
      `<p><b>${step.label}</b><br/>${step.description || ''}</p>` +
      `<p>Please reach out to HR if you have any questions.</p>` +
      `<p>— Tri Coast Renovations HR</p>`
    );
  }, [open, step, employee]);

  const send = async () => {
    if (!to || !subject) { toast.error('Recipient and subject are required.'); return; }
    setSending(true);
    try {
      await base44.functions.invoke('sendOnboardingEmail', {
        to, subject, body,
        subcontractor_name: employee?.full_name,
      });
      toast.success('Onboarding email sent.');
      onSent?.();
      onOpenChange(false);
    } catch (e) {
      toast.error('Failed to send email.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Send className="w-4 h-4 text-primary" /> Action: {step?.label}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">To</label>
            <Input type="email" value={to} onChange={e => setTo(e.target.value)} placeholder="recipient@email.com" />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Subject</label>
            <Input value={subject} onChange={e => setSubject(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Message</label>
            <textarea
              className="w-full min-h-[140px] px-3 py-2 rounded-md border border-input bg-transparent text-sm resize-y focus:outline-none focus:ring-1 focus:ring-ring"
              value={body}
              onChange={e => setBody(e.target.value)}
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={send} disabled={sending} className="gap-2">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? 'Sending…' : 'Send & Mark Done'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}