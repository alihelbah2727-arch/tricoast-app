import React from 'react';
import { ChevronRight, ChevronDown, Circle, AlertTriangle, Clock, FileClock, MapPin } from 'lucide-react';
import { readinessColor } from '@/lib/purchasingChecklist';

// Rolled-up summary badges for a tree node.
function Badges({ counts }) {
  return (
    <div className="flex items-center gap-1.5 flex-wrap justify-end">
      <span className="text-[10px] text-muted-foreground bg-muted/60 rounded px-1.5 py-0.5">{counts.total} jobs</span>
      {counts.requiringAction > 0 && (
        <span className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">{counts.requiringAction} action</span>
      )}
      {counts.overdueTasks > 0 && (
        <span className="text-[10px] text-red-700 bg-red-50 border border-red-200 rounded px-1.5 py-0.5">{counts.overdueTasks} overdue</span>
      )}
      {counts.pendingApprovals > 0 && (
        <span className="text-[10px] text-purple-700 bg-purple-50 border border-purple-200 rounded px-1.5 py-0.5">{counts.pendingApprovals} approvals</span>
      )}
      {counts.complete > 0 && (
        <span className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">{counts.complete} done</span>
      )}
    </div>
  );
}

function NodeRow({ depth, icon, label, sublabel, counts, expanded, onToggle, selected, onSelect, accent }) {
  const pad = { paddingLeft: `${depth * 16 + 10}px` };
  return (
    <div
      className={`flex items-center gap-2 py-1.5 pr-2 cursor-pointer rounded-md text-sm transition-colors ${selected ? 'bg-primary/10' : 'hover:bg-muted/40'}`}
      style={pad}
      onClick={onSelect || onToggle}
    >
      <button onClick={(e) => { e.stopPropagation(); onToggle(); }} className="shrink-0 p-0.5 text-muted-foreground hover:text-foreground">
        {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>
      {icon}
      <span className="font-medium truncate flex-1 min-w-0">{label}</span>
      {sublabel && <span className="text-[11px] text-muted-foreground truncate hidden sm:inline">{sublabel}</span>}
      <Badges counts={counts} />
    </div>
  );
}

function JobRow({ job, depth, selected, onSelect }) {
  const pad = { paddingLeft: `${depth * 16 + 10}px` };
  const c = readinessColor(job.readinessPct);
  const colorMap = { emerald: 'text-emerald-600', blue: 'text-blue-600', amber: 'text-amber-600', red: 'text-red-600' };
  const days = job.daysRemaining;
  const overdue = days !== null && days < 0;
  return (
    <div
      className={`flex items-center gap-2 py-1.5 pr-2 cursor-pointer rounded-md text-sm transition-colors ${selected ? 'bg-primary/15 border-l-2 border-primary' : 'hover:bg-muted/40'}`}
      style={pad}
      onClick={() => onSelect(job)}
    >
      <span className="w-5 shrink-0" />
      <div className={`w-2 h-2 rounded-full shrink-0 ${overdue ? 'bg-red-500' : job.readyForStart ? 'bg-emerald-500' : 'bg-amber-400'}`} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground shrink-0">{job.quote.quote_number || '—'}</span>
          <span className="font-medium truncate">{job.quote.customer_name}</span>
        </div>
        <div className="text-[11px] text-muted-foreground truncate">
          {job.quote.renovation_type}{job.quote.customer_address ? ` · ${job.quote.customer_address}` : ''}
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {job.exceptions > 0 && <AlertTriangle className="w-3.5 h-3.5 text-red-500" />}
        {job.pendingApprovals > 0 && <FileClock className="w-3.5 h-3.5 text-purple-500" />}
        {job.outstandingTaskCount > 0 && (
          <span className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-1 py-px">{job.outstandingTaskCount}</span>
        )}
        <span className={`text-xs font-bold ${colorMap[c]}`}>{job.readinessPct}%</span>
        {days !== null && (
          <span className={`text-[10px] ${overdue ? 'text-red-600 font-semibold' : 'text-muted-foreground'} hidden md:inline`}>
            {overdue ? `${Math.abs(days)}d late` : `${days}d`}
          </span>
        )}
      </div>
    </div>
  );
}

export default function PurchasingTree({ stages, expanded, toggleNode, selectedJobId, onSelectJob }) {
  if (stages.length === 0) {
    return <div className="text-center py-12 text-sm text-muted-foreground">No jobs match the current filters.</div>;
  }
  return (
    <div className="space-y-0.5">
      {stages.map(stage => {
        const stageKey = `s:${stage.name}`;
        return (
          <div key={stage.name}>
            <NodeRow
              depth={0}
              icon={<Circle className="w-3.5 h-3.5 text-muted-foreground" />}
              label={stage.name}
              counts={stage.counts}
              expanded={expanded.has(stageKey)}
              onToggle={() => toggleNode(stageKey)}
            />
            {expanded.has(stageKey) && stage.weeks.map(week => {
              const weekKey = `${stageKey}|w:${week.value}`;
              return (
                <div key={week.value}>
                  <NodeRow
                    depth={1}
                    icon={<Clock className="w-3.5 h-3.5 text-muted-foreground" />}
                    label={week.label}
                    counts={week.counts}
                    expanded={expanded.has(weekKey)}
                    onToggle={() => toggleNode(weekKey)}
                  />
                  {expanded.has(weekKey) && week.territories.map(terr => {
                    const terrKey = `${weekKey}|t:${terr.name}`;
                    return (
                      <div key={terr.name}>
                        <NodeRow
                          depth={2}
                          icon={<MapPin className="w-3.5 h-3.5 text-muted-foreground" />}
                          label={terr.name === 'unassigned' ? 'Unassigned Territory' : terr.name}
                          counts={terr.counts}
                          expanded={expanded.has(terrKey)}
                          onToggle={() => toggleNode(terrKey)}
                        />
                        {expanded.has(terrKey) && terr.jobs.map(job => (
                          <JobRow
                            key={job.quote.id}
                            job={job}
                            depth={3}
                            selected={selectedJobId === job.quote.id}
                            onSelect={onSelectJob}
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
      })}
    </div>
  );
}