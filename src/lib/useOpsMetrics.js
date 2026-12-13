// New UI: loads what the "needs attention" figures are worked out from (lib/opsMetrics.js)
// and returns them for the signed-in person's role. One set of reads, shared by the dashboard
// block, the Metrics page and the AI briefing, kept for 5 minutes.
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useKpiSoldQuotes } from '@/lib/useKpiQuotes';
import { fetchCompleteRecords } from '@/lib/kpiFetch';
import { lateLeads, jobTiming, quoteFigures, moneyFigures, LATE_LEAD_DAYS, QUOTE_WAITING_DAYS } from '@/lib/opsMetrics';

const FIVE_MIN = 5 * 60 * 1000;

/** Which groups of figures a role gets. */
export function opsGroupsFor(role) {
  return {
    leads: ['admin', 'sales_manager', 'data_admin', 'user'].includes(role),
    quotes: ['admin', 'sales_manager', 'user'].includes(role),
    jobs: ['admin', 'scheduling', 'operations_manager'].includes(role),
    money: ['admin', 'finance', 'contract_admin'].includes(role),
  };
}

export function useOpsMetrics(user) {
  const role = user?.role;
  const groups = useMemo(() => opsGroupsFor(role), [role]);
  const isRep = role === 'user';
  const regions = role === 'sales_manager' ? (user?.managed_regions || []) : [];
  const on = !!user;

  const sold = useKpiSoldQuotes({ enabled: on && (groups.jobs || groups.money) });
  const leadsQ = useQuery({
    queryKey: ['ops-new-leads', isRep ? user?.email : 'all'],
    queryFn: async () => {
      const [leads, activities] = await Promise.all([
        fetchCompleteRecords('Lead', { status: 'New', ...(isRep ? { assigned_to_email: user.email } : {}) }),
        fetchCompleteRecords('LeadActivity', {}),
      ]);
      return { leads, activities };
    },
    enabled: on && groups.leads, staleTime: FIVE_MIN,
  });
  const quotesQ = useQuery({
    queryKey: ['ops-open-quotes', isRep ? user?.email : 'all'],
    queryFn: () => fetchCompleteRecords('Quote', { status: { $in: ['New', 'Pending', 'Sent'] }, is_deleted: { $ne: true }, ...(isRep ? { sales_rep_email: user.email } : {}) }),
    enabled: on && groups.quotes, staleTime: FIVE_MIN,
  });
  const jobsQ = useQuery({
    queryKey: ['ops-job-timing'],
    queryFn: async () => {
      const [tasks, alerts, issues] = await Promise.all([
        fetchCompleteRecords('ScheduleTask', {}),
        base44.entities.ScheduleRescheduleAlert.list('-created_date', 500),
        base44.entities.JobIssue.filter({ status: { $ne: 'Resolved' } }, '-created_date', 500),
      ]);
      return { tasks, alerts, issues };
    },
    enabled: on && groups.jobs, staleTime: FIVE_MIN,
  });
  const reportsQ = useQuery({
    queryKey: ['ops-payment-records'],
    queryFn: () => fetchCompleteRecords('QuoteReport', {}),
    enabled: on && groups.money, staleTime: FIVE_MIN,
  });

  const inRegion = (items) => (regions.length ? items.filter((i) => regions.includes(i.region)) : items);
  const regionKey = regions.join('|');
  const soldQuotes = sold.soldQuotes;

  const data = useMemo(() => {
    const out = { groups };
    if (groups.leads && leadsQ.data) out.leads = lateLeads(inRegion(leadsQ.data.leads), leadsQ.data.activities);
    if (groups.quotes && quotesQ.data) out.quotes = quoteFigures(inRegion(quotesQ.data));
    if (groups.jobs && jobsQ.data && soldQuotes) out.jobs = jobTiming(soldQuotes, jobsQ.data.tasks, jobsQ.data.alerts, jobsQ.data.issues);
    if (groups.money && reportsQ.data && soldQuotes) out.money = moneyFigures(soldQuotes, reportsQ.data);
    return out;
  }, [groups, leadsQ.data, quotesQ.data, jobsQ.data, reportsQ.data, soldQuotes, regionKey]);

  const loading = (groups.leads && leadsQ.isLoading) || (groups.quotes && quotesQ.isLoading) || (groups.jobs && (jobsQ.isLoading || sold.isLoading)) || (groups.money && (reportsQ.isLoading || sold.isLoading));
  const failed = [leadsQ, quotesQ, jobsQ, reportsQ].some((q) => q.isError);
  return { ...data, loading, failed, any: groups.leads || groups.quotes || groups.jobs || groups.money };
}

/** The same figures as plain lines, for the AI briefing (it only puts them into words). */
export function opsBriefingLines(m, money = (v) => String(v)) {
  const lines = [];
  if (m.leads) lines.push(`- Late leads (still New after ${LATE_LEAD_DAYS} days, nothing logged): ${m.leads.count}${m.leads.count ? `, longest waiting ${m.leads.oldest} days` : ''}`);
  if (m.quotes) lines.push(`- Open quotes: ${m.quotes.open} worth ${money(m.quotes.openValue)}; sent to the customer more than ${QUOTE_WAITING_DAYS} days ago with no answer: ${m.quotes.waiting.length}`);
  if (m.jobs) {
    lines.push(`- Jobs past their start date with no work started: ${m.jobs.pastStart.length}`);
    lines.push(`- Delayed jobs: ${m.jobs.delayed.length}; open job issues: ${m.jobs.openIssues}; reschedules in the last 30 days: ${m.jobs.reschedules}`);
    if (m.jobs.finishes.length) lines.push(`- Finished jobs: ${m.jobs.early} early, ${m.jobs.onTime} on time, ${m.jobs.late} late`);
  }
  if (m.money) {
    lines.push(`- Payments received but not verified yet: ${m.money.pay.toVerifyCount} worth ${money(m.money.pay.toVerify)}; verified so far: ${money(m.money.pay.verified)}; declined: ${m.money.pay.declined}`);
    lines.push(`- Commission: ${money(m.money.com.paid)} paid of ${money(m.money.com.total)}; ${m.money.com.jobsUnpaid} jobs with commission still owing (${money(m.money.com.unpaid)})`);
  }
  return lines.length ? ['', 'NEEDS ATTENTION (worked out from the records):', ...lines].join('\n') : '';
}
