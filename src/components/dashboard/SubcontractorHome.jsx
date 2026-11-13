import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarClock, HardHat, AlertCircle, CheckCircle2, ShieldAlert, Loader2,
} from 'lucide-react';
import SubcontractorHero from '@/components/dashboard/SubcontractorHero';
import SubcontractorKpiCard from '@/components/dashboard/SubcontractorKpiCard';
import SubcontractorBriefing from '@/components/dashboard/SubcontractorBriefing';
import SubcontractorUpcomingSchedule from '@/components/dashboard/SubcontractorUpcomingSchedule';
import useSubcontractorWork from '@/lib/useSubcontractorWork';

// KPI cards open the My Jobs hub already filtered to that job state.
const JOB_KPIS = [
  { key: 'upcoming', label: 'Upcoming Jobs', sub: 'Assigned, not started', icon: CalendarClock, color: 'bg-blue-100 text-blue-700' },
  { key: 'active', label: 'Active Jobs', sub: 'Accepted & in progress', icon: HardHat, color: 'bg-orange-100 text-orange-700' },
  { key: 'pending', label: 'Pending Acceptance', sub: 'Waiting on you', icon: AlertCircle, color: 'bg-amber-100 text-amber-700' },
  { key: 'completed', label: 'Completed Jobs', sub: 'All tasks completed', icon: CheckCircle2, color: 'bg-emerald-100 text-emerald-700' },
  { key: 'scopeChanged', label: 'Scope Changed', sub: 'AFS or after-sold notes', icon: ShieldAlert, color: 'bg-rose-100 text-rose-700' },
];

/**
 * The subcontractor's Dashboard — the welcome header, the job KPIs, the AI
 * briefing and the upcoming task look-ahead. A KPI card opens the My Jobs hub
 * filtered to that job state.
 */
export default function SubcontractorHome() {
  const navigate = useNavigate();
  const {
    user,
    myQuotes,
    pendingAcceptance,
    jobBuckets,
    upcomingTasks,
    overdueTasks,
    completedTasks,
    materialsPending,
    isLoading,
  } = useSubcontractorWork();

  const firstName = user?.full_name?.split(' ')[0] || 'there';

  return (
    <div className="-mx-4 -mt-4 pb-10 sm:-mx-6 sm:-mt-6 lg:-mx-8 lg:-mt-8">
      <SubcontractorHero
        name={firstName}
        jobCount={myQuotes.length - (jobBuckets.completed?.length || 0)}
        pendingCount={pendingAcceptance.length}
      />

      <div className="space-y-5 px-4 pt-8 sm:px-8 lg:px-12">
        {/* KPI cards — each one opens the job hub filtered to that state */}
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
                onClick={() => navigate(`/my-jobs?filter=${kpi.key}`)}
              />
            ))}
          </div>
        </section>

        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-[#17243a]/40" />
          </div>
        ) : (
          <>
            <SubcontractorBriefing
              myQuotes={myQuotes}
              pendingAcceptance={pendingAcceptance}
              upcomingTasks={upcomingTasks}
              overdueTasks={overdueTasks}
              completedTasks={completedTasks}
              materialsPending={materialsPending}
            />
            <SubcontractorUpcomingSchedule
              tasks={upcomingTasks}
              overdueTasks={overdueTasks}
              jobs={myQuotes}
            />
          </>
        )}
      </div>
    </div>
  );
}