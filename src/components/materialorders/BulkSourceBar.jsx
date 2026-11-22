import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/**
 * Bulk "set source" bar shown above the Select Materials list when 1+ materials
 * are selected. Applies Stock / Online (and optional shared Online ETA, order date,
 * status) to every selected material in one action.
 */
export default function BulkSourceBar({ count, onSetSource, onSetEta, onSetOrderDate, onSetOrderStatus }) {
  const [showOnline, setShowOnline] = useState(false);

  if (count === 0) return null;

  return (
    <div className="mb-3 rounded-lg border bg-muted/40 p-3 space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs font-medium">Set source for {count} selected:</span>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setShowOnline(false); onSetSource('Stock'); }}>
          Stock
        </Button>
        <Button size="sm" variant="outline" className="h-7 text-xs border-blue-200 text-blue-700 hover:bg-blue-50" onClick={() => { setShowOnline(true); onSetSource('Online'); }}>
          Online
        </Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setShowOnline(false); onSetSource('N/A'); }}>
          Clear (N/A)
        </Button>
      </div>
      {showOnline && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <label className="text-xs text-muted-foreground mb-0.5 block">ETA Date (all selected)</label>
            <Input type="date" className="h-8 text-sm" onChange={(e) => onSetEta(e.target.value)} />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-0.5 block">Order Date (all selected)</label>
            <Input type="date" className="h-8 text-sm" onChange={(e) => onSetOrderDate(e.target.value)} />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-0.5 block">Order Status (all selected)</label>
            <Select onValueChange={onSetOrderStatus}>
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Set status…" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="N/A">N/A</SelectItem>
                <SelectItem value="Ordered">Ordered</SelectItem>
                <SelectItem value="Shipped">Shipped</SelectItem>
                <SelectItem value="Delivered">Delivered</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
    </div>
  );
}