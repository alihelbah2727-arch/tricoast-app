import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams, Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import {
  BATHROOM_RENOVATION_TEMPLATE, generateSchedule, recalcSchedule,
  fmtDate, parseDate, toWorkday,
} from '@/lib/constructionSchedule';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import {
  Wand2, Save, Loader2, CalendarDays, Flag, ArrowLeft, Layers,
  HardHat, Zap, Wrench, DollarSign, ShieldCheck,
} from 'lucide-react';

const TRADE_META = {
  General:   { icon: HardHat,   color: 'bg-slate-100 text-slate-700' },
  Electrical:{ icon: Zap,        color: 'bg-amber-100 text-amber-700' },
  Plumbing:  { icon: Wrench,     color: 'bg-blue-100 text-blue-700' },
  Finance:   { icon: DollarSign, color: 'bg-emerald-100 text-emerald-700' },
};

function totalWorkdaySpan(tasks) {
  if (!tasks.length) return 0;
  let min = null, max = null;
  tasks.forEach(t => {
    const s = parseDate(t.start_date); const e = parseDate(t.end_date);
    if (!s || !e) return;
    if (!min || s < min) min = s;
    if (!max || e > max) max = e;
  });
  if (!min || !max) return 0;
  let days = 0; const d = new Date(min);
  while (d <= max) { days++; d.setDate(d.getDate() + 1); }
  return days;
}

export default function ConstructionSchedule() {
  const { user } = useAuth();
  const canEdit = ['admin', 'project_manager', 'scheduling'].includes(user?.role);
  const [searchParams] = useSearchParams();
  const presetQuoteId = searchParams.get('quoteId') || '';
  const queryClient = useQueryClient();

  const [quoteId, setQuoteId] = useState(presetQuoteId);
  const [projectStart, setProjectStart] = useState(fmtDate(toWorkday(new Date())));
  const [tasks, setTasks] = useState([]);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);

  const { data: allQuotes = [] } = useQuery({
    queryKey: ['cs-quotes'],
    queryFn: () => base44.entities.Quote.list('-created_date', 500),
    staleTime: 60000,
  });
  const soldQuotes = useMemo(
    () => allQuotes
      .filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full')
      .sort((a, b) => (a.customer_name || '').localeCompare(b.customer_name || '')),
    [allQuotes]
  );

  const { data: existing = [], isFetching } = useQuery({
    queryKey: ['cs-tasks', quoteId],
    queryFn: () => base44.entities.ConstructionScheduleTask.filter({ quote_id: quoteId }, 'order', 100),
    enabled: !!quoteId,
  });

  useEffect(() => {
    if (existing.length) {
      const mapped = existing.map(t => ({
        name: t.task_name, trade: t.trade, role: t.role,
        duration: t.duration_days || 1, dependsOn: t.depends_on || [],
        milestone: t.is_milestone, order: t.order, id: t.id,
        start_date: t.start_date ? parseDate(t.start_date) : null,
        end_date: t.end_date ? parseDate(t.end_date) : null,
        manualStart: t.start_date || '',
      }));
      setTasks(mapped);
      const first = existing.find(t => t.order === 1) || existing[0];
      if (first?.start_date) setProjectStart(first.start_date);
    } else {
      setTasks([]);
    }
  }, [existing]);

  const selectedQuote = soldQuotes.find(q => q.id === quoteId);
  const spanDays = totalWorkdaySpan(tasks);
  const projectEnd = tasks.length ? fmtDate(tasks.reduce((m, t) => {
    const e = parseDate(t.end_date); return (!m || e > m) ? e : m;
  }, null)) : '--';

  const handleGenerate = () => {
    if (!projectStart) { toast.error('Pick a project start date'); return; }
    setGenerating(true);
    const generated = generateSchedule(BATHROOM_RENOVATION_TEMPLATE, projectStart);
    setTasks(generated);
    setGenerating(false);
    toast.success(`Schedule generated — ${generated.length} tasks ending ${projectEnd}`);
  };

  const updateDuration = (idx, value) => {
    const v = Math.max(1, parseInt(value, 10) || 1);
    setTasks(prev => {
      const next = prev.map((t, i) => i === idx ? { ...t, duration: v } : t);
      return recalcSchedule(next);
    });
  };

  const updateStart = (idx, value) => {
    setTasks(prev => {
      const next = prev.map((t, i) => i === idx ? { ...t, manualStart: value } : t);
      return recalcSchedule(next);
    });
  };

  const clearOverride = (idx) => {
    setTasks(prev => {
      const next = prev.map((t, i) => i === idx ? { ...t, manualStart: '' } : t);
      return recalcSchedule(next);
    });
  };

  const onProjectStartChange = (value) => setProjectStart(fmtDate(toWorkday(parseDate(value))));

  const handleSave = async () => {
    if (!quoteId) { toast.error('Select a job first'); return; }
    if (!tasks.length) { toast.error('Generate a schedule first'); return; }
    setSaving(true);
    try {
      await base44.entities.ConstructionScheduleTask.deleteMany({ quote_id: quoteId });
      const records = tasks.map((t, i) => ({
        quote_id: quoteId,
        quote_number: selectedQuote?.quote_number || '',
        task_name: t.name,
        trade: t.trade,
        role: t.role,
        order: t.order || i + 1,
        duration_days: Number(t.duration) || 1,
        start_date: t.start_date ? fmtDate(t.start_date) : null,
        end_date: t.end_date ? fmtDate(t.end_date) : null,
        depends_on: t.dependsOn || [],
        is_milestone: !!t.milestone,
      }));
      await base44.entities.ConstructionScheduleTask.bulkCreate(records);
      queryClient.invalidateQueries({ queryKey: ['cs-tasks', quoteId] });
      toast.success('Construction schedule saved');
    } catch (e) {
      toast.error('Failed to save schedule');
    }
    setSaving(false);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <Link to="/scheduling" className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 mb-1">
            <ArrowLeft className="w-3.5 h-3.5" /> Scheduling
          </Link>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Layers className="w-6 h-6 text-primary" /> Construction Schedule
          </h1>
          <p className="text-sm text-muted-foreground">Bathroom Renovation template — auto-generated from a Project Start Date</p>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-card border rounded-xl p-4 flex flex-wrap gap-4 items-end">
        <div className="flex-1 min-w-[220px]">
          <label className="text-xs font-semibold text-muted-foreground uppercase">Job / Quote</label>
          <select
            className="mt-1 w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
            value={quoteId}
            onChange={e => setQuoteId(e.target.value)}
          >
            <option value="">— Select a sold job —</option>
            {soldQuotes.map(q => (
              <option key={q.id} value={q.id}>
                {q.customer_name} · {q.quote_number} · {q.renovation_type || 'Bathroom'}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-[180px]">
          <label className="text-xs font-semibold text-muted-foreground uppercase flex items-center gap-1">
            <CalendarDays className="w-3.5 h-3.5" /> Project Start Date
          </label>
          <input
            type="date"
            className="mt-1 h-9 rounded-md border border-input bg-background px-3 text-sm"
            value={projectStart}
            onChange={e => onProjectStartChange(e.target.value)}
          />
        </div>
        <Button onClick={handleGenerate} disabled={generating || !canEdit}>
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
          Generate Schedule
        </Button>
        <Button variant="outline" onClick={handleSave} disabled={saving || !canEdit || !tasks.length}>
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Save Schedule
        </Button>
      </div>

      {/* Summary */}
      {tasks.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-card border rounded-lg p-3">
            <p className="text-xs text-muted-foreground">Tasks</p>
            <p className="text-xl font-bold">{tasks.length}</p>
          </div>
          <div className="bg-card border rounded-lg p-3">
            <p className="text-xs text-muted-foreground">Total Workdays</p>
            <p className="text-xl font-bold">{spanDays}</p>
          </div>
          <div className="bg-card border rounded-lg p-3">
            <p className="text-xs text-muted-foreground">Project Start</p>
            <p className="text-xl font-bold">{fmtDate(tasks[0]?.start_date) || '--'}</p>
          </div>
          <div className="bg-card border rounded-lg p-3">
            <p className="text-xs text-muted-foreground">Project End</p>
            <p className="text-xl font-bold text-primary">{projectEnd}</p>
          </div>
        </div>
      )}

      {!canEdit && (
        <div className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
          Only Admins, Project Managers, and Scheduling can generate or edit schedules.
        </div>
      )}

      {/* Schedule table */}
      <div className="bg-card border rounded-xl overflow-hidden">
        {isFetching ? (
          <div className="p-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
        ) : tasks.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            No schedule yet. Select a job, set the Project Start Date, and click <strong>Generate Schedule</strong>.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left px-3 py-2.5 w-10">#</th>
                <th className="text-left px-3 py-2.5">Task</th>
                <th className="text-left px-3 py-2.5 w-28">Trade</th>
                <th className="text-left px-3 py-2.5 w-28">Depends On</th>
                <th className="text-center px-2 py-2.5 w-24">Duration (days)</th>
                <th className="text-left px-2 py-2.5 w-40">Start Date</th>
                <th className="text-left px-2 py-2.5 w-36">End Date</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((t, idx) => {
                const meta = TRADE_META[t.trade] || TRADE_META.General;
                const Icon = meta.icon;
                const isAnchor = idx === 0;
                const overridden = !!t.manualStart && !isAnchor;
                return (
                  <tr key={t.name} className="border-t hover:bg-muted/20">
                    <td className="px-3 py-2 text-muted-foreground font-mono">{t.order || idx + 1}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        {t.milestone && <Flag className="w-3.5 h-3.5 text-primary shrink-0" />}
                        <div>
                          <p className={`font-medium ${t.milestone ? 'text-primary' : ''}`}>{t.name}</p>
                          {t.parallel && <span className="text-[10px] text-amber-600">↔ parallel</span>}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xs font-medium ${meta.color}`}>
                        <Icon className="w-3 h-3" />{t.trade}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{(t.dependsOn || []).join(', ') || '—'}</td>
                    <td className="px-2 py-2 text-center">
                      <input
                        type="number"
                        min={1}
                        value={t.duration}
                        disabled={!canEdit}
                        onChange={e => updateDuration(idx, e.target.value)}
                        className="w-20 h-8 text-center border border-input rounded-md bg-background px-1 disabled:opacity-50"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-1">
                        <input
                          type="date"
                          value={fmtDate(t.start_date)}
                          disabled={!canEdit || isAnchor}
                          onChange={e => updateStart(idx, e.target.value)}
                          className="flex-1 h-8 border border-input rounded-md bg-background px-2 text-xs disabled:opacity-60"
                        />
                        {overridden && canEdit && (
                          <button
                            onClick={() => clearOverride(idx)}
                            title="Reset to dependency-derived date"
                            className="text-xs text-muted-foreground hover:text-primary px-1"
                          >↺</button>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2">
                      <span className="inline-flex items-center gap-1 text-xs font-medium">
                        <ShieldCheck className="w-3 h-3 text-emerald-500" />
                        {fmtDate(t.end_date)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {tasks.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Schedule auto-skips weekends (Mon–Fri). Editing a duration or start date recalculates all dependent tasks; overriding a start date (↺ to reset) keeps that task fixed while downstream tasks still cascade from its end.
        </p>
      )}
    </div>
  );
}