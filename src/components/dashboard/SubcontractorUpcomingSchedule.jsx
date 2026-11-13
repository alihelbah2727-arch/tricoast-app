import React from 'react';
import { Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { MapPin, Wrench, CalendarClock } from 'lucide-react';

/**
 * The Subcontractor Hub's task-level look-ahead: today's overdue count and the
 * next scheduled tasks across every job. Jobs live in the tree; this card is
 * about the work itself, day by day.
 */
export default function SubcontractorUpcomingSchedule({ tasks = [], jobs = [], overdueTasks = [] }) {
  if (tasks.length === 0 && overdueTasks.length === 0) return null;

  return (
    <div className="space-y-2.5">
      {overdueTasks.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 flex items-start gap-2">
          <span className="w-5 h-5 shrink-0 mt-0.5 rounded-full bg-amber-200 text-amber-800 text-[11px] font-bold flex items-center justify-center">
            {overdueTasks.length}
          </span>
          <div>
            <p className="text-xs font-semibold text-amber-900">
              {overdueTasks.length} task{overdueTasks.length !== 1 ? 's are' : ' is'} overdue
            </p>
            <p className="text-[11px] text-amber-800">
              Open the job and update the task status so scheduling sees progress.
            </p>
          </div>
        </div>
      )}

      {tasks.length > 0 && (
        <div className="border border-border rounded-lg bg-card overflow-hidden">
          <div className="flex items-center gap-2 px-2.5 py-1.5 border-b bg-muted/30">
            <CalendarClock className="w-3.5 h-3.5 text-orange-500" />
            <span className="text-sm font-semibold">Upcoming Schedule</span>
            <span className="text-xs text-muted-foreground">next {tasks.length}</span>
          </div>
          <div className="divide-y max-h-64 overflow-y-auto">
            {tasks.map(tk => {
              const quote = jobs.find(q => q.id === tk.quote_id);
              return (
                <Link
                  key={tk.id}
                  to={`/my-jobs?job=${tk.quote_id}`}
                  className="flex items-center gap-3 px-2.5 py-2 hover:bg-muted/40 transition-colors"
                >
                  <div className="flex flex-col items-center justify-center w-10 shrink-0">
                    <span className="text-[9px] font-semibold text-muted-foreground uppercase">
                      {format(parseISO(tk.start_date), 'MMM')}
                    </span>
                    <span className="text-sm font-bold text-foreground leading-none">
                      {format(parseISO(tk.start_date), 'd')}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">{tk.name}</p>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      {tk.trade && (
                        <span className="flex items-center gap-0.5 text-[11px] text-muted-foreground">
                          <Wrench className="w-3 h-3" />{tk.trade}
                        </span>
                      )}
                      {quote?.customer_name && (
                        <span className="text-[11px] text-muted-foreground truncate">{quote.customer_name}</span>
                      )}
                      {quote?.customer_address && (
                        <span className="flex items-center gap-0.5 text-[11px] text-muted-foreground/70 truncate">
                          <MapPin className="w-3 h-3" />{quote.customer_address}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full shrink-0 ${
                    tk.status === 'In Progress' ? 'bg-amber-100 text-amber-700'
                    : tk.status === 'Delayed' ? 'bg-red-100 text-red-700'
                    : 'bg-muted text-muted-foreground'
                  }`}>
                    {tk.status === 'NotStarted' ? 'To Do' : tk.status}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}