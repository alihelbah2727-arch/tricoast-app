import React, { useMemo, useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { readTemplateDraft, saveTemplateDraft, clearTemplateDraft } from '@/lib/scheduleTemplateDraft';
import { generateSchedule, TRADE_STYLES, TRADES, formatRange, addWorkdays, formatDate } from '@/lib/scheduleUtils';
import { effectiveRenoType } from '@/lib/quoteUtils';
import { CalendarPlus, Loader2, CheckCircle2, AlertCircle, Clock, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import TaskContractorMultiSelect from '@/components/scheduling/TaskContractorMultiSelect';

// A task can be shared by several crews, so the assignees are a list. Records
// written before that list existed only carry the single display name, which is
// read back as a one-entry list.
const contractorNamesOf = (task = {}) => {
  const list = (task.assigned_contractor_names || []).filter(Boolean);
  if (list.length) return list;
  return String(task.assigned_contractor_name || '')
    .split(',')
    .map(n => n.trim())
    .filter(Boolean);
};

// Editable shape of one task. Saved tasks keep their record id so a later save
// updates the same row instead of replacing the whole schedule.
const toEditableTask = (r) => ({
  id: r.id,
  task_id: r.task_id || r.id,
  name: r.name,
  trade: r.trade || 'General',
  sequence: r.sequence || 0,
  duration_days: r.duration_days || 1,
  start_date: r.start_date || '',
  end_date: r.end_date || '',
  start_time: r.start_time || '',
  end_time: r.end_time || '',
  depends_on: r.depends_on || [],
  same_day_with_prev: !!r.same_day_with_prev,
  is_milestone: !!r.is_milestone,
  assigned_contractor_name: r.assigned_contractor_name || '',
  assigned_contractor_names: contractorNamesOf(r),
});

// Saved tasks come back from the database in no particular order, so the list is
// put back into schedule order (sequence, then start date) — the same order the
// template generated them in.
const inSequenceOrder = (tasks = []) => [...tasks].sort((a, b) =>
  (a.sequence || 0) - (b.sequence || 0) ||
  String(a.start_date || '').localeCompare(String(b.start_date || ''))
);

// The fields the panel can change, so an edit can be told apart from a saved state.
const fingerprintTasks = (tasks = []) => JSON.stringify(tasks.map(t => [
  t.task_id, t.name, t.trade, t.sequence, t.duration_days,
  t.start_date, t.end_date, t.start_time, t.end_time, t.assigned_contractor_name,
  (t.assigned_contractor_names || []).join('|'),
]));

export default function ScheduleTemplateGenerator({ quote, onSaved, startOverride, tradeContractors: liveTradeContractors, saveApiRef }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canEdit = user?.role === 'admin' || user?.role === 'scheduling' || user?.role === 'project_manager';
  const projectStart = startOverride || quote?.job_start_date;
  // Tasks generated (and edited) the last time this dialog was open are restored,
  // so closing it never loses the schedule being built.
  const [draft] = useState(() => readTemplateDraft(quote?.id, user?.email));
  // Restored when the draft was generated against this start date — or when no
  // start date is readable yet at mount (the panel seeds it a moment later),
  // so refreshing never drops the tasks and their subcontractor assignments.
  const restoredTasks = draft && (draft.projectStart === projectStart || !projectStart) ? draft.tasks || [] : [];
  const [templateId, setTemplateId] = useState(draft?.templateId || '');
  const [generating, setGenerating] = useState(false);
  const [status, setStatus] = useState(null); // { type: 'success'|'error', msg }
  const [generatedTasks, setGeneratedTasks] = useState(restoredTasks);
  // The list as last generated, saved or restored. A different fingerprint means
  // there are unsaved edits, which is what the draft keeps.
  const [baseline, setBaseline] = useState(() => fingerprintTasks(restoredTasks));

  // The job's saved schedule: the panel opens on it (editable) instead of asking
  // to generate one again.
  const { data: savedTasks = [], isLoading: loadingSaved } = useQuery({
    queryKey: ['job-schedule-tasks', quote?.id],
    queryFn: () => base44.entities.ScheduleTask.filter({ quote_id: quote.id }),
    enabled: !!quote?.id,
  });

  // Seed the editable list from the saved schedule once, unless an unsaved draft
  // from an earlier session is already loaded.
  const seededRef = useRef(false);
  useEffect(() => {
    if (seededRef.current || loadingSaved || !quote?.id) return;
    seededRef.current = true;
    if (restoredTasks.length > 0 || savedTasks.length === 0) return;
    const seed = inSequenceOrder(savedTasks.map(toEditableTask));
    setGeneratedTasks(seed);
    setBaseline(fingerprintTasks(seed));
  }, [loadingSaved, savedTasks, quote?.id]);

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ['scheduling-templates'],
    queryFn: () => base44.entities.SchedulingTemplate.filter({ is_active: true }),
  });

  // Subcontractors that can be assigned to a generated task.
  const { data: subcontractors = [] } = useQuery({
    queryKey: ['schedule-template-subcontractor-options'],
    queryFn: () => base44.entities.Subcontractor.list('-updated_date', 500),
    staleTime: 5 * 60 * 1000,
  });

  // Subcontractor assigned to each trade on the schedule's trade cards: the
  // live in-dialog choices first, then the quote's saved map.
  const tradeContractorMap = useMemo(
    () => ({ ...(quote?.trade_contractors || {}), ...(liveTradeContractors || {}) }),
    [quote?.trade_contractors, liveTradeContractors]
  );

  const contractorOptions = useMemo(() => {
    const names = new Set();
    subcontractors.forEach(s => { if (s.name && s.is_active !== false) names.add(s.name); });
    Object.values(tradeContractorMap).forEach(n => { if (n) names.add(n); });
    return Array.from(names).sort();
  }, [subcontractors, tradeContractorMap]);

  const matched = useMemo(
    () => templates.find(t => t.renovation_type === effectiveRenoType(quote?.renovation_type)) || null,
    [templates, quote?.renovation_type]
  );

  // Auto-select the matched template, or fall back to the first available template
  useEffect(() => {
    if (templateId || templates.length === 0) return;
    const pick = matched || templates[0];
    if (pick) setTemplateId(pick.id);
  }, [matched, templates, templateId]);

  // A new start date invalidates the generated dates — but not on first render,
  // where the tasks were just restored from the draft.
  const prevStartRef = useRef(projectStart);
  useEffect(() => {
    if (prevStartRef.current === projectStart) return;
    const previous = prevStartRef.current;
    prevStartRef.current = projectStart;
    // The start date arriving for the first time is not a change to react to —
    // the restored draft already belongs to it, so keep the generated tasks.
    if (!previous) return;
    setStatus(null);
    // A saved schedule is real data — it stays on screen so it can still be
    // edited and saved; only generated (unsaved) dates are dropped.
    setGeneratedTasks(prev => (prev.some(t => t.id) ? prev : []));
  }, [projectStart]);

  const fingerprint = fingerprintTasks(generatedTasks);
  const dirty = fingerprint !== baseline;
  // A saved schedule is on screen: no need to ask for a generation again.
  const hasSavedSchedule = savedTasks.length > 0;

  // Mirror unsaved edits into the draft so closing the dialog loses nothing.
  useEffect(() => {
    if (!quote?.id) return;
    if (generatedTasks.length === 0) {
      clearTemplateDraft(quote.id, user?.email);
      return;
    }
    if (!dirty) return;
    saveTemplateDraft(quote.id, user?.email, {
      templateId,
      projectStart,
      tasks: generatedTasks,
      savedAt: new Date().toISOString(),
    });
  }, [quote?.id, user?.email, templateId, projectStart, fingerprint, dirty]);

  const selectedTemplate = templates.find(t => t.id === templateId) || matched;
  const taskCount = selectedTemplate?.tasks?.length || 0;

  const generate = async () => {
    if (!canEdit) { setStatus({ type: 'error', msg: 'You do not have permission to generate schedules.' }); return; }
    if (!projectStart) { setStatus({ type: 'error', msg: 'Pick a trade start date above first.' }); return; }
    const tpl = selectedTemplate;
    if (!tpl) { setStatus({ type: 'error', msg: 'Select a template first.' }); return; }
    setGenerating(true);
    setStatus(null);
    try {
      // Each generated task starts with the subcontractor assigned to its own
      // trade card, so scheduling only adjusts where it differs.
      const scheduled = generateSchedule(tpl.tasks || [], projectStart)
        .map(t => {
          const name = tradeContractorMap[t.trade] || '';
          return { ...t, assigned_contractor_name: name, assigned_contractor_names: name ? [name] : [] };
        });
      const schedulable = scheduled.filter(t => t.start_date && t.end_date);
      if (schedulable.length === 0) {
        setStatus({ type: 'error', msg: 'Template has no schedulable tasks.' });
        setGeneratedTasks([]);
        setGenerating(false);
        return;
      }
      setGeneratedTasks(schedulable);
      setStatus({ type: 'success', msg: `${schedulable.length} tasks generated starting ${projectStart}. Review and edit the dates below, then click Save Tasks.` });
    } catch (e) {
      setStatus({ type: 'error', msg: e?.message || 'Failed to generate schedule.' });
    }
    setGenerating(false);
  };

  const shiftTaskStart = (idx, newStart) => {
    setGeneratedTasks(prev => prev.map((t, i) => {
      if (i !== idx || !t.start_date || !t.end_date) return t;
      const oldStart = new Date(t.start_date + 'T12:00:00');
      const newStartDate = new Date(newStart + 'T12:00:00');
      const delta = Math.round((newStartDate - oldStart) / 86400000);
      const oldEnd = new Date(t.end_date + 'T12:00:00');
      const newEnd = new Date(oldEnd.getTime() + delta * 86400000);
      return { ...t, start_date: newStart, end_date: newEnd.toISOString().slice(0, 10) };
    }));
  };

  const setTaskEnd = (idx, newEnd) => {
    setGeneratedTasks(prev => prev.map((t, i) => {
      if (i !== idx || !t.start_date) return t;
      const start = new Date(t.start_date + 'T12:00:00');
      const end = new Date(newEnd + 'T12:00:00');
      const duration = Math.max(1, Math.round((end - start) / 86400000) + 1);
      return { ...t, end_date: newEnd, duration_days: duration };
    }));
  };

  // Rename a generated task before saving.
  const renameTask = (idx, name) => {
    setGeneratedTasks(prev => prev.map((t, i) => (i === idx ? { ...t, name } : t)));
  };

  // Drop a single task from the schedule. A saved task leaves the saved
  // schedule on the next Save Tasks / Save Schedule; an unsaved one just
  // disappears from the list.
  const removeTask = (idx) => {
    setGeneratedTasks(prev => prev.filter((_, i) => i !== idx));
  };

  // Edit a task's duration: the end date is recomputed from its start date in
  // workdays, the same way the template generation counts duration.
  const setTaskDuration = (idx, days) => {
    setGeneratedTasks(prev => prev.map((t, i) => {
      if (i !== idx) return t;
      const d = Math.max(1, Math.min(120, Math.round(Number(days) || 1)));
      if (!t.start_date) return { ...t, duration_days: d };
      const end = addWorkdays(new Date(t.start_date + 'T12:00:00'), d - 1);
      return { ...t, duration_days: d, end_date: formatDate(end) };
    }));
  };

  // Subcontractors working this task — more than one crew can share a task, so
  // the list is stored as-is and mirrored into the single display name.
  const setTaskContractors = (idx, names) => {
    const list = (names || []).filter(Boolean);
    setGeneratedTasks(prev => prev.map((t, i) => (
      i === idx
        ? { ...t, assigned_contractor_names: list, assigned_contractor_name: list.join(', ') }
        : t
    )));
  };

  // Time frame the crew is on site for this task (optional, e.g. 08:00–16:00).
  const setTaskTime = (idx, field, value) => {
    setGeneratedTasks(prev => prev.map((t, i) => (i === idx ? { ...t, [field]: value } : t)));
  };

  // Add an extra task the scheduler needs but the template did not include.
  // It is placed on the last task's end date (or the project start) and is
  // saved with the rest of the schedule.
  const addTask = () => {
    setGeneratedTasks(prev => {
      const last = prev[prev.length - 1];
      const start = last?.end_date || projectStart || '';
      const seq = (prev.reduce((max, t) => Math.max(max, t.sequence || 0), 0)) + 1;
      return [...prev, {
        task_id: `custom_${Date.now()}`,
        name: 'New task',
        trade: 'Labour',
        sequence: seq,
        duration_days: 1,
        start_date: start,
        end_date: start,
        depends_on: [],
        same_day_with_prev: false,
        is_milestone: false,
        is_custom: true,
      }];
    });
  };

  const [savingSchedule, setSavingSchedule] = useState(false);

  // Returns the number of tasks written when the list is persisted (0 when there
  // is nothing to save), false when the save failed — so the dialog's Save
  // Schedule can save the task list too and know whether to carry on. Silent
  // skips the toast it would normally show, because the dialog reports the
  // combined result itself.
  const saveSchedule = async ({ silent = false } = {}) => {
    if (!canEdit || generatedTasks.length === 0) return 0;
    const tpl = selectedTemplate;
    setSavingSchedule(true);
    try {
      const valid = generatedTasks.filter(t => t.start_date && t.end_date);
      if (valid.length === 0) {
        setStatus({ type: 'error', msg: 'No valid tasks to save.' });
        return false;
      }
      const existing = await base44.entities.ScheduleTask.filter({ quote_id: quote.id });
      const byId = new Map(existing.map(r => [r.id, r]));
      const byTaskId = new Map(existing.map(r => [r.task_id, r]));
      const keep = new Set();
      const updates = [];
      const creates = [];
      valid.forEach(t => {
        const match = (t.id && byId.get(t.id)) || byTaskId.get(t.task_id);
        // The editable fields only: an already-saved task keeps its status,
        // baseline and reminder history, so re-saving never resets progress.
        const fields = {
          template_id: tpl?.id || match?.template_id,
          task_id: t.task_id,
          name: t.name,
          trade: t.trade || 'General',
          sequence: t.sequence || 0,
          duration_days: t.duration_days || 1,
          start_date: t.start_date,
          end_date: t.end_date,
          start_time: t.start_time || '',
          end_time: t.end_time || '',
          depends_on: t.depends_on || [],
          same_day_with_prev: !!t.same_day_with_prev,
          is_milestone: !!t.is_milestone,
          assigned_contractor_names: contractorNamesOf(t),
          assigned_contractor_name: contractorNamesOf(t).join(', '),
        };
        if (match) {
          keep.add(match.id);
          updates.push({ id: match.id, ...fields });
        } else {
          creates.push({
            quote_id: quote.id,
            status: 'Not Started',
            baseline_start_date: t.start_date,
            baseline_end_date: t.end_date,
            ...fields,
          });
        }
      });
      if (updates.length) await base44.entities.ScheduleTask.bulkUpdate(updates);
      if (creates.length) await base44.entities.ScheduleTask.bulkCreate(creates);
      // Tasks dropped from the list leave the saved schedule too.
      const removed = existing.filter(r => !keep.has(r.id));
      let removeFailed = 0;
      if (removed.length) {
        const results = await Promise.allSettled(removed.map(r => base44.entities.ScheduleTask.delete(r.id)));
        removeFailed = results.filter(r => r.status === 'rejected').length;
      }
      queryClient.invalidateQueries({ queryKey: ['job-schedule-tasks', quote.id] });
      queryClient.invalidateQueries({ queryKey: ['gantt-schedule-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      queryClient.invalidateQueries({ queryKey: ['masterCalendarEvents'] });
      onSaved?.();
      // Keep the record ids so a second save updates these same tasks.
      const refreshed = await base44.entities.ScheduleTask.filter({ quote_id: quote.id });
      const byTask = new Map(refreshed.map(r => [r.task_id, r]));
      const next = valid.map(t => {
        const r = byTask.get(t.task_id);
        return r ? { ...t, id: r.id } : t;
      });
      setGeneratedTasks(next);
      setBaseline(fingerprintTasks(next));
      // The schedule is live now, so there is nothing left to restore.
      clearTemplateDraft(quote.id, user?.email);
      setStatus({
        type: 'success',
        msg: `Saved ${valid.length} tasks${removeFailed ? ` (${removeFailed} task${removeFailed !== 1 ? 's' : ''} from the old schedule could not be removed)` : ''}. Reopen this panel any time to edit them.`,
      });
      if (!silent) toast.success(`Schedule saved (${valid.length} tasks)`);
      return valid.length;
    } catch (e) {
      setStatus({ type: 'error', msg: e?.message || 'Failed to save schedule.' });
      return false;
    } finally {
      setSavingSchedule(false);
    }
  };

  // Applies the subcontractor picked on a trade card to every task of that
  // trade, so the trade is assigned once instead of task by task. Already-saved
  // tasks are updated straight away; a task added in this session is covered
  // when the list is saved.
  const assignTradeContractor = async (trade, name) => {
    const names = name ? [name] : [];
    const next = generatedTasks.map(t => (
      t.trade === trade ? { ...t, assigned_contractor_name: name || '', assigned_contractor_names: names } : t
    ));
    setGeneratedTasks(next);
    const tradeTasks = next.filter(t => t.trade === trade);
    if (tradeTasks.length === 0 || !tradeTasks.every(t => t.id)) return;
    await base44.entities.ScheduleTask.bulkUpdate(
      tradeTasks.map(t => ({ id: t.id, assigned_contractor_name: name || '', assigned_contractor_names: names }))
    );
    queryClient.invalidateQueries({ queryKey: ['job-schedule-tasks', quote.id] });
    setBaseline(fingerprintTasks(next));
  };

  // Lets the parent dialog save this task list from its own Save Schedule button.
  useEffect(() => {
    if (saveApiRef) saveApiRef.current = { saveTasks: saveSchedule, assignTradeContractor };
  });

  const buttonDisabled = !canEdit || generating || !projectStart || !selectedTemplate;
  // A saved schedule fills the list; the Generate button only comes back when
  // the list is empty again (Discard), so rebuilding stays possible.
  const showGenerateButton = !loadingSaved && (!hasSavedSchedule || generatedTasks.length === 0);

  return (
    <div className="space-y-2">
      <div className="flex items-end gap-2">
        <div className="flex-1 min-w-0">
          <label className="text-[10px] text-muted-foreground mb-0.5 block">Template</label>
          <select
            className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-xs"
            value={templateId}
            onChange={e => {
              // Switching template no longer wipes a saved schedule — it stays on
              // screen (Rebuild applies the template when asked).
              if (e.target.value !== templateId && !generatedTasks.some(t => t.id)) {
                setGeneratedTasks([]);
                setStatus(null);
              }
              setTemplateId(e.target.value);
            }}
            disabled={!canEdit || isLoading}
          >
            {isLoading && <option value="">Loading…</option>}
            {!isLoading && templates.length === 0 && <option value="">No templates available</option>}
            {templates.map(t => (
              <option key={t.id} value={t.id}>
                {t.name}{t.renovation_type ? ` · ${t.renovation_type}` : ''}
                {matched && matched.id === t.id ? ' (matched)' : ''}
              </option>
            ))}
          </select>
        </div>
        {/* Once the job has a saved schedule the panel opens on it, so there is
            nothing to generate — only a deliberate rebuild (in the footer). */}
        {showGenerateButton && (
          <Button
            size="sm"
            className="h-8 text-xs gap-1.5 bg-teal-600 hover:bg-teal-700 text-white border-0 shrink-0"
            onClick={generate}
            disabled={buttonDisabled}
            title={!canEdit ? 'No permission' : !projectStart ? 'Pick a trade start date above first' : !selectedTemplate ? 'Select a template' : 'Generate construction schedule from template'}
          >
            {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CalendarPlus className="w-3.5 h-3.5" />}
            Generate {taskCount > 0 && `(${taskCount})`}
          </Button>
        )}
      </div>

      {/* Inline — see reason when disabled */}
      {!canEdit && <p className="text-[11px] text-muted-foreground">Your role cannot generate schedules.</p>}
      {canEdit && !projectStart && (
        <p className="text-[11px] text-amber-700 flex items-center gap-1"><AlertCircle className="w-3 h-3" /> Pick a trade start date above to enable generation.</p>
      )}
      {canEdit && projectStart && !selectedTemplate && templates.length === 0 && (
        <p className="text-[11px] text-muted-foreground">No schedule templates exist. Create one in <span className="font-medium">Scheduling Templates</span>.</p>
      )}

      {/* Inline feedback (visible inside the dialog) */}
      {status?.type === 'error' && (
        <p className="text-[11px] text-red-600 flex items-center gap-1"><AlertCircle className="w-3 h-3" /> {status.msg}</p>
      )}
      {status?.type === 'success' && (
        <p className="text-[11px] text-emerald-700 flex items-start gap-1"><CheckCircle2 className="w-3 h-3 mt-0.5 shrink-0" /> {status.msg}</p>
      )}
      {/* Generated task list — visible in the dialog, dates editable before Save */}
      {generatedTasks.length > 0 && (
        <div className="rounded-lg border border-teal-200 bg-white overflow-hidden">
          <p className="px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 bg-teal-50/60 border-b border-teal-100 flex items-center gap-1.5">
            <CheckCircle2 className="w-3 h-3" /> {generatedTasks.length} tasks{dirty ? '' : ' saved'} — edit names, days, dates, the time frame or the subcontractors (or add tasks) then click <span className="font-semibold underline">Save Tasks</span>
          </p>
          <div className="max-h-56 overflow-y-auto divide-y divide-border/60">
            <div className="flex items-center gap-2 px-2.5 py-1 text-[10px] font-medium text-muted-foreground bg-muted/30 border-b border-border/60">
              <span className="w-4 shrink-0" />
              <span className="shrink-0 w-16">Trade</span>
              <span className="flex-1">Task</span>
              <span className="shrink-0 w-[124px]">Start</span>
              <span className="shrink-0 w-[124px]">End</span>
              <span className="shrink-0 w-11 text-right">Days</span>
            </div>
            {generatedTasks.map((t, i) => (
              <div key={t.task_id || i} className="px-2.5 py-1.5 text-[11px]">
                <div className="flex items-center gap-2">
                <span className="text-muted-foreground/60 w-4 text-right shrink-0">{i + 1}</span>
                {t.is_custom ? (
                  <select
                    value={t.trade}
                    onChange={e => setGeneratedTasks(prev => prev.map((x, i2) => (i2 === i ? { ...x, trade: e.target.value } : x)))}
                    className="shrink-0 w-16 h-7 text-[10px] font-medium border border-input rounded bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                    title="Trade"
                  >
                    {TRADES.map(tr => <option key={tr} value={tr}>{tr}</option>)}
                  </select>
                ) : (
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 w-16 text-center truncate ${TRADE_STYLES[t.trade] || TRADE_STYLES.General}`}>{t.trade}</span>
                )}
                <input
                  type="text"
                  value={t.name || ''}
                  onChange={e => renameTask(i, e.target.value)}
                  placeholder="Task name"
                  title={t.name}
                  className="min-w-0 flex-1 h-7 text-[11px] font-medium border border-input rounded px-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                />
                <input
                  type="date"
                  value={t.start_date || ''}
                  onChange={e => shiftTaskStart(i, e.target.value)}
                  className="shrink-0 w-[124px] h-7 text-[11px] border border-input rounded px-1 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                />
                <input
                  type="date"
                  value={t.end_date || ''}
                  onChange={e => setTaskEnd(i, e.target.value)}
                  className="shrink-0 w-[124px] h-7 text-[11px] border border-input rounded px-1 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                />
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={t.duration_days ?? 1}
                  onChange={e => setTaskDuration(i, e.target.value)}
                  title="Duration in workdays"
                  className="shrink-0 w-11 h-7 text-[11px] text-right border border-input rounded px-1 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={() => removeTask(i)}
                  disabled={!canEdit}
                  title="Delete this task"
                  className="shrink-0 h-7 w-7 inline-flex items-center justify-center rounded border border-transparent text-muted-foreground/60 hover:text-destructive hover:bg-destructive/5 transition-colors disabled:opacity-40 disabled:hover:text-muted-foreground/60 disabled:hover:bg-transparent"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                </div>
                <div className="flex items-center gap-1.5 mt-1 pl-6 text-[10px] text-muted-foreground">
                  <Clock className="w-3 h-3 shrink-0" />
                  <span className="shrink-0">Time frame</span>
                  <input
                    type="time"
                    value={t.start_time || ''}
                    onChange={e => setTaskTime(i, 'start_time', e.target.value)}
                    title="Crew on site from"
                    className="h-6 w-[82px] text-[10px] border border-input rounded px-1 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                  <span className="shrink-0">to</span>
                  <input
                    type="time"
                    value={t.end_time || ''}
                    onChange={e => setTaskTime(i, 'end_time', e.target.value)}
                    title="Crew on site until"
                    className="h-6 w-[82px] text-[10px] border border-input rounded px-1 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                  <span className="ml-2 shrink-0 flex items-center gap-1">
                    <TaskContractorMultiSelect
                      value={contractorNamesOf(t)}
                      options={contractorOptions}
                      onChange={names => setTaskContractors(i, names)}
                      title="Subcontractors working this task — pick as many as needed"
                    />
                  </span>
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 px-2.5 py-2 border-t border-teal-100 bg-teal-50/40">
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1 border-teal-300 text-teal-800 hover:bg-teal-50"
                onClick={addTask}
                disabled={savingSchedule}
              >
                <CalendarPlus className="w-3.5 h-3.5" /> Add Task
              </Button>
              {showGenerateButton && hasSavedSchedule && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 text-xs gap-1 text-muted-foreground hover:text-teal-800"
                  onClick={generate}
                  disabled={generating || !projectStart || !selectedTemplate}
                  title="Replace the dates below with a fresh build from the template"
                >
                  {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  Rebuild
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                onClick={() => { setGeneratedTasks([]); setStatus(null); }}
                disabled={savingSchedule}
              >
                Discard
              </Button>
              <Button
                size="sm"
                className="h-8 text-xs gap-1.5 bg-teal-600 hover:bg-teal-700 text-white border-0"
                onClick={saveSchedule}
                disabled={savingSchedule}
              >
                {savingSchedule ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                {savingSchedule ? 'Saving...' : 'Save Tasks'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}