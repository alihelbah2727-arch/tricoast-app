import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import GeneralLabourScopeView from '@/components/scheduling/GeneralLabourScopeView';

/**
 * Preview of a job's General Labour scope, opened from the Subcontractor Hub's
 * Scopes panel. Shows the same grouped, price-free scope of work the General
 * Labour document carries, limited to the lines this crew can see.
 */
export default function GeneralLabourPreviewDialog({ open, onClose, quote, services }) {
  return (
    <Dialog open={open} onOpenChange={v => !v && onClose?.()}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-sm">Preview — General Labour</DialogTitle>
        </DialogHeader>

        <p className="text-xs text-muted-foreground -mt-1">
          {quote?.customer_name}{quote?.quote_number ? ` · ${quote.quote_number}` : ''}
        </p>

        <div className="flex-1 overflow-y-auto rounded-lg border bg-white p-4">
          <GeneralLabourScopeView quote={quote} services={services} />
        </div>

        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}