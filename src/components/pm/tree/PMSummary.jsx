import React from 'react';
import { HardHat, Hammer, Star, Zap, CalendarClock, CheckCircle2, RefreshCw } from 'lucide-react';

// PM-specific operational metrics at the top of the hub.
// Each metric filters the tree when clicked (via onMetric).
export default function PMSummary({ metrics, onMetric }) {
  const items = [
    { key: 'ongoing', label: 'Ongoing Jobs (P2 paid)', value: metrics.ongoing, icon: HardHat, tone: 'teal', filter: 'ongoing' },
    { key: 'rough_not_approved', label: 'Rough Materials Not Approved', value: metrics.roughNotApproved, icon: Hammer, tone: 'amber', filter: 'rough_not_approved' },
    { key: 'voc_not_sent', label: 'VOC Not Sent', value: metrics.vocNotSent, icon: Star, tone: 'purple', filter: 'voc_not_sent' },
    { key: 'eta_conflicts', label: 'ETA Conflicts', value: metrics.etaConflicts, icon: Zap, tone: 'red', filter: 'eta_conflicts' },
    { key: 'starting_this_week', label: 'Starting This Week', value: metrics.startingThisWeek, icon: CalendarClock, tone: 'blue', filter: 'starting_this_week' },
    { key: 'complete', label: 'Complete', value: metrics.complete, icon: CheckCircle2, tone: 'emerald', filter: 'complete' },
    { key: 'scope_changed', label: 'Scope Changed', value: metrics.scopeChanged, icon: RefreshCw, tone: 'orange', filter: 'scope_changed' },
  ];
  const toneClasses = {
    teal: 'bg-teal-50 text-teal-700 border-teal-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    purple: 'bg-purple-50 text-purple-700 border-purple-200',
    red: 'bg-red-50 text-red-700 border-red-200',
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    orange: 'bg-gradient-to-br from-amber-50 to-orange-50 text-amber-800 border-amber-300',
  };
  return (
    <div className="-mx-1 flex gap-2.5 overflow-x-auto px-1 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4 xl:grid-cols-7">
      {items.map(it => {
        const Icon = it.icon;
        const active = metrics.activeMetric === it.filter;
        return (
          <button
            key={it.key}
            onClick={() => onMetric(active ? null : it.filter)}
            className={`flex min-w-[150px] shrink-0 items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-all sm:min-w-0 sm:shrink ${toneClasses[it.tone]} ${active ? 'ring-2 ring-offset-1 ring-primary' : 'hover:shadow-sm'}`}
          >
            <Icon className="w-4 h-4 shrink-0 opacity-80" />
            <div className="min-w-0">
              <div className="text-xl font-bold leading-none">{it.value}</div>
              <div className="text-[11px] opacity-80 leading-tight mt-0.5 truncate">{it.label}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}