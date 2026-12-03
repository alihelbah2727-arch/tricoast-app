import React from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { ExternalLink, MapPin, User, Wrench, Calendar, Phone, Trash2, Link2, Milestone, Pin, HardHat } from 'lucide-react';
import { format, differenceInDays } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { parseLocalDate } from '@/lib/dateUtils';

export default function GanttJobPopover({ quote, trade, tradeStart, tradeEnd, barStyle, barClass, tradeTag, extraBarClass = '', canEdit = false, taskName, taskEntityId, templateId, currentTaskId, taskStatus, allTasks = [], dependsOn = [], onDeleteTask, onDeleteTemplate, onUpdateStatus, onToggleDependency, onPointerDown, isMilestone = false, baselineStart, baselineEnd, onSetBaseline, onToggleMilestone, assignedContractor, assignedInstaller = '', contractorOptions = [], onAssignContractor, barBadge, children }) {
  const navigate = useNavigate();

  const tradeDates = quote.trade_start_dates || {};
  const allTrades = Object.entries(tradeDates).filter(([, v]) => v);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <div
          className={isMilestone
            ? `absolute w-3 h-3 rounded-[2px] cursor-pointer hover:brightness-110 transition-all z-10 shadow-md ${barClass} ${extraBarClass}`
            : `absolute top-0 h-full rounded flex items-center px-1 text-white text-[10px] font-semibold shadow-sm cursor-pointer hover:brightness-110 transition-all overflow-visible ${barClass} ${extraBarClass}`}
          style={barStyle}
          title={`${quote.customer_name} · ${trade}${isMilestone ? ' · Milestone' : ''}`}
          onPointerDown={onPointerDown}
        >
          {/* The trade tag stays inside the coloured bar; the task name and the
              subcontractor sit beside it, outside the bar fill. */}
          {isMilestone ? null : (
            <>
              {barBadge && (
                <span className="shrink-0 px-1 py-px rounded-sm bg-black/25 text-white text-[8px] font-bold tracking-wider leading-none">
                  {barBadge}
                </span>
              )}
              {children && (
                <span className="absolute left-full top-1/2 ml-1 -translate-y-1/2 inline-flex items-center gap-1 whitespace-nowrap rounded-sm bg-white/85 px-1 py-px text-[10px] font-semibold text-slate-700 shadow-sm ring-1 ring-black/5">
                  {children}
                </span>
              )}
            </>
          )}
        </div>
      </PopoverTrigger>
      <PopoverContent
        className="w-72 p-0 z-50 max-h-[var(--radix-popover-content-available-height,70vh)] overflow-y-auto overscroll-contain"
        side="top"
        align="start"
        sideOffset={6}
        collisionPadding={12}
      >
        <div className="p-3 border-b bg-muted/40">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">{quote.customer_name}</p>
              {quote.quote_number && (
                <p className="text-xs text-muted-foreground font-mono">#{quote.quote_number}</p>
              )}
            </div>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs gap-1 shrink-0"
              onClick={() => navigate(`/quote/${quote.id}`)}
            >
              <ExternalLink className="w-3 h-3" /> Open
            </Button>
          </div>
        </div>

        <div className="p-3 space-y-2 text-xs">
          {quote.renovation_type && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Wrench className="w-3.5 h-3.5 shrink-0" />
              <span>{quote.renovation_type}</span>
            </div>
          )}
          {quote.customer_address && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{quote.customer_address}</span>
            </div>
          )}
          {quote.sales_rep_name && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <User className="w-3.5 h-3.5 shrink-0" />
              <span>{quote.sales_rep_name}</span>
            </div>
          )}
          {quote.customer_phone && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span>{quote.customer_phone}</span>
            </div>
          )}

          {allTrades.length > 0 && (
            <div className="pt-1 border-t">
              <p className="font-semibold text-foreground mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" /> Trade Schedule
              </p>
              <div className="space-y-1.5">
                {allTrades.map(([t, val]) => {
                  const dateStr = typeof val === 'object' ? (val.date || val.confirmed) : val;
                  if (!dateStr) return null;
                  const sub = quote.trade_contractors?.[t];
                  try {
                    const d = parseLocalDate(dateStr);
                    return (
                      <div key={t} className={t === trade ? 'font-semibold text-foreground' : 'text-muted-foreground'}>
                        <div className="flex items-center justify-between">
                          <span>{t}</span>
                          <span>{format(d, 'MMM d, yyyy')}</span>
                        </div>
                        {sub && (
                          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground pl-0.5">
                            <User className="w-3 h-3 shrink-0" />
                            <span className="truncate">{sub}</span>
                          </div>
                        )}
                      </div>
                    );
                  } catch { return null; }
                })}
              </div>
            </div>
          )}

          {baselineStart && baselineEnd && (
            <div className="pt-1 border-t">
              <p className="font-semibold text-foreground mb-1.5 flex items-center gap-1.5">
                <Milestone className="w-3.5 h-3.5" /> Baseline (Original Plan)
              </p>
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Planned {isMilestone ? 'date' : 'window'}</span>
                <span className="font-medium">
                  {format(baselineStart, 'MMM d')}{isMilestone ? `, ${format(baselineEnd, 'yyyy')}` : ` – ${format(baselineEnd, 'MMM d, yyyy')}`}
                </span>
              </div>
              {tradeStart && Math.abs(differenceInDays(tradeStart, baselineStart)) > 0 && (
                <div className={`text-[11px] mt-1 font-medium ${differenceInDays(tradeStart, baselineStart) > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                  {differenceInDays(tradeStart, baselineStart) > 0
                    ? `Slipped ${differenceInDays(tradeStart, baselineStart)}d vs baseline`
                    : `Ahead ${Math.abs(differenceInDays(tradeStart, baselineStart))}d vs baseline`}
                </div>
              )}
            </div>
          )}

          {quote.notes && (
            <div className="pt-1 border-t">
              <p className="text-muted-foreground italic line-clamp-2">{quote.notes}</p>
            </div>
          )}

          {(assignedContractor || assignedInstaller || (canEdit && taskEntityId)) && (
            <div className="pt-1 border-t">
              <p className="font-semibold text-foreground mb-1.5 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" /> Assigned To
              </p>
              {canEdit && taskEntityId ? (
                <div className="space-y-1">
                  <input
                    list="gantt-contractor-options"
                    defaultValue={assignedContractor || ''}
                    placeholder="Search subcontractor or type a name…"
                    className="w-full h-8 rounded-md border border-input bg-transparent px-2 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v !== (assignedContractor || '')) onAssignContractor?.(taskEntityId, v);
                    }}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }}
                  />
                  <datalist id="gantt-contractor-options">
                    {contractorOptions.map(n => <option key={n} value={n} />)}
                  </datalist>
                  {assignedContractor && (
                    <button
                      type="button"
                      className="text-[10px] text-red-600 hover:underline"
                      onClick={() => onAssignContractor?.(taskEntityId, '')}
                    >
                      Clear assignment
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="truncate">{assignedContractor}</span>
                </div>
              )}
              {assignedInstaller && (
                <div className="flex items-center gap-1.5 text-muted-foreground mt-1">
                  <HardHat className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Installer: {assignedInstaller}</span>
                </div>
              )}
            </div>
          )}

          {canEdit && taskEntityId && allTasks.length > 1 && (
            <div className="p-3 pt-2 border-t space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5" /> Predecessors
              </p>
              <p className="text-[10px] text-muted-foreground -mt-0.5">Link tasks so this one starts after them.</p>
              <div className="space-y-0.5 max-h-40 overflow-y-auto pr-1">
                {allTasks
                  .filter(t => t.task_id && t.task_id !== currentTaskId && t.start_date)
                  .map(t => {
                    const checked = (dependsOn || []).includes(t.task_id);
                    return (
                      <label
                        key={t.task_id}
                        className={`flex items-center gap-1.5 px-1.5 py-1 rounded text-xs cursor-pointer transition-colors ${checked ? 'bg-teal-50 text-teal-800' : 'hover:bg-muted/60'}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          className="h-3 w-3 accent-teal-600 shrink-0"
                          onChange={() => onToggleDependency?.(currentTaskId, t.task_id)}
                        />
                        <span className="truncate flex-1">{t.name || t.trade}</span>
                        <span className="text-[10px] text-muted-foreground shrink-0">
                          {format(new Date(t.start_date.slice(0, 10) + 'T00:00:00'), 'MMM d')}
                        </span>
                      </label>
                    );
                  })}
              </div>
            </div>
          )}

          {canEdit && taskEntityId && (
            <div className="p-3 pt-2 border-t space-y-2">
              <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                <input type="checkbox" checked={!!isMilestone} className="h-3 w-3 accent-teal-600 shrink-0" onChange={() => onToggleMilestone?.(taskEntityId)} />
                <span className="flex items-center gap-1"><Milestone className="w-3 h-3" /> Milestone (point-in-time marker)</span>
              </label>
              <Button size="sm" variant="outline" className="w-full h-8 text-xs gap-1.5" onClick={() => onSetBaseline?.(taskEntityId)}>
                <Pin className="w-3.5 h-3.5" /> Set baseline to current dates
              </Button>
              <div className="space-y-1">
                <p className="text-xs font-semibold text-muted-foreground">Task Status</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {['Not Started', 'In Progress', 'Completed', 'Delayed'].map(st => {
                    const active = (taskStatus || 'Not Started') === st;
                    const palette = {
                      'Not Started': active ? 'bg-slate-200 text-slate-700 border-slate-300' : 'bg-transparent text-slate-500 border-border hover:bg-muted',
                      'In Progress': active ? 'bg-blue-600 text-white border-blue-600' : 'bg-transparent text-blue-600 border-blue-300 hover:bg-blue-50',
                      'Completed':   active ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-transparent text-emerald-600 border-emerald-300 hover:bg-emerald-50',
                      'Delayed':     active ? 'bg-amber-600 text-white border-amber-600' : 'bg-transparent text-amber-600 border-amber-300 hover:bg-amber-50',
                    }[st];
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={active}
                        className={`h-7 rounded-md border text-xs font-medium transition-colors px-2 disabled:opacity-50 ${palette}`}
                        onClick={() => onUpdateStatus?.(taskEntityId, st)}
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="w-full h-8 text-xs gap-1.5 border-red-300 text-red-600 hover:bg-red-50 hover:text-red-700"
                onClick={() => onDeleteTask?.(taskEntityId)}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Task{taskName ? `: ${taskName}` : ''}
              </Button>
              {templateId && (
                <Button
                  size="sm"
                  variant="destructive"
                  className="w-full h-8 text-xs gap-1.5"
                  onClick={() => onDeleteTemplate?.(quote.id, templateId)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Entire Schedule (Template)
                </Button>
              )}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}