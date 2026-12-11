import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { RENOVATION_TYPES, TRADES } from '@/lib/scheduleUtils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Trash2, ArrowUp, ArrowDown, Save, Loader2, ListChecks, AlertTriangle, Copy } from 'lucide-react';
import { collectAllPages } from '@/lib/kpiPaging';
import { toast } from 'sonner';

// Trades plus the post-construction / closing tasks that can be scheduled
// from a template (garbage pickup, final inspection, final payment).
const EXTRA_TASK_OPTIONS = ['Garbage pickup', 'Calculate final payment', 'Final inspection'];
const TASK_OPTIONS = [...TRADES, ...EXTRA_TASK_OPTIONS];

const tradeOptionsFor = (current) =>
  current && !TASK_OPTIONS.includes(current) ? [...TASK_OPTIONS, current] : TASK_OPTIONS;

export default function SchedulingTemplates() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);

  // The list shows every template, so the read is walked page by page with the
  // cursor instead of stopping at the first page.
  const { data: templates = [], isLoading } = useQuery({
    queryKey: ['scheduling-templates'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.SchedulingTemplate.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  const isAdmin = user?.role === 'admin';

  const selected = templates.find((t) => t.id === selectedId);

  const startEdit = (tpl) => {
    setSelectedId(tpl.id);
    setDraft(JSON.parse(JSON.stringify({ ...tpl, tasks: tpl.tasks || [] })));
  };

  const startNew = () => {
    setSelectedId(null);
    setDraft({
      name: 'New Template',
      renovation_type: RENOVATION_TYPES[0],
      description: '',
      is_active: true,
      tasks: [],
    });
  };

  const duplicateTemplate = (tpl) => {
    setSelectedId(null);
    setDraft(JSON.parse(JSON.stringify({
      name: `${tpl.name} (Copy)`,
      renovation_type: tpl.renovation_type,
      description: tpl.description || '',
      is_active: tpl.is_active !== false,
      tasks: (tpl.tasks || []).map((t) => ({ ...t })),
    })));
  };

  const newTaskId = () => {
    const used = new Set((draft?.tasks || []).map((t) => t.task_id));
    let n = 1;
    while (used.has(`t${n}`)) n++;
    return `t${n}`;
  };

  const updateTask = (idx, patch) => {
    setDraft((d) => {
      const tasks = [...d.tasks];
      tasks[idx] = { ...tasks[idx], ...patch };
      return { ...d, tasks };
    });
  };

  const addTask = () => {
    setDraft((d) => ({
      ...d,
      tasks: [
        ...d.tasks,
        {
          task_id: newTaskId(),
          name: 'New Task',
          trade: 'General',
          duration_days: 1,
          sequence: d.tasks.length + 1,
          depends_on: d.tasks.length ? [d.tasks[d.tasks.length - 1].task_id] : [],
          same_day_with_prev: false,
        },
      ],
    }));
  };

  const removeTask = (idx) => {
    setDraft((d) => {
      const removedId = d.tasks[idx].task_id;
      const tasks = d.tasks
        .filter((_, i) => i !== idx)
        .map((t) => ({ ...t, depends_on: (t.depends_on || []).filter((dep) => dep !== removedId) }))
        .map((t, i) => ({ ...t, sequence: i + 1 }));
      return { ...d, tasks };
    });
  };

  const moveTask = (idx, dir) => {
    setDraft((d) => {
      const tasks = [...d.tasks];
      const j = idx + dir;
      if (j < 0 || j >= tasks.length) return d;
      [tasks[idx], tasks[j]] = [tasks[j], tasks[idx]];
      return { ...d, tasks: tasks.map((t, i) => ({ ...t, sequence: i + 1 })) };
    });
  };

  const toggleDep = (idx, depId) => {
    setDraft((d) => {
      const tasks = [...d.tasks];
      const cur = tasks[idx];
      const deps = new Set(cur.depends_on || []);
      if (deps.has(depId)) deps.delete(depId);
      else deps.add(depId);
      tasks[idx] = { ...cur, depends_on: Array.from(deps) };
      return { ...d, tasks };
    });
  };

  const patch = (field, value) => setDraft((d) => ({ ...d, [field]: value }));

  // Derive a 1-based "day number" per task from same_day_with_prev flags:
  // a task that is same-day as its predecessor inherits the predecessor's day;
  // otherwise it starts the next day. Used purely for display grouping.
  const dayNumbers = (draft?.tasks || []).reduce((acc, t, i) => {
    if (i === 0 || !t.same_day_with_prev) acc.push((acc[i - 1] || 0) + 1);
    else acc.push(acc[i - 1]);
    return acc;
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        name: draft.name,
        renovation_type: draft.renovation_type,
        description: draft.description,
        is_active: draft.is_active !== false,
        tasks: draft.tasks.map((t, i) => ({
          task_id: t.task_id,
          name: t.name,
          trade: t.trade || 'General',
          duration_days: Number(t.duration_days) || 1,
          sequence: i + 1,
          depends_on: t.depends_on || [],
          same_day_with_prev: !!t.same_day_with_prev,
        })),
      };
      if (draft.id) {
        await base44.entities.SchedulingTemplate.update(draft.id, payload);
      } else {
        const created = await base44.entities.SchedulingTemplate.create(payload);
        setSelectedId(created.id);
      }
      queryClient.invalidateQueries({ queryKey: ['scheduling-templates'] });
      toast.success(draft.id ? 'Template saved' : 'Template created');
    } catch (e) {
      toast.error('Failed to save template');
    }
    setSaving(false);
  };

  if (!isAdmin) {
    return (
      <div className="flex items-center justify-center p-10">
        <div className="text-center text-muted-foreground flex flex-col items-center gap-2">
          <AlertTriangle className="w-6 h-6" />
          <p>Only admins can edit scheduling templates.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <ListChecks className="w-6 h-6 text-primary" />
        <div>
          <h1 className="text-2xl font-bold">Scheduling Templates</h1>
          <p className="text-sm text-muted-foreground">Define the construction task order, durations, trades, and dependencies for each renovation type.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Template list */}
        <div className="space-y-2">
          <Button onClick={startNew} variant="default" size="sm" className="w-full gap-1.5">
            <Plus className="w-4 h-4" /> New Template
          </Button>
          {isLoading && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />}
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className={`border rounded-lg p-3 transition-colors group ${
                selectedId === tpl.id ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/50'
              }`}
            >
              <button onClick={() => startEdit(tpl)} className="w-full text-left">
                <p className="font-semibold text-sm">{tpl.name}</p>
                <p className="text-xs text-muted-foreground">{tpl.renovation_type}</p>
                <p className="text-xs text-muted-foreground/70 mt-0.5">{tpl.tasks?.length || 0} tasks</p>
              </button>
              <button
                onClick={() => duplicateTemplate(tpl)}
                className="mt-1.5 flex items-center gap-1 text-[11px] text-muted-foreground hover:text-primary transition-colors"
                title="Duplicate this template"
              >
                <Copy className="w-3 h-3" /> Duplicate
              </button>
            </div>
          ))}
        </div>

        {/* Editor */}
        <div className="lg:col-span-2">
          {!draft ? (
            <div className="border border-dashed rounded-lg p-10 text-center text-muted-foreground text-sm">
              Select a template to edit, or click <strong>New Template</strong> to create one.
            </div>
          ) : (
            <div className="border rounded-lg p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">Template Name</Label>
                  <Input value={draft.name} onChange={(e) => patch('name', e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs">Renovation Type</Label>
                  <Select value={draft.renovation_type} onValueChange={(v) => patch('renovation_type', v)}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {RENOVATION_TYPES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <Label className="text-xs">Description</Label>
                <Input value={draft.description || ''} onChange={(e) => patch('description', e.target.value)} />
              </div>

              <div className="flex items-center justify-between pt-2 border-t">
                <h3 className="text-sm font-semibold">Tasks ({draft.tasks.length})</h3>
                <Button size="sm" variant="outline" onClick={addTask} className="h-7 text-xs gap-1">
                  <Plus className="w-3.5 h-3.5" /> Add Task
                </Button>
              </div>

              <div className="space-y-2">
                {draft.tasks.map((t, idx) => {
                  const sharesDay = idx > 0 && t.same_day_with_prev;
                  const dayNum = dayNumbers[idx];
                  const grouped = !!sharesDay;
                  return (
                  <div
                    key={t.task_id}
                    className={`border-l-4 rounded-md p-3 space-y-2 ${
                      grouped ? 'border-l-primary bg-primary/5 border-t border-b border-r' : 'border-l-transparent bg-muted/20 border'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <div className="flex flex-col items-center">
                        <button onClick={() => moveTask(idx, -1)} className="text-muted-foreground hover:text-foreground" title="Move up"><ArrowUp className="w-3.5 h-3.5" /></button>
                        <span className="my-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-secondary text-secondary-foreground whitespace-nowrap" title="Workday this task is scheduled to run">Day {dayNum}</span>
                        <button onClick={() => moveTask(idx, 1)} className="text-muted-foreground hover:text-foreground" title="Move down"><ArrowDown className="w-3.5 h-3.5" /></button>
                      </div>
                      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-2">
                        <Input className="md:col-span-5" value={t.name} onChange={(e) => updateTask(idx, { name: e.target.value })} placeholder="Task name" />
                        <Select value={t.trade} onValueChange={(v) => updateTask(idx, { trade: v })}>
                          <SelectTrigger className="md:col-span-3 h-9">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {tradeOptionsFor(t.trade).map((tr) => <SelectItem key={tr} value={tr}>{tr}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <Input className="md:col-span-2" type="number" min={1} value={t.duration_days} onChange={(e) => updateTask(idx, { duration_days: Number(e.target.value) })} placeholder="Days" />
                        <div className="md:col-span-2 flex flex-col gap-1 justify-center">
                          <label className="flex items-center gap-2 cursor-pointer select-none" title="If on, this task runs on the same workday as the task above (grouped)">
                            <Switch checked={!!t.same_day_with_prev} onCheckedChange={(c) => updateTask(idx, { same_day_with_prev: c })} />
                            <span className={`text-xs whitespace-nowrap ${t.same_day_with_prev ? 'font-medium text-primary' : 'text-muted-foreground'}`}>Same day</span>
                          </label>
                        </div>
                      </div>
                      <button onClick={() => removeTask(idx)} className="text-red-500 hover:text-red-700 pt-1"><Trash2 className="w-4 h-4" /></button>
                    </div>
                    {draft.tasks.length > 1 && (
                      <div className="pl-7">
                        <p className="text-[10px] text-muted-foreground mb-1 uppercase">Depends on</p>
                        <div className="flex flex-wrap gap-1.5">
                          {draft.tasks.filter((o) => o.task_id !== t.task_id).map((o) => (
                            <button
                              key={o.task_id}
                              onClick={() => toggleDep(idx, o.task_id)}
                              className={`px-1.5 py-0.5 rounded text-[11px] border transition-colors ${
                                (t.depends_on || []).includes(o.task_id)
                                  ? 'bg-primary text-primary-foreground border-primary'
                                  : 'bg-background text-muted-foreground border-border hover:bg-muted'
                              }`}
                            >
                              {o.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>

              <div className="flex justify-end pt-2 border-t">
                <Button onClick={save} disabled={saving} className="gap-1.5">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  {draft.id ? 'Save Template' : 'Create Template'}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}