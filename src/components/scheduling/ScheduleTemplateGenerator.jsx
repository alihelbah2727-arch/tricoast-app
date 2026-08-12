import React, { useMemo, useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { generateSchedule } from '@/lib/scheduleUtils';
import { CalendarPlus, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

export default function ScheduleTemplateGenerator({ quote, onSaved, startOverride }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canEdit = user?.role === 'admin' || user?.role === 'scheduling' || user?.role === 'project_manager';
  const [templateId, setTemplateId] = useState('');
  const [generating, setGenerating] = useState(false);

  const { data: templates = [] } = useQuery({
    queryKey: ['scheduling-templates'],
    queryFn: () => base44.entities.SchedulingTemplate.filter({ is_active: true }),
  });

  const matched = useMemo(
    () => templates.find(t => t.renovation_type === quote?.renovation_type) || null,
    [templates, quote?.renovation_type]
  );

  useEffect(() => {
    if (!templateId && matched) setTemplateId(matched.id);
  }, [matched]);

  const projectStart = startOverride || quote?.job_start_date;

  const generate = async () => {
    if (!projectStart) { toast.error('Set a start date first'); return; }
    const tpl = templates.find(t => t.id === templateId) || matched;
    if (!tpl) { toast.error('Select a template'); return; }
    setGenerating(true);
    try {
      const existing = await base44.entities.ScheduleTask.filter({ quote_id: quote.id });
      if (existing.length) {
        await base44.entities.ScheduleTask.deleteMany({ quote_id: quote.id });
      }
      const scheduled = generateSchedule(tpl.tasks || [], projectStart);
      const records = scheduled.map(t => ({
        quote_id: quote.id,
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
      queryClient.invalidateQueries({ queryKey: ['job-schedule-tasks', quote.id] });
      queryClient.invalidateQueries({ queryKey: ['gantt-schedule-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      onSaved?.();
      toast.success(`Schedule generated (${records.length} tasks)`);
    } catch {
      toast.error('Failed to generate schedule');
    }
    setGenerating(false);
  };

  return (
    <div className="flex items-end gap-2">
      <div className="flex-1 min-w-0">
        <label className="text-[10px] text-muted-foreground mb-0.5 block">Template</label>
        <select
          className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-xs"
          value={templateId}
          onChange={e => setTemplateId(e.target.value)}
          disabled={!canEdit}
        >
          <option value="">{matched ? `Matched: ${matched.name}` : 'Select template…'}</option>
          {templates.map(t => <option key={t.id} value={t.id}>{t.name} · {t.renovation_type}</option>)}
        </select>
      </div>
      <Button
        size="sm"
        className="h-8 text-xs gap-1.5 bg-teal-600 hover:bg-teal-700 text-white border-0"
        onClick={generate}
        disabled={!canEdit || generating || !projectStart}
        title={!projectStart ? 'Set a start date first' : 'Generate construction schedule from template'}
      >
        {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CalendarPlus className="w-3.5 h-3.5" />}
        Generate
      </Button>
    </div>
  );
}