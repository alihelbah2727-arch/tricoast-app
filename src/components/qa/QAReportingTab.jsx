import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { BarChart3, Bug, ClipboardCopy, Loader2, ShieldCheck, Users } from 'lucide-react';
import { OPEN_BUG_STATUSES, readinessVerdict } from '@/lib/qaConfig';
import { MetricCard, Tag, EmptyState } from '@/components/qa/QAMetric';
import { useQASettings } from '@/lib/useQASettings';

function periodSummary(trend, days) {
  const slice = (trend || []).slice(-days);
  const total = slice.reduce((sum, row) => sum + (row.count || 0), 0);
  const critical = slice.reduce((sum, row) => sum + (row.critical || 0), 0);
  return { total, critical, days };
}

async function loadReleaseStats(release) {
  const openQuery = { release, status: { $in: OPEN_BUG_STATUSES }, is_deleted: { $ne: true } };
  const testQuery = { release, archived: { $ne: true } };
  const [total, passed, failed, blocked, openCritical, openHigh, openBugs] = await Promise.all([
    base44.entities.QATestCase.count(testQuery),
    base44.entities.QATestCase.count({ ...testQuery, status: 'Passed' }),
    base44.entities.QATestCase.count({ ...testQuery, status: 'Failed' }),
    base44.entities.QATestCase.count({ ...testQuery, status: 'Blocked' }),
    base44.entities.QABug.count({ ...openQuery, severity: 'Critical' }),
    base44.entities.QABug.count({ ...openQuery, severity: 'High' }),
    base44.entities.QABug.count(openQuery),
  ]);
  const passRate = total ? Math.round((passed / total) * 1000) / 10 : 0;
  return { total, passed, failed, blocked, openCritical, openHigh, openBugs, passRate };
}

export default function QAReportingTab({ overview, loading }) {
  const qa = useQASettings();
  const [release, setRelease] = useState('');

  const activeRelease = release || qa.release;

  const { data: stats, isLoading } = useQuery({
    queryKey: ['qa-release-stats', activeRelease],
    queryFn: () => loadReleaseStats(activeRelease),
    enabled: !!activeRelease,
  });

  const trend = overview?.bug_trend || [];
  const week = useMemo(() => periodSummary(trend, 7), [trend]);
  const month = useMemo(() => periodSummary(trend, 30), [trend]);
  const today = trend.length ? trend[trend.length - 1] : { count: 0, critical: 0 };

  const verdict = stats
    ? readinessVerdict({
        passRate: stats.passRate,
        openCritical: stats.openCritical,
        openHigh: stats.openHigh,
        blocked: stats.blocked,
        failed: stats.failed,
      })
    : null;

  const summaryText = [
    `QA summary — release ${activeRelease}`,
    `Tests: ${stats?.total ?? 0} total, ${stats?.passed ?? 0} passed, ${stats?.failed ?? 0} failed, ${stats?.blocked ?? 0} blocked (${stats?.passRate ?? 0}% pass rate).`,
    `Bugs: ${overview?.bugs?.open ?? 0} open (${overview?.bugs?.critical ?? 0} critical, ${overview?.bugs?.high ?? 0} high), ${overview?.bugs?.ready_for_retest ?? 0} awaiting retest.`,
    `New bugs: ${today.count} today, ${week.total} in the last 7 days, ${month.total} in the last 30 days.`,
    `Automated: ${overview?.regression?.playwright?.passed ?? 0}/${overview?.regression?.playwright?.total ?? 0} Playwright · ${overview?.regression?.vitest?.passed ?? 0}/${overview?.regression?.vitest?.total ?? 0} Vitest passing. Manual: ${overview?.manual?.passed ?? 0}/${overview?.manual?.total ?? 0} runs passing.`,
    verdict ? `Release readiness: ${verdict.label} — ${verdict.reason}.` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      toast.success('Summary copied.');
    } catch (error) {
      toast.error('Could not copy — select the text and copy it manually.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="New bugs today" value={today.count ?? 0} hint={`${today.critical ?? 0} critical`} tone={today.critical ? 'bad' : 'default'} icon={Bug} />
        <MetricCard label="New bugs this week" value={week.total} hint="Last 7 days" icon={BarChart3} />
        <MetricCard label="New bugs this month" value={month.total} hint="Last 30 days" icon={BarChart3} />
        <MetricCard
          label="Testers active"
          value={(overview?.tester_activity || []).filter((row) => row.test_runs > 0).length}
          hint={`${overview?.manual?.total ?? 0} runs recorded`}
          icon={Users}
        />
      </div>

      <div className="rounded-xl border border-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-foreground">Bug trend — last 30 days</p>
          <span className="text-xs text-muted-foreground">Bars show bugs reported per day</span>
        </div>
        <div className="mt-3 h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trend} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.3} />
              <XAxis dataKey="date" tickFormatter={(value) => String(value).slice(5)} fontSize={11} tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip labelFormatter={(value) => new Date(value).toDateString()} />
              <Bar dataKey="count" name="Bugs reported" fill="#f35f20" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-border">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
            <p className="text-sm font-semibold text-foreground">Release readiness</p>
            <Select value={activeRelease} onValueChange={setRelease}>
              <SelectTrigger className="h-8 w-[150px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {qa.releases.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="p-4">
            {isLoading ? (
              <div className="flex justify-center py-6"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
            ) : !stats || stats.total === 0 ? (
              <EmptyState icon={ShieldCheck} title="No test cases for this release" description="Add cases against this release in the Test Manager." />
            ) : (
              <div className="space-y-3">
                {verdict && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Tag label={verdict.label} className={verdict.tone} />
                    <span className="text-sm text-muted-foreground">{verdict.reason}</span>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2 text-sm">
                  {[
                    ['Cases', stats.total],
                    ['Passed', stats.passed],
                    ['Failed', stats.failed],
                    ['Blocked', stats.blocked],
                    ['Pass rate', `${stats.passRate}%`],
                    ['Open bugs', stats.openBugs],
                    ['Critical open', stats.openCritical],
                    ['High open', stats.openHigh],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2">
                      <span className="text-xs text-muted-foreground">{label}</span>
                      <span className="font-semibold tabular-nums text-foreground">{value}</span>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Readiness is judged only from QA records for this release — never from business data.
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-border">
          <div className="border-b border-border px-4 py-2.5">
            <p className="text-sm font-semibold text-foreground">Tester activity</p>
          </div>
          {(overview?.tester_activity || []).length === 0 ? (
            <div className="p-4"><EmptyState icon={Users} title="No activity yet" description="Activity appears as testers run cases and log bugs." /></div>
          ) : (
            <div className="divide-y divide-border">
              {(overview?.tester_activity || []).map((row) => (
                <div key={row.email || row.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                  <span className="min-w-0 flex-1 truncate text-foreground">{row.name || row.email}</span>
                  <span className="text-xs text-muted-foreground">{row.test_runs} runs</span>
                  <span className="text-xs text-emerald-700">{row.passed} passed</span>
                  <span className="text-xs text-red-700">{row.failed} failed</span>
                  <span className="text-xs text-muted-foreground">{row.bugs_reported} bugs</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-foreground">QA summary</p>
          <Button variant="outline" size="sm" onClick={copySummary}>
            <ClipboardCopy className="w-3.5 h-3.5 mr-1.5" /> Copy summary
          </Button>
        </div>
        <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-muted/40 p-3 text-xs leading-relaxed text-foreground">{summaryText}</pre>
        {loading ? <p className="mt-2 text-xs text-muted-foreground">Refreshing figures…</p> : null}
      </div>
    </div>
  );
}