import React from 'react';
import { CheckCircle2, Clock, GitCommit, XCircle } from 'lucide-react';

const FIELDS = [
  ['Cases', 'test_total'],
  ['Pass rate', 'pass_rate'],
  ['Critical passed', 'critical_passed'],
  ['Open Critical', 'open_critical'],
  ['Open High', 'open_high'],
  ['Waived High', 'open_high_waived'],
  ['Playwright', 'regression_passed'],
  ['Vitest', 'vitest_passed'],
  ['Flows retested', 'workflows_retested'],
  ['Data integrity', 'integrity_open'],
];

function valueFor(counts, key) {
  const value = counts ? counts[key] : 0;
  if (key === 'pass_rate') return (value ?? 0) + '%';
  if (key === 'critical_passed') return (value ?? 0) + '/' + (counts?.critical_total ?? 0);
  if (key === 'regression_passed') return (value ?? 0) + '/' + (counts?.regression_total ?? 0);
  if (key === 'vitest_passed') return (value ?? 0) + '/' + (counts?.vitest_total ?? 0);
  if (key === 'workflows_retested') return (value ?? 0) + '/' + (counts?.workflows_total ?? 0);
  return String(value ?? 0);
}

/** The evidence behind the criteria, so nobody has to trust the verdict blindly. */
export default function QAReleaseEvidence({ release }) {
  const counts = release?.counts || {};
  const regRunAt = counts.regression_run_at ? new Date(counts.regression_run_at).toLocaleDateString() : '';
  const vitestRunAt = counts.vitest_run_at ? new Date(counts.vitest_run_at).toLocaleDateString() : '';

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-3">
        {FIELDS.map(([label, key]) => (
          <div key={key} className="rounded-lg bg-muted/40 px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
            <p className="text-sm font-bold tabular-nums text-foreground">{valueFor(counts, key)}</p>
          </div>
        ))}
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <GitCommit className="h-3.5 w-3.5" />
          {release.commit_short ? 'Commit ' + release.commit_short : 'No commit linked'}
          {release.commit_date ? ' · ' + new Date(release.commit_date).toLocaleDateString() : ''}
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3.5 w-3.5" />
          Evaluated {release.evaluated_at ? new Date(release.evaluated_at).toLocaleString() : 'never'}
        </span>
        {regRunAt ? <span>Playwright run {regRunAt}</span> : null}
        {vitestRunAt ? <span>Vitest run {vitestRunAt}</span> : null}
      </p>
      {(counts.not_passing_tests || []).length > 0 ? (
        <div className="rounded-lg border border-border px-3 py-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Not passing</p>
          <ul className="mt-1 space-y-0.5">
            {(counts.not_passing_tests || []).slice(0, 8).map((row) => (
              <li key={row.test_id + row.title} className="flex items-center gap-2 text-xs text-foreground">
                {row.result === 'Failed' ? <XCircle className="h-3.5 w-3.5 text-red-600" /> : <CheckCircle2 className="h-3.5 w-3.5 text-slate-400" />}
                <span className="font-mono text-muted-foreground">{row.test_id}</span>
                <span className="min-w-0 flex-1 truncate">{row.title}</span>
                <span className="text-muted-foreground">{row.result}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}