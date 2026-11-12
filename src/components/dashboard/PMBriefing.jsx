import React, { useMemo } from 'react';
import { useAuth } from '@/lib/AuthContext';
import DashboardAIBriefing from '@/components/dashboard/DashboardAIBriefing';
import { format, differenceInDays, addDays } from 'date-fns';

// Trade start dates are stored either as plain date strings or as
// { date, type } objects — normalise both to a real Date, or null when the
// stored value can't be read (so formatting never throws "Invalid time value").
const toDate = (raw) => {
  const s = raw && typeof raw === 'object' ? raw.date : raw;
  if (!s) return null;
  const d = new Date(typeof s === 'string' && !s.includes('T') ? s + 'T12:00:00' : s);
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * Builds a project-manager-specific context string from the dashboard data
 * and renders the shared AI briefing card. Kept separate from the page so the
 * LLM context logic stays testable and the page stays lean.
 */
export default function PMBriefing({ quotes = [], quoteReports = [], materialLineItems = [], roughMaterialLists = [] }) {
  const { user } = useAuth();

  const contextString = useMemo(() => {
    if (!user?.email) return '';
    const today = new Date();
    const todayLabel = today.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });

    // Jobs assigned to this PM (by email). Merged/Cancelled are informational only.
    const myJobs = quotes.filter(
      q => q.project_manager_email === user.email && q.is_active !== false
    );
    const activeSold = myJobs.filter(q => ['Sold', 'Sold Paid in Full'].includes(q.status));

    // Jobs without a start date — the most common PM scheduling gap
    const noStartDate = activeSold.filter(q => !q.job_start_date);

    // Scope changes flagged by sales for scheduling to action
    const scopeChangesPending = activeSold.filter(q => q.scope_change_for_scheduling);

    // Contractor acceptance not yet verified — required within 2 weeks of start
    const twoWeeksOut = addDays(today, 14);
    const contractorAcceptancePending = activeSold.filter(q => {
      const start = toDate(q.job_start_date);
      const imminent = start && start <= twoWeeksOut;
      return imminent && !q.contractor_acceptance_verified && !q.job_accepted_by_contractor;
    });

    // VOC reviews requested, awaiting the customer
    const vocRequested = activeSold.filter(q => q.voc_review_status === 'requested');

    // Rough material lists not yet generated for active sold jobs
    const roughListIds = new Set(roughMaterialLists.map(r => r.quote_id));
    const roughMaterialsMissing = activeSold.filter(q => !roughListIds.has(q.id));

    // Material line items for my jobs not yet received
    const myJobIds = new Set(activeSold.map(q => q.id));
    const materialsPending = materialLineItems.filter(
      m => myJobIds.has(m.quote_id) && !m.received_date && m.status !== 'Received'
    );

    // Renovation-type mix across my active sold jobs
    const byType = {};
    activeSold.forEach(q => { byType[q.renovation_type || 'Unknown'] = (byType[q.renovation_type || 'Unknown'] || 0) + 1; });
    const typeSummary = Object.entries(byType)
      .sort((a, b) => b[1] - a[1])
      .map(([t, n]) => `${t}: ${n}`)
      .join(', ');

    // Next upcoming trade start (earliest across my jobs without a confirmed job start)
    const upcoming = activeSold
      .flatMap(q => Object.values(q.trade_start_dates || {}).map(toDate))
      .filter(Boolean)
      .sort((a, b) => a - b)[0] || null;

    const lines = [`Date: ${todayLabel}`, `Role: project_manager`, `Project Manager: ${user.full_name || user.email}`, ''];
    lines.push('PROJECT MANAGER DASHBOARD');
    lines.push(`- Active sold jobs assigned to me: ${activeSold.length} (of ${myJobs.length} total assigned)`);
    if (typeSummary) lines.push(`- Renovation mix: ${typeSummary}`);
    lines.push(`- Jobs without a start date: ${noStartDate.length}`);
    lines.push(`- Scope changes pending (from sales): ${scopeChangesPending.length}`);
    lines.push(`- Contractor acceptance not verified (starting within 2 weeks): ${contractorAcceptancePending.length}`);
    lines.push(`- VOC reviews requested, awaiting customer: ${vocRequested.length}`);
    lines.push(`- Active sold jobs missing rough material lists: ${roughMaterialsMissing.length}`);
    lines.push(`- Material line items not yet received (my jobs): ${materialsPending.length}`);
    if (upcoming) {
      const days = differenceInDays(upcoming, today);
      lines.push(`- Nearest upcoming trade start: ${format(upcoming, 'MMM d')} (in ${days} day${days === 1 ? '' : 's'})`);
    }
    return lines.join('\n');
  }, [user, quotes, quoteReports, materialLineItems, roughMaterialLists]);

  if (!contextString) return null;
  return <DashboardAIBriefing role="project_manager" contextString={contextString} />;
}