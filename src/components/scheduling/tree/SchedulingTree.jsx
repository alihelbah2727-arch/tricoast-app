import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { ChevronRight, ChevronDown, MapPin, Clock, CalendarDays } from 'lucide-react';
import { JobRow, Badges } from '@/components/purchasing/tree/PurchasingTree';
import { Checkbox } from '@/components/ui/checkbox';
import JobTradeInlineSchedule from '@/components/scheduling/tree/JobTradeInlineSchedule';
import JobQuickActions from '@/components/scheduling/tree/JobQuickActions';

const ACCENT_BORDER = { red: 'border-red-500', amber: 'border-amber-500', emerald: 'border-emerald-500', blue: 'border-blue-500' };

function nodeAccent(counts) {
  if (counts.overdueTasks > 0) return 'red';
  if (counts.requiringAction > 0) return 'amber';
  if (counts.total > 0 && counts.complete === counts.total) return 'emerald';
  return 'blue';
}

function MiniProgress({ pct, fill }) {
  return (
    <div className="w-14 h-1.5 rounded-full bg-muted shrink-0 overflow-hidden">
      <div className={`h-full ${fill}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  );
}

function TradesToggle({ quote, depth, open, onToggle }) {
  const hasDates = quote?.trade_start_dates && Object.keys(quote.trade_start_dates).length > 0;
  const scheduledCount = hasDates ? Object.keys(quote.trade_start_dates).length : 0;
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      className="flex items-center gap-1 py-0.5 text-[10px] text-muted-foreground hover:text-primary transition-colors"
      style={{ paddingLeft: `${depth * 16 + 30}px` }}
    >
      {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
      <CalendarDays className="w-3 h-3" />
      <span>{open ? 'Hide trades' : 'Trades'}</span>
      {scheduledCount > 0 && (
        <span className="text-emerald-600 font-semibold">{scheduledCount}/4 scheduled</span>
      )}
    </button>
  );
}

function NodeRow({ depth, icon, label, counts, expanded, onToggle, focused, rowKey, progress, sticky, accentColor, onBadgeClick, drilldownKey, droppable, isDragOver, onDragOver, onDragLeave, onDrop }) {
  const pad = { paddingLeft: `${depth * 16 + 10}px` };
  const fill = accentColor === 'red' ? 'bg-red-500' : accentColor === 'amber' ? 'bg-amber-500' : accentColor === 'emerald' ? 'bg-emerald-500' : 'bg-blue-500';
  return (
    <div
      className={`flex items-center gap-2 py-1.5 pr-2 cursor-pointer rounded-md text-sm transition-colors ${accentColor ? `border-l-2 ${ACCENT_BORDER[accentColor]}` : ''} ${sticky ? 'sticky top-0 z-20 bg-card border-b shadow-sm' : ''} ${drilldownKey === rowKey ? 'bg-primary/5' : ''} hover:bg-muted/40 ${focused ? 'ring-2 ring-primary/60' : ''} ${droppable ? 'transition-all' : ''} ${isDragOver ? 'ring-2 ring-primary bg-primary/10' : ''}`}
      style={pad}
      data-tree-key={rowKey}
      onClick={onToggle}
      onDragOver={droppable ? onDragOver : undefined}
      onDragLeave={droppable ? onDragLeave : undefined}
      onDrop={droppable ? onDrop : undefined}
    >
      <button onClick={(e) => { e.stopPropagation(); onToggle(); }} className="shrink-0 p-0.5 text-muted-foreground hover:text-foreground">
        {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>
      {icon}
      <span className="font-medium truncate flex-1 min-w-0">{label}</span>
      {progress != null && <MiniProgress pct={progress} fill={fill} />}
      <Badges counts={counts} nodeKey={rowKey} onBadgeClick={onBadgeClick} />
    </div>
  );
}

function SelectableJobRow({ job, depth, selected, focused, rowKey, checked, onToggleSelect, onSelect, draggable, onDragStart, pmOptions, onSetStartDate, onSendScopes, onMarkScheduled, onAssignPM }) {
  return (
    <div
      className="relative group"
      draggable={draggable}
      onDragStart={draggable ? onDragStart : undefined}
    >
      <JobRow job={job} depth={depth} selected={selected} onSelect={onSelect} focused={focused} rowKey={rowKey} />
      <button
        onClick={(e) => { e.stopPropagation(); onToggleSelect(job.quote.id); }}
        className="absolute left-1 top-1/2 -translate-y-1/2 z-10 p-0.5 rounded hover:bg-muted"
        title={checked ? 'Remove from selection' : 'Add to selection'}
      >
        <Checkbox checked={checked} className="h-3.5 w-3.5" />
      </button>
      <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        <JobQuickActions
          job={job}
          pmOptions={pmOptions}
          onSetStartDate={onSetStartDate}
          onSendScopes={onSendScopes}
          onMarkScheduled={onMarkScheduled}
          onAssignPM={onAssignPM}
        />
      </div>
    </div>
  );
}

export default function SchedulingTree({ territories, expanded, toggleNode, selectedJobId, onSelectJob, onBadgeDrilldown, drilldownKey, selectedIds, onToggleSelect, onReassignWeek, pmOptions, onSetStartDate, onSendScopes, onMarkScheduled, onAssignPM }) {
  const [focusedKey, setFocusedKey] = useState(null);
  const [tradesOpen, setTradesOpen] = useState({});
  const [dragJobId, setDragJobId] = useState(null);
  const [dragOverWeek, setDragOverWeek] = useState(null);
  const containerRef = useRef(null);
  const selSet = selectedIds || new Set();

  const flat = useMemo(() => {
    const list = [];
    territories.forEach(terr => {
      const tk = `s:${terr.name}`;
      list.push({ key: tk, type: 'territory', node: terr, parent: null });
      if (expanded.has(tk)) {
        terr.weeks.forEach(week => {
          const wk = `${tk}|w:${week.value}`;
          list.push({ key: wk, type: 'week', node: week, parent: tk });
          if (expanded.has(wk)) {
            week.jobs.forEach(job => {
              list.push({ key: job.quote.id, type: 'job', node: job, parent: wk });
              (job.childJobs || []).forEach(cj => list.push({ key: cj.quote.id, type: 'job', node: cj, parent: job.quote.id }));
            });
          }
        });
      }
    });
    return list;
  }, [territories, expanded]);

  useEffect(() => {
    if (flat.length === 0) { setFocusedKey(null); return; }
    setFocusedKey(prev => (prev && flat.some(n => n.key === prev) ? prev : flat[0].key));
  }, [flat]);

  useEffect(() => {
    if (!focusedKey || !containerRef.current) return;
    const el = containerRef.current.querySelector(`[data-tree-key="${CSS.escape(focusedKey)}"]`);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [focusedKey]);

  const focusBy = useCallback((dir) => {
    setFocusedKey(prev => {
      const idx = flat.findIndex(n => n.key === prev);
      if (idx === -1) return flat[0]?.key || null;
      return flat[Math.max(0, Math.min(flat.length - 1, idx + dir))]?.key || prev;
    });
  }, [flat]);

  const handleKeyDown = useCallback((e) => {
    if (flat.length === 0) return;
    const cur = flat.find(n => n.key === focusedKey);
    if (!cur) return;
    const isExpandable = cur.type !== 'job';
    const isExpanded = isExpandable && expanded.has(cur.key);
    if (e.key === 'ArrowDown') { e.preventDefault(); focusBy(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusBy(-1); }
    else if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (isExpandable && !isExpanded) toggleNode(cur.key);
      else if (isExpandable && isExpanded) focusBy(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (isExpandable && isExpanded) toggleNode(cur.key);
      else if (cur.parent) setFocusedKey(cur.parent);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (cur.type === 'job') onSelectJob(cur.node);
      else if (isExpandable) toggleNode(cur.key);
    }
  }, [flat, focusedKey, expanded, toggleNode, onSelectJob, focusBy]);

  if (territories.length === 0) {
    return <div className="text-center py-12 text-sm text-muted-foreground">No jobs match the current filters.</div>;
  }

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      role="tree"
      onKeyDown={handleKeyDown}
      className="space-y-0.5 outline-none focus-visible:ring-1 focus-visible:ring-ring rounded-md"
    >
      {territories.map(terr => {
        const terrKey = `s:${terr.name}`;
        const terrProgress = terr.counts.total ? Math.round(terr.counts.complete / terr.counts.total * 100) : 0;
        return (
          <div key={terr.name}>
            <NodeRow
              depth={0}
              icon={<MapPin className="w-3.5 h-3.5 text-muted-foreground" />}
              label={terr.name === 'unassigned' ? 'Unassigned Territory' : terr.name}
              counts={terr.counts}
              expanded={expanded.has(terrKey)}
              onToggle={() => toggleNode(terrKey)}
              focused={focusedKey === terrKey}
              rowKey={terrKey}
              progress={terrProgress}
              sticky
              accentColor={nodeAccent(terr.counts)}
              onBadgeClick={onBadgeDrilldown}
              drilldownKey={drilldownKey}
            />
            {expanded.has(terrKey) && terr.weeks.map(week => {
              const weekKey = `${terrKey}|w:${week.value}`;
              return (
                <div key={week.value}>
                  <NodeRow
                    depth={1}
                    icon={<Clock className="w-3.5 h-3.5 text-muted-foreground" />}
                    label={week.label}
                    counts={week.counts}
                    expanded={expanded.has(weekKey)}
                    onToggle={() => toggleNode(weekKey)}
                    focused={focusedKey === weekKey}
                    rowKey={weekKey}
                    progress={week.counts.total ? Math.round(week.counts.complete / week.counts.total * 100) : 0}
                    onBadgeClick={onBadgeDrilldown}
                    drilldownKey={drilldownKey}
                    droppable
                    isDragOver={dragOverWeek === week.value}
                    onDragOver={(e) => { if (dragJobId) { e.preventDefault(); setDragOverWeek(week.value); } }}
                    onDragLeave={() => setDragOverWeek(prev => prev === week.value ? null : prev)}
                    onDrop={(e) => {
                      e.preventDefault();
                      const id = e.dataTransfer.getData('text/plain') || dragJobId;
                      setDragOverWeek(null); setDragJobId(null);
                      if (id && onReassignWeek) onReassignWeek(id, week.value);
                    }}
                  />
                  {expanded.has(weekKey) && week.jobs.map(job => {
                    const isDraggable = !!onReassignWeek && !job.addOnType;
                    return (
                    <div key={job.quote.id}>
                       <SelectableJobRow
                         job={job}
                         depth={2}
                         selected={selectedJobId === job.quote.id}
                         onSelect={onSelectJob}
                         focused={focusedKey === job.quote.id}
                         rowKey={job.quote.id}
                         checked={selSet.has(job.quote.id)}
                         onToggleSelect={onToggleSelect}
                         draggable={isDraggable}
                         onDragStart={(e) => { setDragJobId(job.quote.id); e.dataTransfer.setData('text/plain', job.quote.id); e.dataTransfer.effectAllowed = 'move'; }}
                         pmOptions={pmOptions}
                         onSetStartDate={onSetStartDate}
                         onSendScopes={onSendScopes}
                         onMarkScheduled={onMarkScheduled}
                         onAssignPM={onAssignPM}
                       />
                      <TradesToggle
                        quote={job.quote}
                        depth={2}
                        open={!!tradesOpen[job.quote.id]}
                        onToggle={() => setTradesOpen(s => ({ ...s, [job.quote.id]: !s[job.quote.id] }))}
                      />
                      {tradesOpen[job.quote.id] && (
                        <div style={{ paddingLeft: `${2 * 16 + 30}px` }} className="pb-1.5">
                          <JobTradeInlineSchedule quote={job.quote} />
                        </div>
                      )}
                      {(job.childJobs || []).map(cj => (
                        <div key={cj.quote.id}>
                          <SelectableJobRow
                             job={cj}
                             depth={3}
                             selected={selectedJobId === cj.quote.id}
                             onSelect={onSelectJob}
                             focused={focusedKey === cj.quote.id}
                             rowKey={cj.quote.id}
                             checked={selSet.has(cj.quote.id)}
                             onToggleSelect={onToggleSelect}
                             pmOptions={pmOptions}
                             onSetStartDate={onSetStartDate}
                             onSendScopes={onSendScopes}
                             onMarkScheduled={onMarkScheduled}
                             onAssignPM={onAssignPM}
                           />
                          <TradesToggle
                            quote={cj.quote}
                            depth={3}
                            open={!!tradesOpen[cj.quote.id]}
                            onToggle={() => setTradesOpen(s => ({ ...s, [cj.quote.id]: !s[cj.quote.id] }))}
                          />
                          {tradesOpen[cj.quote.id] && (
                            <div style={{ paddingLeft: `${3 * 16 + 30}px` }} className="pb-1.5">
                              <JobTradeInlineSchedule quote={cj.quote} />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}