import React from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { CalendarRange } from 'lucide-react';
import GanttChart from '@/components/scheduling/GanttChart';

/**
 * Side panel that opens the Gantt schedule for one job only, right on the
 * Subcontractor Dashboard — no navigation, no other jobs mixed in.
 */
export default function JobGanttSheet({ job, open, onOpenChange, contractorName = '' }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-5xl p-0 flex flex-col">
        <SheetHeader className="px-5 py-4 border-b shrink-0">
          <SheetTitle className="flex items-center gap-2 text-base">
            <span className="p-1.5 rounded-lg bg-orange-100">
              <CalendarRange className="w-4 h-4 text-orange-600" />
            </span>
            Gantt Schedule — {job?.customer_name || 'Job'}
          </SheetTitle>
          <p className="text-xs text-muted-foreground">
            {job?.quote_number ? `#${job.quote_number}` : ''}
            {job?.customer_address ? ` · ${job.customer_address}` : ''}
          </p>
          {contractorName && (
            <p className="text-[11px] text-orange-700">Drag your own task bars to move them to a new date.</p>
          )}
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-5">
          {job && <GanttChart quotes={[job]} dragContractorName={contractorName} />}
        </div>
      </SheetContent>
    </Sheet>
  );
}