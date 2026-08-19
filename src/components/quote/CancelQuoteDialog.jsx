import React, { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

const CANCELLATION_CATEGORIES = [
  'Customer Request',
  'Budget / Financing',
  'Duplicate Quote',
  'Job Already Done',
  'No Response',
  'Scheduling Conflict',
  'Scope Change',
  'Other',
];

export function CancelQuoteDialog({ open, onOpenChange, quoteId, quoteNumber, onCancellationComplete }) {
  const [cancellationReason, setCancellationReason] = useState('');
  const [cancellationCategory, setCancellationCategory] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const handleCancel = async () => {
    if (!cancellationCategory) {
      toast.error('Please select a cancellation category');
      return;
    }
    if (!cancellationReason.trim()) {
      toast.error('Please provide a cancellation reason');
      return;
    }

    setCancelling(true);
    try {
      const res = await base44.functions.invoke('cancelQuote', {
        quote_id: quoteId,
        cancellation_reason: cancellationReason,
        cancellation_reason_category: cancellationCategory,
      });

      const ok = res?.data?.success ?? res?.success;
      if (ok) {
        toast.success(`Quote ${quoteNumber} has been cancelled successfully`);
        onCancellationComplete();
        onOpenChange(false);
        setCancellationReason('');
        setCancellationCategory('');
      } else {
        toast.error(res?.data?.error || res?.error || 'Failed to cancel quote');
      }
    } catch (error) {
      toast.error(error.message || 'Failed to cancel quote');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-red-700">
            <AlertCircle className="w-5 h-5" />
            Cancel Quote {quoteNumber}
          </DialogTitle>
          <DialogDescription>
            This will mark the quote as cancelled, deactivate it, and update any linked lead to "No Opportunity".
            This action cannot be undone.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Cancellation Category *</Label>
            <Select value={cancellationCategory} onValueChange={setCancellationCategory}>
              <SelectTrigger>
                <SelectValue placeholder="Select a category..." />
              </SelectTrigger>
              <SelectContent>
                {CANCELLATION_CATEGORIES.map(c => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Cancellation Notes *</Label>
            <Textarea
              placeholder="Please provide additional details about the cancellation..."
              value={cancellationReason}
              onChange={e => setCancellationReason(e.target.value)}
              rows={3}
              className="resize-none"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={cancelling}>
            Keep Quote
          </Button>
          <Button
            variant="destructive"
            onClick={handleCancel}
            disabled={cancelling || !cancellationReason.trim()}
            className="gap-2"
          >
            {cancelling ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            {cancelling ? 'Cancelling...' : 'Cancel Quote'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}