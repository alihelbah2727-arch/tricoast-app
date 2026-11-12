import React from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { CalendarRange } from 'lucide-react';
import GanttChart from '@/components/scheduling/GanttChart';

/**
 * One job's Gantt schedule, opened from the Scheduling Hub job view —
 * no navigation and no other jobs mixed in.
 */
export default function JobGanttSheet({ quote, open, onOpenChange }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-6xl p-0 flex flex-col">
        <SheetHeader className="px-5 py-4 border-b shrink-0">
          <SheetTitle className="flex items-center gap-2 text-base">
            <span className="p-1.5 rounded-lg bg-orange-100">
              <CalendarRange className="w-4 h-4 text-orange-600" />
            </span>
            Gantt Schedule — {quote?.customer_name || 'Job'}
          </SheetTitle>
          <p className="text-xs text-muted-foreground">
            {quote?.quote_number ? `#${quote.quote_number}` : ''}
            {quote?.customer_address ? ` · ${quote.customer_address}` : ''}
          </p>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-4">
          {quote && <GanttChart quotes={[quote]} />}
        </div>
      </SheetContent>
    </Sheet>
  );
}