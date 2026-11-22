import React from 'react';
import {
  CalendarClock, HardHat, AlertCircle, CheckCircle2, ShieldAlert,
} from 'lucide-react';
import SubcontractorKpiCard from '@/components/dashboard/SubcontractorKpiCard';

// KPI cards open the My Jobs hub already filtered to that job state.
const JOB_KPIS = [
  { key: 'upcoming', label: 'Upcoming Jobs', sub: 'Assigned, not started', icon: CalendarClock, color: 'bg-blue-100 text-blue-700' },
  { key: 'active', label: 'Active Jobs', sub: 'Accepted & in progress', icon: HardHat, color: 'bg-orange-100 text-orange-700' },
  { key: 'pending', label: 'Pending Acceptance', sub: 'Waiting on you', icon: AlertCircle, color: 'bg-amber-100 text-amber-700' },
  { key: 'completed', label: 'Completed Jobs', sub: 'All tasks completed', icon: CheckCircle2, color: 'bg-emerald-100 text-emerald-700' },
  { key: 'scopeChanged', label: 'Scope Changed', sub: 'AFS or after-sold notes', icon: ShieldAlert, color: 'bg-rose-100 text-rose-700' },
];

export default function SubcontractorKpiCards({ jobBuckets = {}, onSelect }) {
  return (
    <section>
      <div className="flex items-center gap-2 mb-4">
        <span className="h-4 w-1 rounded-full bg-gradient-to-b from-orange-400 to-emerald-400" />
        <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">My Jobs at a Glance</h2>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {JOB_KPIS.map(kpi => (
          <SubcontractorKpiCard
            key={kpi.key}
            label={kpi.label}
            value={jobBuckets[kpi.key]?.length ?? 0}
            sub={kpi.sub}
            icon={kpi.icon}
            color={kpi.color}
            onClick={() => onSelect?.(kpi.key)}
          />
        ))}
      </div>
    </section>
  );
}