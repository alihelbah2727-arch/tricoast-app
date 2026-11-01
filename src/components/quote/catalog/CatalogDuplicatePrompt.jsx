import React, { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AlertTriangle } from 'lucide-react';

/**
 * Asked when selected items are already on the quote. Nothing is ever added
 * twice silently: the user either increases the existing line's quantity or
 * skips the duplicate selection.
 */
export default function CatalogDuplicatePrompt({ open, duplicates = [], onCancel, onConfirm, busy }) {
  const [mode, setMode] = useState('increase');

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            Already on this quote
          </DialogTitle>
          <DialogDescription>
            {duplicates.length} selected {duplicates.length === 1 ? 'item is' : 'items are'} already on the quote.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border bg-muted/30 p-2 text-xs">
          {duplicates.map((dup) => (
            <div key={dup.key} className="flex items-start justify-between gap-2">
              <span className="min-w-0 truncate">{dup.service.line_item}</span>
              <span className="shrink-0 text-muted-foreground">+{dup.quantity}</span>
            </div>
          ))}
        </div>

        <div className="space-y-2 text-sm">
          <label className="flex cursor-pointer items-start gap-2">
            <input
              type="radio"
              name="duplicate-mode"
              className="mt-1"
              checked={mode === 'increase'}
              onChange={() => setMode('increase')}
            />
            <span>
              <span className="font-medium">Increase existing quantity</span>
              <span className="block text-xs text-muted-foreground">Adds the selected quantity to the line already on the quote.</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-2">
            <input
              type="radio"
              name="duplicate-mode"
              className="mt-1"
              checked={mode === 'skip'}
              onChange={() => setMode('skip')}
            />
            <span>
              <span className="font-medium">Skip</span>
              <span className="block text-xs text-muted-foreground">Leaves those lines untouched and adds everything else.</span>
            </span>
          </label>
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" onClick={() => onConfirm(mode)} disabled={busy}>
            Continue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}