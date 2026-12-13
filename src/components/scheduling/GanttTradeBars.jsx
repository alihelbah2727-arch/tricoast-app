import React, { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { addDays, format, parseISO, startOfDay } from 'date-fns';
import { rescheduleDownstream, toWorkday, addWorkdays, formatDate } from '@/lib/scheduleUtils';
import { isBlockedDate } from '@/lib/canadianHolidays';
import GanttJobPopover from './GanttJobPopover';
import GanttDependencies from './GanttDependencies';
import { toast } from 'sonner';

export const TRADE_COLORS = {
  Labour:     { bar: 'bg-red-400',     tag: 'LAB',  tint: 'bg-red-600' },
  Plumbing:   { bar: 'bg-violet-400',  tag: 'PLB',  tint: 'bg-violet-700' },
  Electrical: { bar: 'bg-orange-400',  tag: 'ELEC', tint: 'bg-orange-600' },
  HVAC:       { bar: 'bg-emerald-400', tag: 'HVAC', tint: 'bg-emerald-700' },
  General:    { bar: 'bg-emerald-400', tag: 'GEN',  tint: 'bg-emerald-700' },
  Tile:       { bar: 'bg-rose-400',    tag: 'TILE', tint: 'bg-rose-600' },
  Carpentry:  { bar: 'bg-amber-400',   tag: 'CARP', tint: 'bg-amber-600' },
};

function parseDate(val) {
  if (!val) return null;
  const s = typeof val === 'object' ? (val.date || val.confirmed) : val;
  if (!s) return null;
  try { return startOfDay(parseISO(s.slice(0, 10))); } catch { return null; }
}

// Returns the set of bar ids whose [start, end] day-range overlaps another
// bar's range within the same job (inclusive day overlap = scheduling conflict).
export function getConflictIds(trades) {
  const conflict = new Set();
  for (let i = 0; i < trades.length; i++) {
    for (let j = i + 1; j < trades.length; j++) {
      const a = trades[i], b = trades[j];
      if (!a?.start || !a?.end || !b?.start || !b?.end) continue;
      const overlapStart = a.start >= b.start ? a.start : b.start;
      const overlapEnd = a.end <= b.end ? a.end : b.end;
      if (overlapStart <= overlapEnd) {
        conflict.add(a.id);
        conflict.add(b.id);
      }
    }
  }
  return conflict;
}

export default function GanttTradeBars({
  quote, trades, windowStart, daysVisible, getBarStyle, rawTasks, canEdit,
  payment1, payment2, poOrdered, contractSigned, dragContractorName = '', installerByTrade = {}, focusId = null,
}) {
  const queryClient = useQueryClient();
  const containerRef = useRef(null);
  const dragStateRef = useRef(null);
  const [drag, setDrag] = useState(null);
  const today = startOfDay(new Date());

  // Who may drag this bar: staff can move any task; a subcontractor only the
  // tasks assigned to them on this job.
  const canDragTask = (tr) => {
    if (!tr?.taskId) return false;
    if (canEdit) return true;
    if (!dragContractorName) return false;
    const task = rawTasks.find(t => t.task_id === tr.taskId);
    return !!task &&
      (task.assigned_contractor_name || '').toLowerCase() === dragContractorName.toLowerCase();
  };

  // Subcontractor directory for the "Assign to" picker. Deduped by react-query across rows.
  const { data: subcontractors = [] } = useQuery({
    queryKey: ['gantt-subcontractor-options'],
    queryFn: () => base44.entities.Subcontractor.list('-updated_date', 500),
    staleTime: 5 * 60 * 1000,
  });
  const contractorOptions = useMemo(() => {
    const set = new Set();
    subcontractors.forEach(s => { if (s.name) set.add(s.name); });
    Object.values(quote?.trade_contractors || {}).forEach(n => { if (n) set.add(n); });
    return Array.from(set).sort();
  }, [subcontractors, quote?.trade_contractors]);

  const handleAssignContractor = async (taskEntityId, name) => {
    try {
      await base44.entities.ScheduleTask.update(taskEntityId, { assigned_contractor_name: name || '' });
      queryClient.invalidateQueries({ queryKey: ['gantt-schedule-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['masterCalendarEvents'] });
      toast.success(name ? `Assigned to ${name}` : 'Assignment cleared');
      if (name) {
        // Fire-and-forget: email the assignee about the newly assigned task.
        base44.functions.invoke('notifyTaskAssigned', { taskId: taskEntityId }).catch(() => {});
      }
    } catch {
      toast.error('Failed to assign contractor');
    }
  };

  const startDrag = (e, tr) => {
    if (!canDragTask(tr)) return;
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const innerWidth = Math.max(1, rect.width); // container has no horizontal padding; aligns with grid
    const dayWidth = innerWidth / daysVisible;
    dragStateRef.current = { taskId: tr.taskId, startX: e.clientX, dayWidth, origStart: tr.start, lastDelta: 0 };
    setDrag({ taskId: tr.taskId, deltaDays: 0 });
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragEnd);
  };

  const onDragMove = (e) => {
    const ds = dragStateRef.current;
    if (!ds) return;
    const deltaDays = Math.round((e.clientX - ds.startX) / ds.dayWidth);
    if (deltaDays !== ds.lastDelta) {
      ds.lastDelta = deltaDays;
      setDrag({ taskId: ds.taskId, deltaDays });
    }
  };

  const onDragEnd = async () => {
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', onDragEnd);
    const ds = dragStateRef.current;
    dragStateRef.current = null;
    setDrag(null);
    if (!ds) return;
    const deltaDays = ds.lastDelta || 0;
    if (deltaDays === 0) return;
    const movedTask = rawTasks.find(t => t.task_id === ds.taskId);
    if (!movedTask) return;
    const newStart = toWorkday(addDays(ds.origStart, deltaDays));
    const duration = Math.max(1, movedTask.duration_days || 1);
    const newEnd = addWorkdays(newStart, duration - 1);
    const changed = [];
    if (canEdit) {
      const updatedRaw = rawTasks.map(t =>
        t.task_id === ds.taskId
          ? { ...t, start_date: formatDate(newStart), end_date: formatDate(newEnd) }
          : t
      );
      const rescheduled = rescheduleDownstream(updatedRaw, ds.taskId);
      rescheduled.forEach(t => {
        const orig = rawTasks.find(o => o.task_id === t.task_id);
        if (orig && (t.start_date !== orig.start_date || t.end_date !== orig.end_date)) {
          changed.push({ id: orig.id, start_date: t.start_date, end_date: t.end_date });
        }
      });
    } else {
      // A subcontractor moves only their own task — other trades stay where they are.
      changed.push({ id: movedTask.id, start_date: formatDate(newStart), end_date: formatDate(newEnd) });
    }
    if (!changed.length) return;
    try {
      if (canEdit) {
        await base44.entities.ScheduleTask.bulkUpdate(changed);
      } else {
        await base44.functions.invoke('rescheduleContractorTasks', { tasks: changed });
      }
      queryClient.invalidateQueries({ queryKey: ['gantt-schedule-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['masterCalendarEvents'] });
      queryClient.invalidateQueries({ queryKey: ['contractorAssignedScheduleTasks'] });
      queryClient.invalidateQueries({ queryKey: ['contractorAllQuotes'] });
      toast.success(canEdit
        ? `Rescheduled ${changed.length} task${changed.length > 1 ? 's' : ''}`
        : `Task moved to ${formatDate(newStart)}`);
    } catch {
      toast.error('Failed to reschedule tasks');
    }
  };

  const handleDeleteTask = async (taskEntityId) => {
    if (!window.confirm('Delete this scheduled task? Dependent tasks will not be rescheduled.')) return;
    try {
      await base44.entities.ScheduleTask.delete(taskEntityId);
      queryClient.invalidateQueries({ queryKey: ['gantt-schedule-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['masterCalendarEvents'] });
      toast.success('Task deleted');
    } catch {
      toast.error('Failed to delete task');
    }
  };

  const handleDeleteTemplate = async (quoteId, templateId) => {
    if (!window.confirm('Delete the entire generated schedule for this job? This removes all tasks from this template.')) return;
    try {
      const res = await base44.entities.ScheduleTask.deleteMany({ quote_id: quoteId, template_id: templateId });
      queryClient.invalidateQueries({ queryKey: ['gantt-schedule-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['masterCalendarEvents'] });
      toast.success('Schedule deleted');
    } catch {
      toast.error('Failed to delete schedule');
    }
  };

  const handleUpdateStatus = async (taskEntityId, newStatus) => {
    try {
      await base44.entities.ScheduleTask.update(taskEntityId, { status: newStatus });
      queryClient.invalidateQueries({ queryKey: ['gantt-schedule-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['masterCalendarEvents'] });
      toast.success(`Status set to ${newStatus}`);
    } catch {
      toast.error('Failed to update status');
    }
  };

  const handleSetBaseline = async (taskEntityId) => {
    const t = rawTasks.find(x => x.id === taskEntityId);
    if (!t) return;
    try {
      await base44.entities.ScheduleTask.update(taskEntityId, { baseline_start_date: t.start_date, baseline_end_date: t.end_date });
      queryClient.invalidateQueries({ queryKey: ['gantt-schedule-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['masterCalendarEvents'] });
      toast.success('Baseline set to current dates');
    } catch {
      toast.error('Failed to set baseline');
    }
  };

  const handleToggleMilestone = async (taskEntityId) => {
    const t = rawTasks.find(x => x.id === taskEntityId);
    if (!t) return;
    try {
      await base44.entities.ScheduleTask.update(taskEntityId, { is_milestone: !t.is_milestone });
      queryClient.invalidateQueries({ queryKey: ['gantt-schedule-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['masterCalendarEvents'] });
      toast.success(t.is_milestone ? 'Milestone removed' : 'Marked as milestone');
    } catch {
      toast.error('Failed to update milestone');
    }
  };

  // Cycle guard: returns true if `startId` already (transitively) depends on `targetId`,
  // which would make adding targetId as a predecessor of startId create a cycle.
  const wouldCreateCycle = (tasks, startId, targetId) => {
    if (startId === targetId) return true;
    const depsOf = {};
    tasks.forEach(t => { depsOf[t.task_id] = t.depends_on || []; });
    const seen = new Set();
    const queue = [startId];
    while (queue.length) {
      const cur = queue.shift();
      if (cur === targetId) return true;
      if (seen.has(cur)) continue;
      seen.add(cur);
      (depsOf[cur] || []).forEach(d => queue.push(d));
    }
    return false;
  };

  const handleToggleDependency = async (taskId, predTaskId) => {
    const task = rawTasks.find(t => t.task_id === taskId);
    if (!task) return;
    const current = task.depends_on || [];
    const has = current.includes(predTaskId);
    // prevent self-reference & cycles when adding
    if (!has && wouldCreateCycle(rawTasks, predTaskId, taskId)) {
      toast.error('Cannot add — that would create a circular dependency');
      return;
    }
    const next = has ? current.filter(x => x !== predTaskId) : [...current, predTaskId];
    try {
      await base44.entities.ScheduleTask.update(task.id, { depends_on: next });
      const updatedRaw = rawTasks.map(t => t.task_id === taskId ? { ...t, depends_on: next } : t);
      const rescheduled = rescheduleDownstream(updatedRaw, taskId);
      const changed = [];
      rescheduled.forEach(t => {
        const orig = rawTasks.find(o => o.task_id === t.task_id);
        if (orig && (t.start_date !== orig.start_date || t.end_date !== orig.end_date)) {
          changed.push({ id: orig.id, start_date: t.start_date, end_date: t.end_date });
        }
      });
      if (changed.length) await base44.entities.ScheduleTask.bulkUpdate(changed);
      queryClient.invalidateQueries({ queryKey: ['gantt-schedule-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['masterCalendarEvents'] });
      toast.success(has ? 'Predecessor removed' : 'Predecessor linked — schedule updated');
    } catch {
      toast.error('Failed to update dependency');
    }
  };

  return (
    <div ref={containerRef} className="relative space-y-1">
      <GanttDependencies trades={trades} windowStart={windowStart} daysVisible={daysVisible} />

      {trades.map((tr, i) => {
        const baseStyle = getBarStyle(tr.start, tr.end);
        let style = baseStyle;
        if (drag && drag.taskId === tr.taskId) {
          const shiftedStart = addDays(tr.start, drag.deltaDays);
          const shiftedEnd = addDays(tr.end, drag.deltaDays);
          style = getBarStyle(shiftedStart, shiftedEnd) || baseStyle;
        }
        if (!style) return null;
        // Only a recognised trade gets its own bar colour and tag badge — a task
        // with no trade (or a non-trade label) shows just its name.
        const knownTrade = TRADE_COLORS[tr.trade];
        const colors = knownTrade || TRADE_COLORS.General;
        const showTag = !!knownTrade && tr.hasTrade !== false;
        const slipped = !!(tr.startDateStr && (isBlockedDate(tr.startDateStr) || isBlockedDate(tr.endDateStr)));
        const overdue = !!(tr.status && tr.end < today && tr.status !== 'Completed');
        const isMs = !!tr.isMilestone;
        const hasBaseline = !!tr.baselineStart && !!tr.baselineEnd;
        const baselineStyle = hasBaseline ? getBarStyle(tr.baselineStart, isMs ? tr.baselineStart : tr.baselineEnd) : null;
        const extraBarClass = [
          overdue ? 'gantt-late' : '',
          !overdue && slipped ? 'ring-2 ring-amber-400 ring-offset-0' : '',
          focusId === tr.id ? 'gantt-focus z-30' : '',
          drag && drag.taskId === tr.taskId ? 'opacity-90 z-20 cursor-grabbing' : '',
          canDragTask(tr) ? 'cursor-grab' : '',
        ].filter(Boolean).join(' ');
        const label = tr.name || tr.trade;
        // "Plumbing · Rough-in plumbing": the trade and the work as one phrase. Labour is the
        // general crew, so its tasks show the work alone ("Demolition"); the colour still says Labour.
        const phrase = showTag && label !== tr.trade && tr.trade !== 'Labour' ? `${tr.trade} · ${label}` : label;
        const lateDays = overdue ? Math.max(1, Math.round((today - tr.end) / 86400000)) : 0;
        const taskEntityId = tr.taskId ? (rawTasks.find(t => t.task_id === tr.taskId)?.id) : null;
        const templateId = tr.taskId ? (rawTasks.find(t => t.task_id === tr.taskId)?.template_id) : null;

        // Milestone diamond — centered on the start date
        const msBase = getBarStyle(tr.start, tr.start);
        const diamondLeftPct = msBase ? parseFloat(msBase.left) + parseFloat(msBase.width) / 2 : 0;
        const diamondStyle = { left: `${diamondLeftPct}%`, top: '50%', transform: 'translate(-50%, -50%) rotate(45deg)' };
        const baselineDiamondLeft = (hasBaseline && isMs && baselineStyle) ? parseFloat(baselineStyle.left) + parseFloat(baselineStyle.width) / 2 : 0;

        return (
          <div key={tr.id} className="relative">
            {isMs ? (
              <div className="relative h-5" data-gantt-bar={i}>
                <GanttJobPopover
                  quote={quote}
                  trade={tr.trade}
                  tradeStart={tr.start}
                  tradeEnd={tr.end}
                  barStyle={diamondStyle}
                  barClass={colors.bar}
                  tradeTag={colors.tag}
                  extraBarClass="shadow-md"
                  canEdit={canEdit && !!tr.taskId}
                  taskName={tr.name || tr.trade}
                  taskEntityId={taskEntityId}
                  templateId={templateId}
                  currentTaskId={tr.taskId}
                  taskStatus={tr.status || 'Not Started'}
                  allTasks={rawTasks}
                  dependsOn={tr.dependsOn}
                  onDeleteTask={handleDeleteTask}
                  onDeleteTemplate={handleDeleteTemplate}
                  onUpdateStatus={handleUpdateStatus}
                  onToggleDependency={handleToggleDependency}
                  isMilestone
                  baselineStart={tr.baselineStart}
                  baselineEnd={tr.baselineEnd}
                  onSetBaseline={handleSetBaseline}
                  onToggleMilestone={handleToggleMilestone}
                  assignedContractor={rawTasks.find(t => t.task_id === tr.taskId)?.assigned_contractor_name}
                  assignedInstaller={installerByTrade[tr.trade] || quote?.job_installers?.[tr.trade] || ''}
                  contractorOptions={contractorOptions}
                  onAssignContractor={handleAssignContractor}
                  onPointerDown={canDragTask(tr) ? (e) => startDrag(e, tr) : undefined}
                />
              </div>
            ) : (
              <div className="relative h-5" data-gantt-bar={i}>
                <GanttJobPopover
                  quote={quote}
                  trade={tr.trade}
                  tradeStart={tr.start}
                  tradeEnd={tr.end}
                  barStyle={style}
                  barClass={colors.bar}
                  tradeTag={colors.tag}
                  extraBarClass={extraBarClass}
                  canEdit={canEdit && !!tr.taskId}
                  taskName={tr.name || tr.trade}
                  taskEntityId={taskEntityId}
                  templateId={templateId}
                  currentTaskId={tr.taskId}
                  taskStatus={tr.status || 'Not Started'}
                  allTasks={rawTasks}
                  dependsOn={tr.dependsOn}
                  onDeleteTask={handleDeleteTask}
                  onDeleteTemplate={handleDeleteTemplate}
                  onUpdateStatus={handleUpdateStatus}
                  onToggleDependency={handleToggleDependency}
                  baselineStart={tr.baselineStart}
                  baselineEnd={tr.baselineEnd}
                  onSetBaseline={handleSetBaseline}
                  onToggleMilestone={handleToggleMilestone}
                  assignedContractor={rawTasks.find(t => t.task_id === tr.taskId)?.assigned_contractor_name}
                  assignedInstaller={installerByTrade[tr.trade] || quote?.job_installers?.[tr.trade] || ''}
                  contractorOptions={contractorOptions}
                  onAssignContractor={handleAssignContractor}
                  onPointerDown={canDragTask(tr) ? (e) => startDrag(e, tr) : undefined}
                  barBadge={showTag ? colors.tag : null}
                  barText={phrase}
                >
                  <span className="gantt-name-out whitespace-nowrap">{phrase}</span>
                  {/* New UI: say it in words. A thin coloured outline alone was easy to miss. */}
                  {overdue && <span className="whitespace-nowrap rounded-sm bg-red-600 px-1 text-[9px] font-bold leading-tight text-white">{lateDays}d late</span>}
                  {slipped && <span className="whitespace-nowrap rounded-sm bg-amber-500 px-1 text-[9px] font-bold leading-tight text-black">weekend / holiday</span>}
                  {/* Subcontractor assigned in the scheduling hub — shown beside the bar */}
                  {tr.contractor && (
                    <span className="whitespace-nowrap rounded-sm bg-slate-100 px-1 text-[9px] font-medium text-slate-600 leading-tight">
                      {tr.contractor}
                    </span>
                  )}
                </GanttJobPopover>
              </div>
            )}

            {/* Baseline (original plan) beneath the current bar */}
            {hasBaseline && !isMs && baselineStyle && (
              <div className="relative h-3 -mt-0.5">
                <div
                  className="absolute top-0 h-full rounded border border-dashed border-slate-400/70 bg-slate-300/20"
                  style={baselineStyle}
                  title={`Baseline (original plan): ${format(tr.baselineStart, 'MMM d')} – ${format(tr.baselineEnd, 'MMM d, yyyy')}`}
                />
              </div>
            )}
            {hasBaseline && isMs && (
              <div className="relative h-3 -mt-0.5">
                <div
                  className="absolute w-2 h-2 rounded-[1px] border border-dashed border-slate-400/70 bg-slate-300/20"
                  style={{ left: `${baselineDiamondLeft}%`, top: '50%', transform: 'translate(-50%, -50%) rotate(45deg)' }}
                  title="Baseline milestone"
                />
              </div>
            )}
          </div>
        );
      })}

      {/* Payment 1 marker */}
      {(() => {
        const p1Date = parseDate(payment1);
        if (!p1Date) return null;
        const p1Style = getBarStyle(p1Date, p1Date);
        if (!p1Style) return null;
        return (
          <div className="relative h-5">
            <div className="absolute top-0 h-full rounded flex items-center px-1.5 text-white text-[10px] font-semibold truncate shadow-sm bg-green-500" style={{ ...p1Style, minWidth: 80 }} title={`Payment 1 Collected: ${format(p1Date, 'MMM d, yyyy')}`}>
              💰 Pmt 1 · {format(p1Date, 'MMM d')}
            </div>
          </div>
        );
      })()}
      {/* Payment 2 marker */}
      {(() => {
        const p2Date = parseDate(payment2);
        if (!p2Date) return null;
        const p2Style = getBarStyle(p2Date, p2Date);
        if (!p2Style) return null;
        return (
          <div className="relative h-5">
            <div className="absolute top-0 h-full rounded flex items-center px-1.5 text-white text-[10px] font-semibold truncate shadow-sm bg-emerald-700" style={{ ...p2Style, minWidth: 80 }} title={`Payment 2 Collected: ${format(p2Date, 'MMM d, yyyy')}`}>
              💰 Pmt 2 · {format(p2Date, 'MMM d')}
            </div>
          </div>
        );
      })()}
      {/* PO Ordered marker */}
      {(() => {
        const poDate = parseDate(poOrdered);
        if (!poDate) return null;
        const poStyle = getBarStyle(poDate, poDate);
        if (!poStyle) return null;
        return (
          <div className="relative h-5">
            <div className="absolute top-0 h-full rounded flex items-center px-1.5 text-white text-[10px] font-semibold truncate shadow-sm bg-slate-500" style={{ ...poStyle, minWidth: 80 }} title={`Materials PO Ordered: ${format(poDate, 'MMM d, yyyy')}`}>
              📦 PO · {format(poDate, 'MMM d')}
            </div>
          </div>
        );
      })()}
      {/* Contract Signed marker */}
      {(() => {
        const csDate = parseDate(contractSigned);
        if (!csDate) return null;
        const csStyle = getBarStyle(csDate, csDate);
        if (!csStyle) return null;
        return (
          <div className="relative h-5">
            <div className="absolute top-0 h-full rounded flex items-center px-1.5 text-white text-[10px] font-semibold truncate shadow-sm bg-violet-500" style={{ ...csStyle, minWidth: 100 }} title={`Contract Signed: ${format(csDate, 'MMM d, yyyy')}`}>
              ✍️ Signed · {format(csDate, 'MMM d')}
            </div>
          </div>
        );
      })()}
    </div>
  );
}