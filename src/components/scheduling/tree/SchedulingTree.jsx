import React from 'react';
import { ChevronRight, ChevronDown, Circle, AlertTriangle, HardHat, CheckCircle2, CalendarClock } from 'lucide-react';
import StatusPill from '@/components/StatusPill';
import { readinessBand } from '@/lib/schedulingReadiness';

// Compact badge cluster shown beside each tree level.
function Badges({ b, compact }) {
  const items = [
    b.total > 0 && { k: 'total', label: b.total, cls: 'bg-slate-100 text-slate-600', title: 'Total jobs' },
    b.needsAction > 0 && { k: 'act', label: b.needsAction, cls: 'bg-amber-100 text-amber-700', title: 'Jobs requiring action' },
    b.unassigned > 0 && { k: 'un', label: b.unassigned, cls: 'bg-orange-100 text-orange-700', title: 'Unassigned resources' },
    b.conflicts > 0 && { k: 'cf', label: b.conflicts, cls: 'bg-red-100 text-red-700', title: 'Scheduling conflicts' },
    b.overdue > 0 && { k: 'od', label: b.overdue, cls: 'bg-rose-100 text-rose-700', title: 'Overdue tasks' },
    b.ready > 0 && { k: 'rd', label: b.ready, cls: 'bg-emerald-100 text-emerald-700', title: 'Ready to start' },
  ].filter(Boolean);
  if (!items.length) return null;
  return (
    <div className={`flex items-center gap-1 ${compact ? '' : 'ml-1'}`}>
      {items.map(it => (
        <span key={it.k} title={it.title} className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold leading-none ${it.cls}`}>{it.label}</span>
      ))}
    </div>
  );
}

function JobRow({ node, selectedId, onSelect, metrics }) {
  const q = node.job;
  const m = metrics[q.id] || { pct: 0, band: readinessBand(0, false, false, false) };
  const isSelected = selectedId === q.id;
  return (
    <button
      onClick={() => onSelect(q)}
      className={`w-full flex items-center gap-2 pl-1 pr-2 py-1.5 rounded-md text-left transition-colors ${isSelected ? 'bg-primary/10 ring-1 ring-primary/30' : 'hover:bg-muted/50'}`}
    >
      {/* readiness ring */}
      <div className="relative w-7 h-7 shrink-0" title={`${m.pct}% ready · ${m.band.label}`}>
        <svg className="w-7 h-7 -rotate-90" viewBox="0 0 36 36">
          <circle cx="18" cy="18" r="15" fill="none" stroke="hsl(var(--muted))" strokeWidth="4" />
          <circle cx="18" cy="18" r="15" fill="none" className={m.band.ring} strokeWidth="4" strokeDasharray={`${m.pct * 0.942} 94.2`} />
        </svg>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-mono text-muted-foreground shrink-0">{q.quote_number}</span>
          <span className="text-xs font-semibold truncate">{q.customer_name}</span>
        </div>
        <div className="text-[11px] text-muted-foreground truncate">{q.renovation_type}{q.customer_address ? ` · ${q.customer_address}` : ''}</div>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {m.readyToStart && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" title="Ready to start" />}
        {m.conflicts > 0 && <AlertTriangle className="w-3.5 h-3.5 text-red-500" title={`${m.conflicts} conflict(s)`} />}
        {m.unassignedTrades && <HardHat className="w-3.5 h-3.5 text-orange-500" title="Unassigned trades" />}
        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${m.band.color}`}>{m.pct}%</span>
      </div>
    </button>
  );
}

function TreeNode({ node, expanded, onToggle, selectedId, onSelect, metrics, depth }) {
  const isOpen = expanded.has(node.key);
  const hasChildren = node.children?.length > 0;
  const pad = { paddingLeft: `${depth * 14 + 8}px` };

  if (node.type === 'job') return <JobRow node={node} selectedId={selectedId} onSelect={onSelect} metrics={metrics} />;

  return (
    <div>
      <button
        onClick={() => onToggle(node.key)}
        style={pad}
        className="w-full flex items-center gap-1.5 py-1.5 pr-2 rounded-md hover:bg-muted/40 transition-colors text-left"
      >
        {hasChildren ? (
          isOpen ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        ) : (
          <Circle className="w-3 h-3 text-muted-foreground/30 shrink-0" />
        )}
        <span className={`text-xs font-semibold truncate ${depth === 0 ? 'text-foreground' : 'text-muted-foreground'}`}>{node.label}</span>
        <Badges b={node.badges} />
      </button>
      {isOpen && hasChildren && (
        <div>
          {node.children.map(child => (
            <TreeNode key={child.key} node={child} expanded={expanded} onToggle={onToggle} selectedId={selectedId} onSelect={onSelect} metrics={metrics} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function SchedulingTree({ nodes, expanded, onToggle, selectedId, onSelect, metrics }) {
  if (!nodes.length) {
    return <div className="text-center py-10 text-sm text-muted-foreground">No jobs match the current filters.</div>;
  }
  return (
    <div className="space-y-0.5">
      {nodes.map(n => (
        <TreeNode key={n.key} node={n} expanded={expanded} onToggle={onToggle} selectedId={selectedId} onSelect={onSelect} metrics={metrics} depth={0} />
      ))}
    </div>
  );
}