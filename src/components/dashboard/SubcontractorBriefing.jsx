import React, { useMemo } from 'react';
import { useAuth } from '@/lib/AuthContext';
import DashboardAIBriefing from '@/components/dashboard/DashboardAIBriefing';
import { format, differenceInDays } from 'date-fns';
import { parseLocalDate } from '@/lib/dateUtils';

/**
 * Subcontractor-specific AI briefing. Builds a compact context string from the
 * subcontractor's assigned jobs, tasks, and material status, then renders the
 * shared briefing card. Kept separate so the page stays lean and the LLM
 * context logic is testable on its own.
 */
export default function SubcontractorBriefing({
  myQuotes = [],
  pendingAcceptance = [],
  upcomingTasks = [],
  overdueTasks = [],
  completedTasks = [],
  materialsPending = 0,
}) {
  const { user } = useAuth();

  const contextString = useMemo(() => {
    if (!user) return '';
    const today = new Date();
    const todayLabel = today.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });

    const lines = [`Date: ${todayLabel}`, `Role: subcontractor`, `Subcontractor: ${user.full_name || user.email}`, ''];
    lines.push('SUBCONTRACTOR DASHBOARD');
    lines.push(`- Active jobs assigned: ${myQuotes.length}`);
    lines.push(`- Jobs pending acceptance: ${pendingAcceptance.length}`);
    lines.push(`- Upcoming scheduled tasks: ${upcomingTasks.length}`);
    lines.push(`- Overdue tasks: ${overdueTasks.length}`);
    lines.push(`- Completed tasks: ${completedTasks.length}`);
    lines.push(`- Materials not yet received on site: ${materialsPending}`);

    // Next task — the most useful single item for "today's focus"
    if (upcomingTasks.length > 0) {
      const next = upcomingTasks[0];
      const nextStart = parseLocalDate(next.start_date);
      const days = nextStart ? differenceInDays(nextStart, today) : 0;
      lines.push(`- Next task: "${next.name}" (${next.trade || 'general trade'}) on ${nextStart ? format(nextStart, 'MMM d') : '—'} — in ${days} day${days === 1 ? '' : 's'}`);
    }

    // Customer / renovation mix across assigned jobs
    if (myQuotes.length > 0) {
      const byType = {};
      myQuotes.forEach(q => { byType[q.renovation_type || 'Unknown'] = (byType[q.renovation_type || 'Unknown'] || 0) + 1; });
      const typeSummary = Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t}: ${n}`).join(', ');
      if (typeSummary) lines.push(`- Renovation mix: ${typeSummary}`);
    }

    return lines.join('\n');
  }, [user, myQuotes, pendingAcceptance, upcomingTasks, overdueTasks, completedTasks, materialsPending]);

  if (!contextString) return null;
  return <DashboardAIBriefing role="subcontractor" contextString={contextString} />;
}