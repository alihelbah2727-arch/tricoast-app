import React from 'react';
import { Clock } from 'lucide-react';
import { EnvironmentBadge, ResultBadge } from '@/components/qa/QAMetric';
import SignedMedia from '@/components/qa/SignedMedia';

/** One recorded manual run: outcome, who ran it, and the tester's own words. */
export default function QAManualRunRow({ run }) {
  const when = run.executed_at ? new Date(run.executed_at).toLocaleString() : '';
  const attachments = run.attachments || [];

  return (
    <div className="space-y-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-mono text-xs text-muted-foreground">{run.test_id || 'TC'}</span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground" title={run.test_case_title}>
          {run.test_case_title}
        </span>
        <ResultBadge result={run.result} />
        <EnvironmentBadge environment={run.environment} />
        <span className="text-xs text-muted-foreground">{run.executed_by_name || run.executed_by_email}</span>
        <span className="text-xs text-muted-foreground">{when}</span>
        {run.duration_minutes ? (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="w-3 h-3" />
            {run.duration_minutes} min
          </span>
        ) : null}
      </div>

      {run.actual_result ? (
        <p className="whitespace-pre-wrap rounded-md bg-muted/40 px-2.5 py-1.5 text-xs text-foreground">
          <span className="font-semibold">Actual result: </span>
          {run.actual_result}
        </p>
      ) : null}

      {run.notes ? (
        <p className="whitespace-pre-wrap text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">Notes: </span>
          {run.notes}
        </p>
      ) : null}

      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {attachments.map((item) => (
            <SignedMedia
              key={item.file_uri}
              fileUri={item.file_uri}
              name={item.name}
              className="h-14 w-14 rounded-md border border-border"
            />
          ))}
        </div>
      )}
    </div>
  );
}