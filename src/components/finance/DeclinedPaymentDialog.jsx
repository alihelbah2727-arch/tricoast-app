import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { PhoneCall, Phone } from 'lucide-react';

export default function DeclinedPaymentDialog({ open, onOpenChange, row, paymentLabel, onSave }) {
  const [notes, setNotes] = useState(row?.declinedNotes || '');
  const [reprocessDate, setReprocessDate] = useState(row?.reprocessDate || '');

  // Reset state when dialog opens for a new row
  React.useEffect(() => {
    if (open) {
      setNotes(row?.declinedNotes || '');
      setReprocessDate(row?.reprocessDate || '');
    }
  }, [open, row]);

  const handleSave = () => {
    onSave({ notes, reprocessDate });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-red-700">
            <PhoneCall className="w-5 h-5" />
            Declined Payment — Call Client
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Client info */}
          <div className="rounded-lg bg-muted/50 border p-3 space-y-1">
            <div className="text-xs text-muted-foreground">Customer</div>
            <div className="font-semibold">{row?.customerName}</div>
            {row?.customerPhone && (
              <a
                href={`tel:${row.customerPhone}`}
                className="inline-flex items-center gap-1.5 text-sm text-primary font-medium mt-1"
              >
                <Phone className="w-3.5 h-3.5" />
                {row.customerPhone}
              </a>
            )}
            {!row?.customerPhone && (
              <div className="text-xs text-muted-foreground italic">No phone number on file — check the quote.</div>
            )}
            <div className="text-xs text-muted-foreground mt-1">Payment: <span className="font-medium text-foreground">{paymentLabel}</span></div>
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Call Notes</label>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Record details from the call — reason for decline, customer response, next steps..."
              rows={4}
              className="w-full text-sm border border-input rounded-md px-3 py-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring resize-none"
            />
          </div>

          {/* Re-process date */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Re-process Date</label>
            <input
              type="date"
              value={reprocessDate}
              onChange={e => setReprocessDate(e.target.value)}
              className="h-9 w-full text-sm border border-input rounded-md px-3 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
        </div>

        <DialogFooter className="mt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave}>Save Notes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}