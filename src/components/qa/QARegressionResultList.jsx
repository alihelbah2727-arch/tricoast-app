import React from 'react';
import { Loader2, PlayCircle, GitCommit, ExternalLink } from 'lucide-react';
import { ResultBadge, EmptyState } from '@/components/qa/QAMetric';
import { formatDuration } from '@/lib/qaConfig';

/**
 * One automated regression result list (Playwright or Vitest). Each row shows
 * the test name, status, duration, suite, the commit it ran on and a deep link
 * to the GitHub Actions run, plus the first line of any failure.
 */
export default function QARegressionResultList({ title, rows, loading, total, emptyDescription }) {
  return (
    <div className="rounded-xl border border-border">
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <span className="text-xs text-muted-foreground">{total ? `${total} tests` : ''}</span>
      </div>
      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
        </div>
      ) : rows.length === 0 ? (
        <div className="p-4">
          <EmptyState icon={PlayCircle} title="No results yet" description={emptyDescription || 'No run imported yet.'} />
        </div>
      ) : (
        <div className="max-h-[420px] divide-y divide-border overflow-y-auto">
          {rows.map((row) => (
            <div key={row.id} className="space-y-1 px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="min-w-0 flex-1 truncate text-sm text-foreground" title={row.test_name}>{row.test_name}</span>
                <ResultBadge result={row.status} />
                <span className="text-xs tabular-nums text-muted-foreground">{formatDuration(row.duration_ms)}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {row.suite_name ? <span className="truncate" title={row.spec_file}>{row.suite_name}</span> : null}
                {row.commit_short ? (
                  <span className="inline-flex items-center gap-1">
                    <GitCommit className="h-3 w-3" />
                    {row.commit_short}
                  </span>
                ) : null}
                {row.workflow_run_url ? (
                  <a
                    href={row.workflow_run_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-primary hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Run {row.workflow_run_number || ''}
                  </a>
                ) : null}
              </div>
              {row.error_message ? (
                <p className="truncate text-xs text-red-600" title={row.error_message}>
                  {row.error_message}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}