import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import SubcontractorHero from '@/components/dashboard/SubcontractorHero';
import SubcontractorBriefing from '@/components/dashboard/SubcontractorBriefing';
import SubcontractorUpcomingSchedule from '@/components/dashboard/SubcontractorUpcomingSchedule';
import SubcontractorKpiCards from '@/components/dashboard/SubcontractorKpiCards';
import useSubcontractorWork from '@/lib/useSubcontractorWork';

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
        <SubcontractorKpiCards
          jobBuckets={jobBuckets}
          onSelect={(key) => navigate(`/my-jobs?filter=${key}`)}
        />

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