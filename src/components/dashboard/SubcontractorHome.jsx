import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, HardHat, Loader2 } from 'lucide-react';
import SubcontractorHero from '@/components/dashboard/SubcontractorHero';
import SubcontractorBriefing from '@/components/dashboard/SubcontractorBriefing';
import SubcontractorUpcomingSchedule from '@/components/dashboard/SubcontractorUpcomingSchedule';
import useSubcontractorWork from '@/lib/useSubcontractorWork';

/**
 * The subcontractor's Dashboard — the welcome header, the AI briefing and the
 * upcoming / overdue task look-ahead. The job hub itself lives on My Jobs.
 */
export default function SubcontractorHome() {
  const {
    user,
    myQuotes,
    pendingAcceptance,
    upcomingTasks,
    overdueTasks,
    completedTasks,
    materialsPending,
    isLoading,
  } = useSubcontractorWork();

  const firstName = user?.full_name?.split(' ')[0] || 'there';

  return (
    <div className="-mx-4 -mt-4 pb-10 sm:-mx-6 sm:-mt-6 lg:-mx-8 lg:-mt-8">
      <SubcontractorHero name={firstName} />

      <div className="space-y-2.5 px-4 pt-8 sm:px-8 lg:px-12">
        <Link
          to="/my-jobs"
          className="group flex items-center justify-between gap-4 border border-[#e7dfd1] bg-[#fbf9f4] p-5 transition-all hover:border-[#17243a]/45 hover:shadow-[0_18px_36px_-26px_rgba(23,36,58,0.65)]"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center bg-[#17243a]">
              <HardHat className="h-5 w-5 text-[#f7f4ed]" />
            </span>
            <div>
              <p className="text-sm font-bold text-[#17243a]">My Jobs</p>
              <p className="text-xs text-[#5b6577]">Your job tree, scopes, materials and schedule.</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[#17243a]/40 transition-transform group-hover:translate-x-0.5" />
        </Link>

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