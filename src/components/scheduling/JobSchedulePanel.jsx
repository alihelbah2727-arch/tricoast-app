import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import {
  rescheduleDownstream,
  formatDate,
  addWorkdays,
  parseDate,
  isWorkday,
  formatRange,
  STATUS_STYLES,
  TRADE_STYLES,
  STATUS_VALUES,
} from '@/lib/scheduleUtils';
import { Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

const TRADE_COLORS = {
  General: 'bg-slate-400',
  Labour: 'bg-amber-500',
  Plumbing: 'bg-blue-500',
  Electrical: 'bg-yellow-500',
  HVAC: 'bg-cyan-500',
  Tile: 'bg-purple-500',
  Carpentry: 'bg-orange-500',
};

export default function JobSchedulePanel({ quote, onSaved }) {
  const quoteId = quote?.id;
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canEdit = user?.role === 'admin' || user?.role === 'scheduling' || user?.role === 'project_manager';

  const { data: tasks = [], isLoading: tasksLoading } = useQuery({
    queryKey: ['job-schedule-tasks', quoteId],
    queryFn: () => base44.entities.ScheduleTask.filter({ quote_id: quoteId }, 'sequence', 100),
    enabled: !!quoteId,
    placeholderData: [],
  });

  const [saving, setSaving] = useState(false);

  const chartSpan = useMemo(() => {
    if (!tasks.length) return null;
    let min = null, max = null;
    tasks.forEach((t) => {
      if (!t.start_date || !t.end_date) return;
      const s = parseDate(t.start_date), e = parseDate(t.end_date);
      if (!min || s < min) min = s;
      if (!max || e > max) max = e;
    });
    if (!min || !max) return null;
    const days = [];
    const cur = new Date(min);
    while (cur <= max) {
      if (isWorkday(cur)) days.push(new Date(cur));
      cur.setDate(cur.getDate() + 1);
    }
    return { min, max, days };
  }, [tasks]);

  const updateTaskField = async (task, patch) => {
    setSaving(true);
    try {
      await base44.entities.ScheduleTask.update(task.id, patch);
      queryClient.invalidateQueries({ queryKey: ['job-schedule-tasks', quoteId] });
      onSaved?.();
    } catch {
      toast.error('Failed to update task');
    }
    setSaving(false);
  };

  const handleMove = async (task, field, value) => {
    let updated = { ...task, [field]: value };
    if (field === 'start_date') {
      const s = parseDate(value);
      const end = addWorkdays(s, Math.max(1, task.duration_days) - 1);
      updated.end_date = formatDate(end);
    } else if (field === 'duration_days') {
      const d = Math.max(1, Number(value) || 1);
      updated.duration_days = d;
      if (task.start_date) {
        const end = addWorkdays(parseDate(task.start_date), d - 1);
        updated.end_date = formatDate(end);
      }
    } else if (field === 'end_date') {
      updated.end_date = value;
    }

    const rescheduled = rescheduleDownstream(tasks.map((t) => (t.id === task.id ? updated : t)), task.task_id);
    const tasksById = {};
    tasks.forEach((t) => (tasksById[t.task_id] = t));
    const moved = rescheduled.find((t) => t.task_id === task.task_id);
    setSaving(true);
    try {
      await base44.entities.ScheduleTask.update(task.id, {
        [field]: value,
        end_date: moved.end_date,
        duration_days: moved.duration_days,
      });
      const others = rescheduled.filter((t) => t.task_id !== task.task_id && tasksById[t.task_id] && (t.start_date !== tasksById[t.task_id].start_date || t.end_date !== tasksById[t.task_id].end_date));
      if (others.length) {
        await base44.entities.ScheduleTask.bulkUpdate(others.map((t) => ({ id: tasksById[t.task_id].id, start_date: t.start_date, end_date: t.end_date })));
      }
      queryClient.invalidateQueries({ queryKey: ['job-schedule-tasks', quoteId] });
      onSaved?.();
      if (others.length) toast.success(`Rescheduled ${others.length} dependent task${others.length > 1 ? 's' : ''}`);
    } catch {
      toast.error('Failed to update schedule');
    }
    setSaving(false);
  };

  const [deleting, setDeleting] = useState(false);
  const handleDeleteSchedule = async () => {
    if (!tasks.length) return;
    if (!window.confirm(`Delete all ${tasks.length} schedule task${tasks.length > 1 ? 's' : ''} for this job? This cannot be undone.`)) return;
    setDeleting(true);
    try {
      await base44.entities.ScheduleTask.deleteMany({ quote_id: quoteId });
      queryClient.invalidateQueries({ queryKey: ['job-schedule-tasks', quoteId] });
      if (typeof onSaved === 'function') {
        try { onSaved(); } catch {}
      }
      toast.success('Construction schedule deleted');
    } catch {
      toast.error('Failed to delete schedule');
    }
    setDeleting(false);
  };

  if (tasksLoading) return <div className="flex items-center gap-2 text-xs text-muted-foreground py-3"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading schedule…</div>;

  if (!tasks.length) {
    return (
      <p className="text-xs text-muted-foreground italic py-3">
        No construction schedule generated. Use <span className="font-medium not-italic">Schedule Job Start</span> → <span className="font-medium not-italic">Generate from Template</span> to build it.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="text-xs text-muted-foreground">
          {tasks.length} tasks · {chartSpan ? `${formatRange(formatDate(chartSpan.min), formatDate(chartSpan.max))}` : ''}
        </div>
        <div className="flex items-center gap-2">
          {saving && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
          {canEdit && tasks.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11px] gap-1 text-destructive border-destructive/30 hover:bg-destructive/10"
              disabled={deleting}
              onClick={handleDeleteSchedule}
            >
              {deleting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
              Delete Schedule
            </Button>
          )}
        </div>
      </div>

      {/* Gantt table */}
      <div className="border rounded-lg overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-muted/40 text-muted-foreground">
            <tr className="border-b">
              <th className="px-2 py-2 text-left font-semibold w-8">#</th>
              <th className="px-2 py-2 text-left font-semibold min-w-[150px]">Task</th>
              <th className="px-2 py-2 text-left font-semibold">Trade</th>
              <th className="px-2 py-2 text-left font-semibold w-28">Start</th>
              <th className="px-2 py-2 text-left font-semibold w-28">End</th>
              <th className="px-2 py-2 text-center font-semibold w-16">Days</th>
              <th className="px-2 py-2 text-left font-semibold min-w-[120px]">Contractor</th>
              <th className="px-2 py-2 text-left font-semibold min-w-[110px]">Status</th>
              <th className="px-2 py-2 text-left font-semibold min-w-[180px]">Timeline</th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((t, idx) => {
              const span = chartSpan && t.start_date && t.end_date
                ? (() => {
                    const total = chartSpan.days.length;
                    const si = chartSpan.days.findIndex((d) => formatDate(d) === t.start_date);
                    const ei = chartSpan.days.findIndex((d) => formatDate(d) === t.end_date);
                    if (si < 0 || ei < 0 || total === 0) return null;
                    return { leftPct: (si / total) * 100, widthPct: ((ei - si + 1) / total) * 100 };
                  })()
                : null;
              return (
                <tr key={t.id} className="border-b last:border-0 hover:bg-muted/20">
                  <td className="px-2 py-1.5 text-muted-foreground">{idx + 1}</td>
                  <td className="px-2 py-1.5 font-medium">{t.name}</td>
                  <td className="px-2 py-1.5">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] ${TRADE_STYLES[t.trade] || TRADE_STYLES.General}`}>{t.trade}</span>
                  </td>
                  <td className="px-2 py-1.5">
                    {canEdit ? (
                      <input type="date" value={t.start_date || ''} onChange={(e) => handleMove(t, 'start_date', e.target.value)}
                        className="w-full text-[11px] border border-input rounded px-1 py-0.5 bg-background" />
                    ) : <span className="text-[11px]">{t.start_date}</span>}
                  </td>
                  <td className="px-2 py-1.5">
                    {canEdit ? (
                      <input type="date" value={t.end_date || ''} onChange={(e) => handleMove(t, 'end_date', e.target.value)}
                        className="w-full text-[11px] border border-input rounded px-1 py-0.5 bg-background" />
                    ) : <span className="text-[11px]">{t.end_date}</span>}
                  </td>
                  <td className="px-2 py-1.5 text-center">
                    {canEdit ? (
                      <input type="number" min={1} value={t.duration_days} onChange={(e) => handleMove(t, 'duration_days', Number(e.target.value))}
                        className="w-12 text-[11px] border border-input rounded px-1 py-0.5 bg-background text-center" />
                    ) : <span>{t.duration_days}</span>}
                  </td>
                  <td className="px-2 py-1.5">
                    {canEdit ? (
                      <input defaultValue={t.assigned_contractor_name || ''} onBlur={(e) => updateTaskField(t, { assigned_contractor_name: e.target.value })}
                        placeholder="—" className="w-full text-[11px] border border-input rounded px-1 py-0.5 bg-background" />
                    ) : <span className="text-[11px]">{t.assigned_contractor_name || '—'}</span>}
                  </td>
                  <td className="px-2 py-1.5">
                    {canEdit ? (
                      <select value={t.status} onChange={(e) => updateTaskField(t, { status: e.target.value })}
                        className={`text-[10px] border rounded px-1 py-0.5 bg-background ${STATUS_STYLES[t.status] || ''}`}>
                        {STATUS_VALUES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    ) : (
                      <span className={`px-1.5 py-0.5 rounded text-[10px] border ${STATUS_STYLES[t.status] || ''}`}>{t.status}</span>
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    <div className="relative h-3 rounded bg-muted">
                      {span && (
                        <div
                          className={`absolute h-3 rounded ${TRADE_COLORS[t.trade] || TRADE_COLORS.General} ${t.status === 'Completed' ? 'opacity-60' : ''}`}
                          style={{ left: `${span.leftPct}%`, width: `${Math.max(2, span.widthPct)}%` }}
                          title={`${t.start_date} → ${t.end_date}`}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}