import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format, parseISO } from 'date-fns';
import { ListTree, Link2, HardHat, CalendarDays, Clock } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

const STATUS_STYLE = {
  NotStarted: 'bg-muted text-muted-foreground',
  'In Progress': 'bg-blue-50 text-blue-700',
  Completed: 'bg-emerald-50 text-emerald-700',
  Delayed: 'bg-red-50 text-red-700',
};

function wbsNumber(taskId, index) {
  // Prefer a numeric suffix from a stable task_id like 't1', 't10'; else use the row index.
  const m = typeof taskId === 'string' ? taskId.match(/\d+/) : null;
  const n = m ? parseInt(m[0], 10) : index + 1;
  return `${n}.0`;
}

export default function JobWbsTable({ quoteId }) {
  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ['wbs-tasks', quoteId],
    queryFn: () => base44.entities.ScheduleTask.filter({ quote_id: quoteId }, 'sequence', 500),
    enabled: !!quoteId,
    staleTime: 60000,
  });

  const sorted = useMemo(() => [...tasks].sort((a, b) => (a.sequence || 0) - (b.sequence || 0)), [tasks]);

  const totalDays = useMemo(() => {
    return sorted.reduce((sum, t) => sum + (t.duration_days || 1), 0);
  }, [sorted]);

  if (!quoteId) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center text-muted-foreground">
        <ListTree className="w-10 h-10 mb-3 opacity-40" />
        <p className="text-sm font-medium">Select a job to view its work breakdown</p>
        <p className="text-xs mt-1">Pick a job from the list on the left.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (sorted.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
        <p className="text-sm font-medium">No schedule tasks generated for this job yet.</p>
        <p className="text-xs mt-1">Tasks appear here once a scheduling template is applied.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1"><ListTree className="w-3.5 h-3.5" /> {sorted.length} tasks</span>
        <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {totalDays} planned days</span>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="text-left font-semibold px-3 py-2 w-16">WBS #</th>
                <th className="text-left font-semibold px-3 py-2">Task</th>
                <th className="text-left font-semibold px-3 py-2 w-28">Trade</th>
                <th className="text-left font-semibold px-3 py-2 w-20">Days</th>
                <th className="text-left font-semibold px-3 py-2 w-32">Start</th>
                <th className="text-left font-semibold px-3 py-2 w-32">End</th>
                <th className="text-left font-semibold px-3 py-2 w-28">Time frame</th>
                <th className="text-left font-semibold px-3 py-2 w-28">Depends on</th>
                <th className="text-left font-semibold px-3 py-2 w-40">Contractor</th>
                <th className="text-left font-semibold px-3 py-2 w-28">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {sorted.map((t, i) => {
                const start = t.start_date ? format(parseISO(t.start_date.slice(0, 10)), 'MMM d, yyyy') : '—';
                const end = t.end_date ? format(parseISO(t.end_date.slice(0, 10)), 'MMM d, yyyy') : '—';
                return (
                  <tr key={t.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{wbsNumber(t.task_id, i)}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        {t.is_milestone && <span className="w-2 h-2 rotate-45 bg-slate-600 shrink-0" title="Milestone" />}
                        <span className="font-medium">{t.name}</span>
                      </div>
                      {t.notes && <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{t.notes}</p>}
                    </td>
                    <td className="px-3 py-2 text-xs">{t.trade || 'General'}</td>
                    <td className="px-3 py-2 text-xs">{t.duration_days || 1}</td>
                    <td className="px-3 py-2 text-xs">{start}</td>
                    <td className="px-3 py-2 text-xs">{end}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {t.start_time || t.end_time ? `${t.start_time || '—'} – ${t.end_time || '—'}` : '—'}
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {t.depends_on && t.depends_on.length > 0 ? (
                        <span className="inline-flex items-center gap-1">
                          <Link2 className="w-3 h-3" />
                          {t.depends_on.join(', ')}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {t.assigned_contractor_name ? (
                        <span className="inline-flex items-center gap-1">
                          <HardHat className="w-3 h-3 text-muted-foreground" />
                          {t.assigned_contractor_name}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full ${STATUS_STYLE[t.status] || STATUS_STYLE.NotStarted}`}>
                        {t.status || 'NotStarted'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}