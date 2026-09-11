import React, { useMemo, useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { generateSchedule, TRADE_STYLES, formatRange } from '@/lib/scheduleUtils';
import { effectiveRenoType } from '@/lib/quoteUtils';
import { CalendarPlus, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

export default function ScheduleTemplateGenerator({ quote, onSaved, startOverride }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canEdit = user?.role === 'admin' || user?.role === 'scheduling' || user?.role === 'project_manager';
  const [templateId, setTemplateId] = useState('');
  const [generating, setGenerating] = useState(false);
  const [status, setStatus] = useState(null); // { type: 'success'|'error', msg }
  const [justGenerated, setJustGenerated] = useState(0);
  const [generatedTasks, setGeneratedTasks] = useState([]);

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ['scheduling-templates'],
    queryFn: () => base44.entities.SchedulingTemplate.filter({ is_active: true }),
  });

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

  // Clear success status if the start date changes
  const projectStart = startOverride || quote?.job_start_date;
  useEffect(() => { setStatus(null); setGeneratedTasks([]); }, [projectStart]);
  useEffect(() => { setGeneratedTasks([]); setStatus(null); }, [templateId]);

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
      const existing = await base44.entities.ScheduleTask.filter({ quote_id: quote.id });
      if (existing.length) {
        await base44.entities.ScheduleTask.deleteMany({ quote_id: quote.id });
      }
      const scheduled = generateSchedule(tpl.tasks || [], projectStart);
      setGeneratedTasks(scheduled);
      const records = scheduled
        .filter(t => t.start_date && t.end_date)
        .map(t => ({
          quote_id: quote.id,
          template_id: tpl.id,
          task_id: t.task_id,
          name: t.name,
          trade: t.trade || 'General',
          sequence: t.sequence || 0,
          duration_days: t.duration_days || 1,
          start_date: t.start_date,
          end_date: t.end_date,
          baseline_start_date: t.start_date,
          baseline_end_date: t.end_date,
          depends_on: t.depends_on || [],
          same_day_with_prev: !!t.same_day_with_prev,
          is_milestone: !!t.is_milestone,
          status: 'Not Started',
          assigned_contractor_name: '',
        }));
      if (records.length === 0) {
        setStatus({ type: 'error', msg: 'Template has no schedulable tasks.' });
        setGenerating(false);
        return;
      }
      await base44.entities.ScheduleTask.bulkCreate(records);
      queryClient.invalidateQueries({ queryKey: ['job-schedule-tasks', quote.id] });
      queryClient.invalidateQueries({ queryKey: ['gantt-schedule-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      onSaved?.();
      setJustGenerated(records.length);
      setStatus({ type: 'success', msg: `Generated ${records.length} tasks starting ${projectStart}. View them in the Gantt timeline on the dashboard.` });
      toast.success(`Schedule generated (${records.length} tasks)`);
    } catch (e) {
      setStatus({ type: 'error', msg: e?.message || 'Failed to generate schedule.' });
    }
    setGenerating(false);
  };

  const buttonDisabled = !canEdit || generating || !projectStart || !selectedTemplate;

  return (
    <div className="space-y-2">
      <div className="flex items-end gap-2">
        <div className="flex-1 min-w-0">
          <label className="text-[10px] text-muted-foreground mb-0.5 block">Template</label>
          <select
            className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-xs"
            value={templateId}
            onChange={e => { setTemplateId(e.target.value); setStatus(null); }}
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
      {/* Generated task list — visible in the dialog before you click Schedule */}
      {generatedTasks.length > 0 && (
        <div className="rounded-lg border border-teal-200 bg-white overflow-hidden">
          <p className="px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 bg-teal-50/60 border-b border-teal-100 flex items-center gap-1.5">
            <CheckCircle2 className="w-3 h-3" /> {generatedTasks.length} tasks generated — review then click <span className="font-semibold underline">Schedule</span>
          </p>
          <div className="max-h-48 overflow-y-auto divide-y divide-border/60">
            {generatedTasks.map((t, i) => (
              <div key={t.task_id || i} className="flex items-center gap-2 px-2.5 py-1.5 text-[11px]">
                <span className="text-muted-foreground/60 w-4 text-right shrink-0">{i + 1}</span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 ${TRADE_STYLES[t.trade] || TRADE_STYLES.General}`}>{t.trade}</span>
                <span className="font-medium truncate flex-1">{t.name}</span>
                <span className="text-muted-foreground whitespace-nowrap shrink-0">{formatRange(t.start_date, t.end_date)}</span>
                <span className="text-muted-foreground/60 w-7 text-right shrink-0">{t.duration_days}d</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}