import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Send } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

export default function ShareVisualizationDialog({ open, onClose, visualization, customerEmail, customerName }) {
  const [email, setEmail] = useState(customerEmail || '');
  const [sending, setSending] = useState(false);

  const handleSend = async () => {
    if (!email) { toast.error('Please enter an email address'); return; }
    setSending(true);
    try {
      await base44.integrations.Core.SendEmail({
        to: email,
        subject: `Your Renovation Visualization — ${visualization.surface}`,
        body: `
<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
  <h2 style="color: #1e293b;">Your Renovation Visualization</h2>
  <p style="color: #475569;">Hi ${customerName || 'there'},</p>
  <p style="color: #475569;">Here is your renovation visualization for <strong>${visualization.surface}</strong> with <strong>${visualization.material}</strong>.</p>
  <img src="${visualization.imageUrl}" alt="Renovation Visualization" style="width: 100%; border-radius: 8px; margin: 16px 0;" />
  ${visualization.note ? `<p style="color: #64748b; font-style: italic; background: #f8fafc; padding: 12px; border-radius: 6px;">"${visualization.note}"</p>` : ''}
  <p style="color: #94a3b8; font-size: 13px; margin-top: 24px;">This visualization was generated as a design preview. Actual results may vary.</p>
</div>
        `,
      });
      toast.success('Visualization sent!');
      onClose();
    } catch {
      toast.error('Failed to send email');
    }
    setSending(false);
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Share Visualization with Client</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {visualization && (
            <img src={visualization.imageUrl} alt={visualization.material} className="w-full rounded-lg object-cover max-h-48" />
          )}
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Send to email</Label>
            <Input
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="client@example.com"
              type="email"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSend} disabled={sending} className="gap-2">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}