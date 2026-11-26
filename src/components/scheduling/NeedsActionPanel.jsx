import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { AlertCircle, CheckCircle2, Clock, Loader2, CalendarClock, HardHat, Package } from 'lucide-react';
import { format } from 'date-fns';

const todayISO = () => format(new Date(), 'yyyy-MM-dd');

const fmtDate = (d) => {
  if (!d) return null;
  const parsed = new Date(`${String(d).slice(0, 10)}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? null : format(parsed, 'MMM d');
};

function TaskRow({ task, late }) {
  const range = fmtDate(task.start_date) || fmtDate(task.end_date)
    ? `${fmtDate(task.start_date) || '—'}${task.end_date && task.end_date !== task.start_date ? ` → ${fmtDate(task.end_date)}` : ''}`
    : 'No dates set';
  return (
    <li className={`rounded-lg border p-2.5 ${late ? 'border-red-200 bg-red-50/40' : 'border-border bg-card'}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium truncate">{task.name}</p>
          <p className="text-[11px] text-muted-foreground flex items-center gap-1 flex-wrap">
            {task.trade && <span className="inline-flex items-center gap-0.5"><HardHat className="w-3 h-3" />{task.trade}</span>}
            <span className="inline-flex items-center gap-0.5"><CalendarClock className="w-3 h-3" />{range}</span>
            {task.assigned_contractor_name && <span>· {task.assigned_contractor_name}</span>}
          </p>
        </div>
        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold shrink-0 ${late ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>
          {task.status || 'NotStarted'}
        </span>
      </div>
    </li>
  );
}

export default function NeedsActionPanel({ job, open, onOpenChange }) {
  const quoteId = job?.quote?.id;
  const today = todayISO();

  // Tasks are read fresh each time the panel opens so the list reflects the
  // schedule as it stands right now, not what the hub loaded earlier.
  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ['needs-action-tasks', quoteId],
    queryFn: () => base44.entities.ScheduleTask.filter({ quote_id: quoteId }, 'start_date', 200),
    enabled: !!quoteId && open,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const blockers = job?.readinessBlockers || [];
  const { overdueTasks, pendingTasks } = useMemo(() => {
    const openTasks = (Array.isArray(tasks) ? tasks : []).filter(t => t.status !== 'Completed');
    const late = openTasks.filter(t => t.end_date && String(t.end_date).slice(0, 10) < today);
    const rest = openTasks.filter(t => !(t.end_date && String(t.end_date).slice(0, 10) < today));
    return { overdueTasks: late, pendingTasks: rest };
  }, [tasks, today]);

  const q = job?.quote || {};
  const startLabel = q.job_start_date ? format(new Date(`${String(q.job_start_date).slice(0, 10)}T12:00:00`), 'MMM d, yyyy') : null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md flex flex-col p-0">
        <SheetHeader className="px-4 pt-4 pb-3 border-b text-left">
          <SheetTitle className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-amber-500/10"><AlertCircle className="w-4 h-4 text-amber-600" /></div>
            What needs action
          </SheetTitle>
          <SheetDescription className="text-xs">
            {blockers.length} readiness blocker{blockers.length !== 1 ? 's' : ''} · {overdueTasks.length + pendingTasks.length} open task{overdueTasks.length + pendingTasks.length !== 1 ? 's' : ''}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {/* Selected job */}
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold text-primary">{q.quote_number || '—'}</span>
              <span className="text-sm font-semibold truncate">{q.customer_name || 'Unknown customer'}</span>
              {job?.schedulerLabel && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 font-semibold">
                  {job.schedulerLabel}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {q.renovation_type || '—'}
              {q.customer_address ? ` · ${q.customer_address}` : ''}
            </p>
            <p className="text-[11px] text-muted-foreground mt-1">
              Status: <span className="font-medium text-foreground">{job?.schedStatus || 'Needs Action'}</span>
              {' · '}Start: {startLabel || 'not set'}
            </p>
          </div>

          {/* Readiness blockers */}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">Readiness blockers</h3>
            {blockers.length === 0 ? (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <p className="text-xs text-emerald-800">
                  No blocking issues found. Confirm the trade start dates to move this job to Scheduled.
                </p>
              </div>
            ) : (
              <ul className="space-y-1.5">
                {blockers.map((b) => (
                  <li key={b.key} className="rounded-lg border border-amber-200 bg-amber-50/50 p-2.5">
                    <p className="text-sm font-medium text-amber-900 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {b.label}
                    </p>
                    {b.detail && <p className="text-[11px] text-amber-800/80 mt-0.5">{b.detail}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Schedule tasks */}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">Schedule tasks</h3>
            {isLoading ? (
              <div className="flex items-center justify-center py-6">
                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
              </div>
            ) : overdueTasks.length + pendingTasks.length === 0 ? (
              <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/20 p-2.5">
                <Package className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                <p className="text-xs text-muted-foreground">
                  No open schedule tasks — the schedule hasn't been generated yet, or every task is complete.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {overdueTasks.length > 0 && (
                  <div>
                    <p className="text-[11px] font-semibold text-red-700 flex items-center gap-1 mb-1">
                      <Clock className="w-3 h-3" /> Overdue ({overdueTasks.length})
                    </p>
                    <ul className="space-y-1.5">
                      {overdueTasks.map(t => <TaskRow key={t.id} task={t} late />)}
                    </ul>
                  </div>
                )}
                {pendingTasks.length > 0 && (
                  <div>
                    <p className="text-[11px] font-semibold text-amber-700 flex items-center gap-1 mb-1">
                      <CalendarClock className="w-3 h-3" /> Pending ({pendingTasks.length})
                    </p>
                    <ul className="space-y-1.5">
                      {pendingTasks.map(t => <TaskRow key={t.id} task={t} />)}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}