import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Send, AlertTriangle, Clock, CheckCircle } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { buildComplianceItems, buildDocumentRequestEmail } from '@/lib/subcontractorComplianceItems';

const STATUS_STYLES = {
  expired: { cls: 'text-red-600 bg-red-50 border-red-200', label: 'Expired' },
  expiring: { cls: 'text-amber-600 bg-amber-50 border-amber-200', label: 'Expiring soon' },
  valid: { cls: 'text-emerald-600 bg-emerald-50 border-emerald-200', label: 'Valid' },
};

function defaultRecipient(subcontractor) {
  const contact = (subcontractor?.contacts || []).find((c) => c?.email);
  return contact?.email || subcontractor?.email || subcontractor?.installer_email || '';
}

export default function RequestDocumentsDialog({ open, onClose, subcontractor, credentials = [], preselectId }) {
  const [recipient, setRecipient] = useState('');
  const [note, setNote] = useState('');
  const [selected, setSelected] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const items = buildComplianceItems(subcontractor, credentials);

  useEffect(() => {
    if (!open) return;
    setRecipient(defaultRecipient(subcontractor));
    setNote('');
    setError('');
    const preselected = preselectId && items.some((i) => i.id === preselectId);
    setSelected(preselected ? [preselectId] : items.filter((i) => i.status === 'expired').map((i) => i.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, subcontractor?.id, preselectId]);

  const toggle = (id) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const chosen = items.filter((i) => selected.includes(i.id));

  const handleSend = async () => {
    if (!chosen.length) { setError('Select at least one document to request.'); return; }
    if (!/.+@.+\..+/.test(recipient.trim())) { setError('Enter a valid email address.'); return; }
    setSending(true);
    setError('');
    try {
      const { subject, html } = buildDocumentRequestEmail({ subcontractor, items: chosen, note: note.trim() });
      const res = await base44.functions.invoke('sendEmail', { to: recipient.trim(), subject, body: html });
      if (res.data?.error) throw new Error(res.data.error);
      toast.success(`Request sent to ${recipient.trim()}`);
      onClose();
    } catch (e) {
      setError(e.message || 'Could not send the request.');
      toast.error('Could not send the request.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Request updated documents</DialogTitle>
          <p className="text-sm text-muted-foreground">
            Ask {subcontractor?.name} to resubmit only the documents you pick.
          </p>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Send to</Label>
            <Input
              type="email"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="contact@subcontractor.com"
            />
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Documents to request</Label>
            {items.length === 0 ? (
              <p className="text-sm text-muted-foreground italic">No dated compliance documents on file.</p>
            ) : (
              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {items.map((item) => {
                  const style = STATUS_STYLES[item.status] || STATUS_STYLES.valid;
                  const Icon = item.status === 'expired' ? AlertTriangle : item.status === 'expiring' ? Clock : CheckCircle;
                  const checked = selected.includes(item.id);
                  return (
                    <label
                      key={item.id}
                      className={`flex items-center gap-3 p-2.5 rounded-lg border cursor-pointer transition-colors ${checked ? 'border-primary/40 bg-primary/5' : 'hover:bg-muted/40'}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(item.id)}
                        className="w-4 h-4 rounded border-input accent-primary shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{item.label}</p>
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(item.expiry), 'MMM d, yyyy')}
                          {item.daysLeft !== null && item.daysLeft < 0 && ` · ${Math.abs(item.daysLeft)}d overdue`}
                        </p>
                      </div>
                      <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border shrink-0 ${style.cls}`}>
                        <Icon className="w-3 h-3" /> {style.label}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Note (optional)</Label>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              className="text-sm resize-none"
              placeholder="Anything else they should know…"
            />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={sending}>Cancel</Button>
          <Button onClick={handleSend} disabled={sending || chosen.length === 0} className="gap-1.5">
            {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Send request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}