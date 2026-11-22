import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { base44 } from '@/api/base44Client';
import { formatCurrency } from '@/lib/quoteUtils';
import { toast } from 'sonner';
import { Loader2, Send } from 'lucide-react';

/**
 * Consultant-facing dialog: asks an admin to reactivate an auto-archived quote.
 * Submitting creates a Pending reactivation request that an admin reviews on the
 * Approvals page — the consultant never reactivates the quote themselves.
 */
export default function ReactivationRequestDialog({ quote, open, onOpenChange, onSubmitted }) {
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (open) setReason('');
  }, [open, quote?.id]);

  const submit = async () => {
    if (!quote) return;
    setSending(true);
    try {
      await base44.functions.invoke('requestQuoteReactivation', {
        quote_id: quote.id,
        reason: reason.trim(),
      });
      toast.success('Reactivation request sent to an admin for review.');
      onOpenChange(false);
      onSubmitted?.();
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'Could not send the reactivation request');
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-md">
        <DialogHeader>
          <DialogTitle>Request reactivation</DialogTitle>
          <DialogDescription>
            An admin will review this request. Approving it returns the quote to the active Quotes list as New,
            with pricing review required before it can be resent.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-medium text-primary truncate">{quote?.quote_number || '—'}</span>
              <span className="font-semibold">{formatCurrency(quote?.total || 0)}</span>
            </div>
            <div className="text-muted-foreground truncate">{quote?.customer_name || '—'}</div>
          </div>
          <div>
            <Label htmlFor="reactivation-reason">Why should this quote be reactivated?</Label>
            <Textarea
              id="reactivation-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Customer is ready to move forward, updated pricing needed…"
              rows={3}
              className="mt-1.5 text-sm"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>Cancel</Button>
          <Button onClick={submit} disabled={sending} className="gap-2">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? 'Sending…' : 'Send request'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}