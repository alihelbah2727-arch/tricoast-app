import React from 'react';
import { Activity, AlertTriangle, Ban, Bug, CheckCircle2, ClipboardCheck, GitBranch, RotateCcw, ShieldAlert, TrendingUp, XCircle } from 'lucide-react';
import { MetricCard, BugStatusBadge, SeverityBadge, EnvironmentBadge, EmptyState } from '@/components/qa/QAMetric';

function SummaryRow({ label, value, total }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums text-foreground">{value}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function QAOverviewTab({ overview, loading, onOpenBug }) {
  if (loading && !overview) {
    return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl border border-border bg-muted/40" />)}</div>;
  }

  const tests = overview?.tests || {};
  const bugs = overview?.bugs || {};
  const regression = overview?.regression || {};
  const manual = overview?.manual || {};
  const openList = overview?.open_bug_list || [];

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Total tests" value={tests.total ?? 0} hint={`${tests.ready ?? 0} ready · ${tests.draft ?? 0} draft`} icon={ClipboardCheck} />
        <MetricCard label="Passed" value={tests.passed ?? 0} tone="good" icon={CheckCircle2} hint={`${tests.pass_rate ?? 0}% pass rate`} />
        <MetricCard label="Failed" value={tests.failed ?? 0} tone={tests.failed ? 'bad' : 'default'} icon={XCircle} />
        <MetricCard label="Blocked" value={tests.blocked ?? 0} tone={tests.blocked ? 'warn' : 'default'} icon={Ban} />
        <MetricCard label="Open bugs" value={bugs.open ?? 0} tone={bugs.open ? 'warn' : 'good'} icon={Bug} hint={`${bugs.total ?? 0} logged all time`} />
        <MetricCard label="Critical bugs" value={bugs.critical ?? 0} tone={bugs.critical ? 'bad' : 'good'} icon={ShieldAlert} hint={`${bugs.high ?? 0} high`} />
        <MetricCard label="Pass rate" value={`${tests.pass_rate ?? 0}%`} tone={(tests.pass_rate ?? 0) >= 90 ? 'good' : 'warn'} icon={TrendingUp} />
        <MetricCard
          label="Ready for retest"
          value={bugs.ready_for_retest ?? 0}
          tone={bugs.ready_for_retest ? 'info' : 'default'}
          icon={Activity}
          hint="Fixes awaiting a tester"
        />
        <MetricCard label="New regressions" value={bugs.new_regressions ?? 0} tone={bugs.new_regressions ? 'bad' : 'good'} icon={Bug} hint="Auto-filed from failed CI" />
        <MetricCard label="Reopened bugs" value={bugs.reopened ?? 0} tone={bugs.reopened ? 'warn' : 'good'} icon={RotateCcw} hint="Recurred after resolve" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-border p-4">
          <p className="text-sm font-semibold text-foreground">Automated vs manual</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Latest regression run beside manual testing.</p>
          <div className="mt-3 space-y-3">
            <SummaryRow label="Playwright" value={regression.playwright?.passed ?? 0} total={regression.playwright?.total ?? 0} />
            <p className="-mt-2 text-xs text-muted-foreground">
              {regression.playwright?.total
                ? `${regression.playwright.passed}/${regression.playwright.total} passed · ${regression.playwright.pass_rate}% · ${regression.playwright.failed} failed`
                : 'No Playwright results imported yet'}
            </p>
            <SummaryRow label="Vitest" value={regression.vitest?.passed ?? 0} total={regression.vitest?.total ?? 0} />
            <p className="-mt-2 text-xs text-muted-foreground">
              {regression.vitest?.total
                ? `${regression.vitest.passed}/${regression.vitest.total} passed · ${regression.vitest.pass_rate}% · ${regression.vitest.failed} failed`
                : 'No Vitest results imported yet'}
            </p>
            <SummaryRow label="Manual runs (recent)" value={manual.passed ?? 0} total={manual.total ?? 0} />
            <p className="-mt-2 text-xs text-muted-foreground">
              {manual.total ? `${manual.passed}/${manual.total} passed · ${manual.pass_rate}% · ${manual.failed} failed` : 'No manual runs recorded yet'}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-border p-4">
          <p className="text-sm font-semibold text-foreground">Where bugs are showing up</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Open bugs split by environment and severity.</p>
          <div className="mt-3 space-y-3">
            <div className="flex items-center justify-between rounded-lg bg-sky-50 px-3 py-2 text-sm">
              <span className="text-sky-900">Staging</span>
              <span className="font-semibold tabular-nums text-sky-900">{bugs.staging ?? 0}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-purple-50 px-3 py-2 text-sm">
              <span className="text-purple-900">Production</span>
              <span className="font-semibold tabular-nums text-purple-900">{bugs.production ?? 0}</span>
            </div>
            <SummaryRow label="Critical" value={bugs.critical ?? 0} total={bugs.critical + (bugs.high || 0) + (bugs.medium || 0) + (bugs.low || 0)} />
            <SummaryRow label="High" value={bugs.high ?? 0} total={bugs.critical + (bugs.high || 0) + (bugs.medium || 0) + (bugs.low || 0)} />
            <SummaryRow label="Medium" value={bugs.medium ?? 0} total={bugs.critical + (bugs.high || 0) + (bugs.medium || 0) + (bugs.low || 0)} />
            <SummaryRow label="Low" value={bugs.low ?? 0} total={bugs.critical + (bugs.high || 0) + (bugs.medium || 0) + (bugs.low || 0)} />
          </div>
        </div>

        <div className="rounded-xl border border-border p-4">
          <p className="text-sm font-semibold text-foreground">Bug lifecycle</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Current standing of every logged bug.</p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
            {[
              ['Triaged', bugs.triaged],
              ['In progress', bugs.in_progress],
              ['Ready for retest', bugs.ready_for_retest],
              ['Reopened', bugs.reopened],
              ['Resolved', bugs.resolved],
              ['Closed', bugs.closed],
              ['Blocked', bugs.blocked],
              ['Reopened ever', bugs.reopened_ever],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-muted/40 px-3 py-2">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="text-lg font-semibold tabular-nums text-foreground">{value ?? 0}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {Array.isArray(overview?.regression_by_commit) && overview.regression_by_commit.length > 0 && (
        <div>
          <div className="mb-2 flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-muted-foreground" />
            <p className="text-sm font-semibold text-foreground">Regression history by commit</p>
          </div>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Release</th>
                  <th className="px-3 py-2 text-left font-medium">Commit</th>
                  <th className="px-3 py-2 text-left font-medium">Playwright</th>
                  <th className="px-3 py-2 text-left font-medium">Vitest</th>
                  <th className="px-3 py-2 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {overview.regression_by_commit.map((rel) => (
                  <tr key={rel.id}>
                    <td className="px-3 py-2 text-foreground">{rel.version || '—'}</td>
                    <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{rel.commit_short || '—'}</td>
                    <td className="px-3 py-2 tabular-nums text-foreground">{rel.playwright?.total ? `${rel.playwright.passed}/${rel.playwright.total}` : '—'}</td>
                    <td className="px-3 py-2 tabular-nums text-foreground">{rel.vitest?.total ? `${rel.vitest.passed}/${rel.vitest.total}` : '—'}</td>
                    <td className="px-3 py-2"><BugStatusBadge status={rel.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div>
        <div className="mb-2 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600" />
          <p className="text-sm font-semibold text-foreground">Open bugs needing attention</p>
        </div>
        {openList.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="Nothing open" description="Every logged bug is resolved or closed." />
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {openList.map((bug) => (
              <button
                key={bug.id}
                onClick={() => onOpenBug?.(bug.id)}
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5 text-left transition-colors hover:bg-muted/40 sm:px-4"
              >
                <span className="font-mono text-xs text-muted-foreground">{bug.bug_id || 'BUG'}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-foreground">{bug.title}</span>
                <SeverityBadge severity={bug.severity} />
                <BugStatusBadge status={bug.status} />
                <EnvironmentBadge environment={bug.environment} />
                <span className="hidden text-xs text-muted-foreground sm:inline">{bug.module}</span>
                {bug.last_failure_workflow_run_url ? (
                  <a
                    href={bug.last_failure_workflow_run_url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="hidden text-xs font-medium text-primary hover:underline sm:inline"
                  >
                    CI run ↗
                  </a>
                ) : null}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}