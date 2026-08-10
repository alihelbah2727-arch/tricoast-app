import React from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Highlighter, Loader2 } from 'lucide-react';

// Shared batch-action bar for selecting materials and bulk-setting source / highlight flag.
// Returns null when nothing is selected, so it can always be rendered.
export default function MaterialBatchActionsBar({ selectedCount, onApplySource, onApplyHighlight, onClearFlag, onClearSelection, batchUpdating }) {
  if (!selectedCount || selectedCount === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-2 bg-primary/5 border-b border-primary/20">
      <span className="text-xs font-medium text-primary">{selectedCount} selected</span>
      <div className="h-4 w-px bg-primary/20" />
      <span className="text-xs text-muted-foreground">Set source:</span>
      <Select onValueChange={onApplySource}>
        <SelectTrigger className="h-7 w-36 text-xs"><SelectValue placeholder="Choose source..." /></SelectTrigger>
        <SelectContent>
          <SelectItem value="Stock">Stock</SelectItem>
          <SelectItem value="Online">Online</SelectItem>
          <SelectItem value="N/A">N/A</SelectItem>
        </SelectContent>
      </Select>
      <Button size="sm" variant="outline" onClick={() => onApplyHighlight(true)} disabled={batchUpdating} className="h-7 text-xs gap-1.5">
        <Highlighter className="w-3.5 h-3.5 text-amber-500" /> Highlight
      </Button>
      <Button size="sm" variant="outline" onClick={onClearFlag} disabled={batchUpdating} className="h-7 text-xs gap-1.5">
        <Highlighter className="w-3.5 h-3.5 opacity-40" /> Clear flag
      </Button>
      {batchUpdating && <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />}
      <button className="text-xs text-muted-foreground hover:text-foreground ml-auto" onClick={onClearSelection}>Clear selection</button>
    </div>
  );
}