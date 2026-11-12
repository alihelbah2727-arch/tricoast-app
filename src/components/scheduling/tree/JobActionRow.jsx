import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Wrench, CalendarClock, HardHat, Hammer, Pin, PinOff, Archive, CalendarRange } from 'lucide-react';
import SchedulingEmailActions from '@/components/scheduling/SchedulingEmailActions';
import JobGanttSheet from '@/components/scheduling/tree/JobGanttSheet';

/**
 * The job's action row in the Scheduling Hub job detail view.
 * Sits between the delivery / job-start dates and the status cards.
 */
export default function JobActionRow({
  job, quote, allQuotes, pinnedJob,
  onOpenScope, onSchedule, onOpenFullDrawer, onSendGeneralLabour,
  onPinCurrent, onClearPin, onScheduleOpen, onArchive,
}) {
  const q = quote;
  const [ganttOpen, setGanttOpen] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onClick={() => onOpenScope(job)} className="gap-1.5"><Wrench className="w-3.5 h-3.5" /> Scope</Button>
      <Button size="sm" variant="outline" onClick={() => onSchedule(job)} className="gap-1.5"><CalendarClock className="w-3.5 h-3.5" /> Schedule</Button>
      <Button size="sm" variant="outline" onClick={() => setGanttOpen(true)} className="gap-1.5" title="Open this job's Gantt schedule"><CalendarRange className="w-3.5 h-3.5" /> Gantt</Button>
      <Button size="sm" variant="outline" onClick={() => onOpenFullDrawer(job)} className="gap-1.5"><HardHat className="w-3.5 h-3.5" /> Full Details</Button>
      {onSendGeneralLabour && (
        <Button size="sm" variant="outline" onClick={() => onSendGeneralLabour(q)} className="gap-1.5"><Hammer className="w-3.5 h-3.5" /> General Labour</Button>
      )}
      {pinnedJob && pinnedJob.id !== q.id ? (
        <Button
          size="sm"
          variant="outline"
          onClick={onClearPin}
          className="gap-1.5 border-primary/30 text-primary"
          title={`Comparing with ${pinnedJob.quote_number}. Click to unpin.`}
        >
          <PinOff className="w-3.5 h-3.5" /> Unpin compare
        </Button>
      ) : (
        <Button
          size="sm"
          variant="outline"
          onClick={onPinCurrent}
          className="gap-1.5"
          title="Pin this job to compare against another"
        >
          <Pin className="w-3.5 h-3.5" /> Pin to compare
        </Button>
      )}
      <SchedulingEmailActions quote={q} allQuotes={allQuotes} onScheduleOpen={onScheduleOpen} variant="stepper" readOnly />
      {onArchive && (
        <Button size="sm" variant="outline" onClick={() => onArchive(q)} className="gap-1.5 text-amber-700 border-amber-300 hover:bg-amber-50">
          <Archive className="w-3.5 h-3.5" /> Archive
        </Button>
      )}

      <JobGanttSheet quote={q} open={ganttOpen} onOpenChange={setGanttOpen} />
    </div>
  );
}