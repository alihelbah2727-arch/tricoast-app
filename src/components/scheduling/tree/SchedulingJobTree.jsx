import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { ChevronRight, ChevronDown, MapPin } from 'lucide-react';
import {
  getProjectStage, getTerritory, getJobStartDate, hasSchedulingConflict, hasUnassignedTrades,
} from '@/lib/schedulingCascade';

// Display order + dot colour per scheduling stage. 'On Hold' (no start dates)
// is labelled "Unscheduled" to match the scheduling tree's vocabulary.
const STAGE_ORDER = ['On Hold', 'Tentative', 'Confirmed', 'Scheduled', 'In Progress', 'Completed', 'Cancelled'];
const STAGE_LABEL = { 'On Hold': 'Unscheduled' };

const DOT_CLASS = {
  'On Hold': 'bg-slate-400',
  Tentative: 'bg-amber-400',
  Confirmed: 'bg-emerald-500',
  Scheduled: 'bg-teal-500',
  'In Progress': 'bg-blue-500',
  Completed: 'bg-emerald-600',
  Cancelled: 'bg-red-400',
};

function stageOf(q, completedSet) {
  return getProjectStage(q, completedSet);
}

function JobRow({ job, selected, onSelect, focused, rowKey }) {
  const stage = job.__stage;
  return (
    <button
      type="button"
      onClick={() => onSelect(job)}
      data-tree-key={rowKey}
      className={`w-full flex items-center gap-2.5 min-h-[44px] pl-12 pr-2.5 py-2 rounded-lg text-left transition-colors ${
        selected
          ? 'bg-primary/10 ring-1 ring-primary/30'
          : 'hover:bg-muted/50'
      } ${focused ? 'outline-none ring-2 ring-primary/60' : ''}`}
    >
      <span className={`w-2 h-2 rounded-full shrink-0 ${DOT_CLASS[stage] || 'bg-slate-400'}`} />
      <div className="flex-1 min-w-0">
        <div className="text-xs font-semibold text-foreground truncate leading-tight">{job.customer_name || 'Unnamed'}</div>
        <div className="text-[10px] text-muted-foreground font-mono truncate mt-0.5">{job.quote_number || '—'}</div>
      </div>
      {hasSchedulingConflict(job) && <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" title="Scheduling conflict" />}
    </button>
  );
}

export default function SchedulingJobTree({ jobs, completedSet, selectedJobId, onSelectJob, search, expandAllSignal = 0, collapseAllSignal = 0 }) {
  const [expanded, setExpanded] = useState(() => {
    try { return new Set(JSON.parse(sessionStorage.getItem('sched-tree-expanded') || '[]')); } catch { return new Set(); }
  });
  const [focusedKey, setFocusedKey] = useState(null);
  const containerRef = useRef(null);

  useEffect(() => { sessionStorage.setItem('sched-tree-expanded', JSON.stringify([...expanded])); }, [expanded]);

  // Group jobs by territory → stage
  const groups = useMemo(() => {
    const byTerr = {};
    jobs.forEach(q => {
      const terr = getTerritory(q);
      const stage = stageOf(q, completedSet);
      (byTerr[terr] = byTerr[terr] || {})[stage] = (byTerr[terr][stage] || []);
      byTerr[terr][stage].push({ ...q, __stage: stage });
    });
    return Object.keys(byTerr)
      .sort((a, b) => (a === 'unassigned') - (b === 'unassigned') || a.localeCompare(b))
      .map(terr => {
        const stageMap = byTerr[terr];
        const stages = STAGE_ORDER.filter(s => stageMap[s] && stageMap[s].length).map(s => ({
          name: s, label: STAGE_LABEL[s] || s, jobs: stageMap[s],
        }));
        return { territory: terr, stages, count: stages.reduce((n, s) => n + s.jobs.length, 0) };
      })
      .filter(g => g.stages.length > 0);
  }, [jobs, completedSet]);

  // Auto-expand territories/stages that contain matching jobs while searching
  useEffect(() => {
    if (!search) return;
    setExpanded(prev => {
      const n = new Set(prev);
      groups.forEach(g => {
        n.add(`t:${g.territory}`);
        g.stages.forEach(s => n.add(`t:${g.territory}|s:${s.name}`));
      });
      return n;
    });
  }, [search, groups]);

  // Expand-all / collapse-all signals from the hub toolbar
  useEffect(() => {
    if (expandAllSignal <= 0) return;
    const keys = [];
    groups.forEach(g => {
      keys.push(`t:${g.territory}`);
      g.stages.forEach(s => keys.push(`t:${g.territory}|s:${s.name}`));
    });
    setExpanded(new Set(keys));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandAllSignal]);

  useEffect(() => {
    if (collapseAllSignal <= 0) return;
    setExpanded(new Set());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapseAllSignal]);

  // Expand the first territory by default on first build
  useEffect(() => {
    if (expanded.size === 0 && groups.length > 0) {
      setExpanded(new Set(groups.slice(0, 1).map(g => `t:${g.territory}`)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups.length]);

  const toggle = useCallback((key) => {
    setExpanded(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });
  }, []);

  // Flat list for keyboard nav
  const flat = useMemo(() => {
    const list = [];
    groups.forEach(g => {
      const tk = `t:${g.territory}`;
      list.push({ key: tk, type: 'territory', node: g });
      if (expanded.has(tk)) {
        g.stages.forEach(s => {
          const sk = `${tk}|s:${s.name}`;
          list.push({ key: sk, type: 'stage', node: s, parent: tk });
          if (expanded.has(sk)) s.jobs.forEach(j => list.push({ key: j.id, type: 'job', node: j, parent: sk }));
        });
      }
    });
    return list;
  }, [groups, expanded]);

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
    const isExp = cur.type !== 'job';
    const isOpen = isExp && expanded.has(cur.key);
    if (e.key === 'ArrowDown') { e.preventDefault(); focusBy(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusBy(-1); }
    else if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (isExp && !isOpen) toggle(cur.key);
      else if (isExp && isOpen) focusBy(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (isExp && isOpen) toggle(cur.key);
      else if (cur.parent) setFocusedKey(cur.parent);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (cur.type === 'job') onSelectJob(cur.node);
      else toggle(cur.key);
    }
  }, [flat, focusedKey, expanded, toggle, onSelectJob, focusBy]);

  if (groups.length === 0) {
    return <div className="text-center py-12 text-sm text-muted-foreground">No jobs match the current filters.</div>;
  }

  return (
    <div ref={containerRef} tabIndex={0} role="tree" onKeyDown={handleKeyDown} className="outline-none focus-visible:ring-1 focus-visible:ring-ring rounded-md">
      {groups.map(g => {
        const tk = `t:${g.territory}`;
        const isOpen = expanded.has(tk);
        return (
          <div key={g.territory}>
            <div
              data-tree-key={tk}
              onClick={() => toggle(tk)}
              className={`flex items-center gap-1.5 px-2 py-2 cursor-pointer rounded-md text-xs font-bold uppercase tracking-wide text-muted-foreground hover:bg-muted/40 ${focusedKey === tk ? 'ring-2 ring-primary/60 rounded-md' : ''}`}
            >
              {isOpen ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
              <MapPin className="w-3.5 h-3.5 shrink-0 text-muted-foreground/70" />
              <span className="flex-1 truncate normal-case tracking-normal font-semibold text-foreground">
                {g.territory === 'unassigned' ? 'Unassigned Territory' : g.territory}
              </span>
              <span className="text-[10px] bg-muted text-muted-foreground rounded-full px-1.5 py-0.5 font-semibold">{g.count}</span>
            </div>
            {isOpen && g.stages.map(s => {
              const sk = `${tk}|s:${s.name}`;
              const sOpen = expanded.has(sk);
              return (
                <div key={s.name}>
                  <div
                    data-tree-key={sk}
                    onClick={() => toggle(sk)}
                    className={`flex items-center gap-1.5 pl-7 pr-2 py-1.5 cursor-pointer rounded-md text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80 hover:bg-muted/30 ${focusedKey === sk ? 'ring-2 ring-primary/60 rounded-md' : ''}`}
                  >
                    {sOpen ? <ChevronDown className="w-3 h-3 shrink-0" /> : <ChevronRight className="w-3 h-3 shrink-0" />}
                    <span className="flex-1">{s.label}</span>
                    <span className="text-[10px] bg-muted/70 text-muted-foreground rounded-full px-1.5 py-0.5">{s.jobs.length}</span>
                  </div>
                  {sOpen && s.jobs.map(job => (
                    <JobRow
                      key={job.id}
                      job={job}
                      selected={selectedJobId === job.id}
                      onSelect={onSelectJob}
                      focused={focusedKey === job.id}
                      rowKey={job.id}
                    />
                  ))}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}