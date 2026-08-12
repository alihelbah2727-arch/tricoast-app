import React, { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import {
  generateSchedule,
  rescheduleDownstream,
  formatDate,
  addWorkdays,
  parseDate,
  isWorkday,
  countWorkdays,
  formatRange,
  STATUS_STYLES,
  TRADE_STYLES,
  STATUS_VALUES,
} from '@/lib/scheduleUtils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CalendarDays, Plus, Loader2, RefreshCw, Clock, User, CalendarCheck, Wrench, CheckCircle2, AlertTriangle } from 'lucide-react';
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

  const { data: templates = [], isLoading: templatesLoading } = useQuery({
    queryKey: ['scheduling-templates'],
    queryFn: () => base44.entities.SchedulingTemplate.filter({ is_active: true }),
    enabled: !!quoteId,
  });

  const { data: tasks = [], isLoading: tasksLoading } = useQuery({
    queryKey: ['job-schedule-tasks', quoteId],
    queryFn: () => base44.entities.ScheduleTask.filter({ quote_id: quoteId }, 'sequence', 100),
    enabled: !!quoteId,
    placeholderData: [],
  });

  const [genOpen, setGenOpen] = React.useState(false);
  const [startDate, setStartDate] = React.useState(quote?.job_start_date || '');
  const [templateId, setTemplateId] = React.useState('');
  const [generating, setGenerating] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const matchedTemplate = useMemo(() => {
    return templates.find((t) => t.renovation_type === quote?.renovation_type) || null;
  }, [templates, quote?.renovation_type]);

  React.useEffect(() => {
    if (!templateId && matchedTemplate) setTemplateId(matchedTemplate.id);
  }, [matchedTemplate]);

  // Auto-generate the schedule when a matched template exists and a start date is present,
  // so the Gantt fills as soon as the date is entered (no manual button click required).
  const autoGenRan = React.useRef(false);
  React.useEffect(() => {
    if (autoGenRan.current) return;
    if (tasks.length > 0) return;
    if (!startDate || !matchedTemplate || generating) return;
    autoGenRan.current = true;
    generate(startDate, matchedTemplate.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchedTemplate, startDate, tasks.length, generating]);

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

  const generate = async (overrideStart, overrideTemplateId) => {
    const s = overrideStart || startDate;
    if (!s) { toast.error('Pick a project start date'); return; }
    const tpl = templates.find((t) => t.id === (overrideTemplateId || templateId)) || matchedTemplate;
    if (!tpl) { toast.error('Select a template'); return; }
    setGenerating(true);
    try {
      const existing = await base44.entities.ScheduleTask.filter({ quote_id: quoteId });
      if (existing.length) {
        await base44.entities.ScheduleTask.deleteMany({ quote_id: quoteId });
      }
      const scheduled = generateSchedule(tpl.tasks || [], s);
      const records = scheduled.map((t) => ({
        quote_id: quoteId,
        template_id: tpl.id,
        task_id: t.task_id,
        name: t.name,
        trade: t.trade || 'General',
        sequence: t.sequence || 0,
        duration_days: t.duration_days || 1,
        start_date: t.start_date,
        end_date: t.end_date,
        depends_on: t.depends_on || [],
        same_day_with_prev: !!t.same_day_with_prev,
        status: 'Not Started',
        assigned_contractor_name: '',
      }));
      await base44.entities.ScheduleTask.bulkCreate(records);
      if (quote?.job_start_date !== s) {
        try { await base44.entities.Quote.update(quoteId, { job_start_date: s }); } catch {}
      }
      queryClient.invalidateQueries({ queryKey: ['job-schedule-tasks', quoteId] });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      onSaved?.();
      toast.success(`Schedule generated (${records.length} tasks)`);
      setGenOpen(false);
    } catch (e) {
      toast.error('Failed to generate schedule');
    }
    setGenerating(false);
  };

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
    // Adjust end_date when duration/start changes, then reschedule downstream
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

  if (tasksLoading) return <div className="flex items-center gap-2 text-xs text-muted-foreground py-3"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading schedule…</div>;

  if (!tasks.length) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-3 p-3 border border-dashed rounded-lg bg-muted/20">
          <div>
            <label className="text-xs text-muted-foreground flex items-center gap-1 mb-1"><CalendarDays className="w-3 h-3" />Project Start Date</label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} disabled={!canEdit} className="h-8 w-44 text-xs" />
            <p className="text-[10px] text-muted-foreground mt-1">Weekends are skipped; tasks run Mon–Fri.</p>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Template</label>
            <select className="h-8 rounded-md border border-input bg-transparent px-2 text-xs" value={templateId} onChange={(e) => setTemplateId(e.target.value)} disabled={!canEdit}>
              <option value="">{matchedTemplate ? `Matched: ${matchedTemplate.name}` : 'Select…'}</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.renovation_type}</option>)}
            </select>
          </div>
          <Button onClick={generate} disabled={!canEdit || generating || !startDate} size="sm" className="h-8 gap-1.5">
            {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            Generate Schedule
          </Button>
        </div>
      </div>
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
          <Button onClick={() => setGenOpen((v) => !v)} size="sm" variant="ghost" className="h-7 text-xs gap-1" disabled={!canEdit}>
            <RefreshCw className="w-3.5 h-3.5" /> Regenerate
          </Button>
        </div>
      </div>

      {genOpen && (
        <div className="flex flex-wrap items-end gap-3 p-3 border border-dashed rounded-lg bg-amber-50/40">
          <div>
            <label className="text-xs text-muted-foreground flex items-center gap-1 mb-1"><CalendarDays className="w-3 h-3" />New Project Start Date</label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} disabled={!canEdit} className="h-8 w-44 text-xs" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Template</label>
            <select className="h-8 rounded-md border border-input bg-transparent px-2 text-xs" value={templateId} onChange={(e) => setTemplateId(e.target.value)} disabled={!canEdit}>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <Button onClick={generate} disabled={!canEdit || generating || !startDate} size="sm" variant="destructive" className="h-8 gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" /> Replace Schedule
          </Button>
          <span className="text-[11px] text-muted-foreground">This overwrites all current task dates.</span>
        </div>
      )}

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