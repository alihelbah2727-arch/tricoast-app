import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import {
  rescheduleDownstreamWithLocks, detectScheduleConflicts, parseDate, formatDate,
  addWorkdays, toWorkday, countWorkdays, formatRange, TRADE_STYLES, isWorkday,
} from '@/lib/scheduleUtils';
import { Lock, Unlock, Check, X, AlertTriangle, MoveHorizontal, CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';

const COL_W = 30;
const ROW_H = 34;

export default function JobTaskScheduler({ quote, tasks, materialLineItems, user }) {
  const queryClient = useQueryClient();
  const canDrag = ['admin', 'scheduling', 'project_manager'].includes(user?.role);

  const [draft, setDraft] = useState(tasks || []);
  const [dragId, setDragId] = useState(null);
  const [dragPreview, setDragPreview] = useState(null); // {taskId, newStart, newEnd}
  const [pending, setPending] = useState(null); // {movedTaskId, changes, conflicts}
  const [applying, setApplying] = useState(false);
  const dragRef = useRef({ startX: 0, origCol: 0, taskId: null });

  useEffect(() => { setDraft(tasks || []); setPending(null); setDragPreview(null); }, [tasks]);

  // Material ETA — latest online material ETA (all materials must be on site)
  const materialEta = useMemo(() => {
    const etas = (materialLineItems || []).filter(m => m.source === 'Online' && m.eta).map(m => m.eta);
    return etas.length ? etas.sort().pop() : null;
  }, [materialLineItems]);

  // Workday grid window
  const grid = useMemo(() => {
    const dated = (draft || []).filter(t => t.start_date && t.end_date);
    if (!dated.length) return [];
    const starts = dated.map(t => parseDate(t.start_date));
    const ends = dated.map(t => parseDate(t.end_date));
    let wStart = new Date(Math.min(...starts.map(d => d.getTime())));
    wStart.setDate(wStart.getDate() - 2);
    wStart = toWorkday(wStart);
    let wEnd = new Date(Math.max(...ends.map(d => d.getTime())));
    wEnd.setDate(wEnd.getDate() + 12);
    const days = [];
    const cur = new Date(wStart);
    while (cur <= wEnd) {
      if (isWorkday(cur)) days.push(new Date(cur));
      cur.setDate(cur.getDate() + 1);
    }
    return days;
  }, [draft]);

  const colIndex = useCallback((dateStr) => {
    if (!dateStr) return 0;
    return Math.max(0, grid.findIndex(d => formatDate(d) === dateStr));
  }, [grid]);

  // pointer handlers
  useEffect(() => {
    if (!dragId) return;
    const onMove = (e) => {
      const { startX, origCol, taskId } = dragRef.current;
      if (!taskId) return;
      const deltaCols = Math.round((e.clientX - startX) / COL_W);
      const newCol = Math.max(0, Math.min(grid.length - 1, origCol + deltaCols));
      const newStart = formatDate(grid[newCol]);
      const task = draft.find(t => t.task_id === taskId);
      const dur = Math.max(1, task?.duration_days || 1);
      const newEnd = formatDate(addWorkdays(parseDate(newStart), dur - 1));
      setDragPreview({ taskId, newStart, newEnd });
    };
    const onUp = () => {
      const { taskId } = dragRef.current;
      setDragId(null);
      dragRef.current.taskId = null;
      if (!taskId || !dragPreview) return;
      const moved = draft.find(t => t.task_id === taskId);
      if (!moved || dragPreview.newStart === moved.start_date) { setDragPreview(null); return; }
      const movedDraft = draft.map(t => t.task_id === taskId ? { ...t, start_date: dragPreview.newStart, end_date: dragPreview.newEnd } : t);
      const lockedSet = new Set(draft.filter(t => t.locked).map(t => t.task_id));
      const recalced = rescheduleDownstreamWithLocks(movedDraft, taskId, lockedSet);
      const origById = {};
      (tasks || []).forEach(t => origById[t.task_id] = t);
      const changes = recalced
        .filter(t => origById[t.task_id] && (t.start_date !== origById[t.task_id].start_date || t.end_date !== origById[t.task_id].end_date))
        .map(t => ({ id: t.id, task_id: t.task_id, name: t.name, oldStart: origById[t.task_id].start_date, oldEnd: origById[t.task_id].end_date, newStart: t.start_date, newEnd: t.end_date }));
      const conflicts = detectScheduleConflicts(recalced, { materialEta });
      setDraft(recalced);
      setPending({ movedTaskId: taskId, changes, conflicts });
      setDragPreview(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
  }, [dragId, dragPreview, draft, grid, tasks, materialEta]);

  const onBarPointerDown = (e, task) => {
    if (!canDrag || pending) return;
    e.preventDefault();
    dragRef.current = { startX: e.clientX, origCol: colIndex(task.start_date), taskId: task.task_id };
    setDragId(task.task_id);
  };

  const apply = async () => {
    if (!pending?.changes?.length) { setPending(null); return; }
    setApplying(true);
    try {
      const updates = pending.changes.map(c => ({ id: c.id, start_date: c.newStart, end_date: c.newEnd }));
      await base44.entities.ScheduleTask.bulkUpdate(updates);
      await queryClient.invalidateQueries({ queryKey: ['job-tasks', quote?.id] });
      toast.success(`${updates.length} task(s) rescheduled`);
      setPending(null);
    } catch (e) { toast.error(e.message || 'Failed to apply schedule changes'); }
    setApplying(false);
  };

  const cancel = () => { setDraft(tasks || []); setPending(null); setDragPreview(null); };

  const toggleLock = async (task) => {
    if (!canDrag) return;
    const next = !task.locked;
    setDraft(prev => prev.map(t => t.task_id === task.task_id ? { ...t, locked: next } : t));
    try { await base44.entities.ScheduleTask.update(task.id, { locked: next }); }
    catch { toast.error('Failed to update lock'); }
  };

  if (!draft.length) {
    return <div className="text-center py-8 text-sm text-muted-foreground"><CalendarDays className="w-7 h-7 mx-auto mb-2 text-muted-foreground/30" />No construction schedule generated yet. Use the Timeline / Gantt tab to generate one from a template.</div>;
  }
  if (!grid.length) return <div className="text-center py-8 text-sm text-muted-foreground">Tasks have no scheduled dates.</div>;

  const gridW = grid.length * COL_W;

  return (
    <div className="space-y-2">
      {/* toolbar */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground flex-wrap">
          {canDrag && <span className="flex items-center gap-1"><MoveHorizontal className="w-3.5 h-3.5" />Drag a bar to reschedule</span>}
          <span className="flex items-center gap-1"><Lock className="w-3.5 h-3.5" />Lock to freeze a task</span>
          {materialEta && <span className="text-amber-600">Materials on site: {formatDate(parseDate(materialEta))}</span>}
        </div>
        {pending && (
          <div className="flex items-center gap-2">
            <Button size="sm" className="h-8 gap-1" onClick={apply} disabled={applying}><Check className="w-3.5 h-3.5" />{applying ? 'Applying…' : 'Apply changes'}</Button>
            <Button size="sm" variant="outline" className="h-8 gap-1" onClick={cancel} disabled={applying}><X className="w-3.5 h-3.5" />Cancel</Button>
          </div>
        )}
      </div>

      {/* preview of downstream changes + conflicts */}
      {pending && (pending.changes.length > 0 || pending.conflicts.length > 0) && (
        <div className="border rounded-lg p-3 bg-amber-50/40 space-y-2">
          {pending.changes.length > 0 && (
            <div>
              <p className="text-xs font-semibold mb-1">Proposed changes ({pending.changes.length} task{pending.changes.length !== 1 ? 's' : ''})</p>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {pending.changes.map(c => (
                  <div key={c.task_id} className="text-xs flex items-center gap-2">
                    <span className="font-medium truncate flex-1">{c.name}</span>
                    <span className="text-muted-foreground line-through">{formatRange(c.oldStart, c.oldEnd)}</span>
                    <span className="text-foreground">→</span>
                    <span className="font-semibold text-primary">{formatRange(c.newStart, c.newEnd)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {pending.conflicts.length > 0 && (
            <div className="pt-2 border-t">
              <p className="text-xs font-semibold text-red-700 mb-1 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" />{pending.conflicts.length} conflict(s) after change</p>
              <div className="space-y-1">
                {pending.conflicts.map(c => (
                  <div key={c.key} className={`text-xs rounded px-2 py-1 ${c.severity === 'Critical' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>
                    <span className="font-semibold">{c.severity}: {c.label}</span> — {c.detail}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* timeline grid */}
      <div className="border rounded-lg overflow-x-auto">
        <div style={{ width: gridW + 160 }}>
          {/* header */}
          <div className="flex sticky top-0 bg-card z-10 border-b">
            <div className="w-[160px] shrink-0 sticky left-0 bg-card pr-2 py-1.5 text-[11px] font-semibold text-muted-foreground border-r">Task</div>
            <div className="flex" style={{ width: gridW }}>
              {grid.map((d, i) => {
                const isMon = d.getDay() === 1;
                const isToday = formatDate(d) === formatDate(new Date());
                return (
                  <div key={i} style={{ width: COL_W }} className={`shrink-0 text-center py-1 text-[9px] ${isToday ? 'bg-primary/10 font-bold text-primary' : 'text-muted-foreground'} ${isMon ? 'border-l border-border/60' : ''}`}>
                    <div>{d.toLocaleDateString(undefined, { weekday: 'narrow' })}</div>
                    <div>{d.getDate()}</div>
                  </div>
                );
              })}
            </div>
          </div>
          {/* rows */}
          {draft.map((task, idx) => {
            const start = dragPreview?.taskId === task.task_id ? dragPreview.newStart : task.start_date;
            const end = dragPreview?.taskId === task.task_id ? dragPreview.newEnd : task.end_date;
            const li = colIndex(start);
            const dur = countWorkdays(start, end) || 1;
            const tradeStyle = TRADE_STYLES[task.trade] || TRADE_STYLES.General;
            const isDragging = dragId === task.task_id;
            const changed = pending?.changes.some(c => c.task_id === task.task_id);
            return (
              <div key={task.id || task.task_id} className="flex border-b last:border-0 hover:bg-muted/20" style={{ height: ROW_H }}>
                <div className="w-[160px] shrink-0 sticky left-0 bg-card pr-2 flex items-center gap-1 border-r">
                  {canDrag && (
                    <button onClick={() => toggleLock(task)} title={task.locked ? 'Unlock' : 'Lock'} className={`shrink-0 ${task.locked ? 'text-amber-600' : 'text-muted-foreground/40 hover:text-muted-foreground'}`}>
                      {task.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    </button>
                  )}
                  <span className="text-[11px] truncate" title={task.name}>{task.name}</span>
                </div>
                <div className="relative" style={{ width: gridW }}>
                  {/* today line */}
                  {(() => { const ti = grid.findIndex(d => formatDate(d) === formatDate(new Date())); if (ti < 0) return null; return <div className="absolute top-0 bottom-0 w-px bg-primary/30" style={{ left: ti * COL_W }} />; })()}
                  <div
                    onPointerDown={(e) => onBarPointerDown(e, task)}
                    className={`absolute top-1 rounded-md px-1.5 flex items-center text-[10px] font-medium cursor-${canDrag && !pending ? 'grab' : 'default'} ${tradeStyle} ${isDragging ? 'opacity-70 ring-2 ring-primary' : ''} ${changed ? 'ring-2 ring-amber-400' : ''} ${task.locked ? 'border-2 border-amber-400' : ''} ${!canDrag || pending ? 'pointer-events-none' : ''} select-none`}
                    style={{ left: li * COL_W, width: Math.max(COL_W - 2, dur * COL_W - 2), height: ROW_H - 8 }}
                    title={`${task.name} · ${formatRange(start, end)}${task.assigned_contractor_name ? ` · ${task.assigned_contractor_name}` : ''}`}
                  >
                    <span className="truncate">{task.trade}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}