import React from 'react';
import { CheckCircle2, XCircle, TriangleAlert } from 'lucide-react';

/**
 * The release-gating criteria exactly as the server evaluated them. A blocking
 * criterion that is not satisfied is what holds the release back, so it is
 * called out in red; an advisory line stays muted.
 */
export default function QAReleaseCriteriaList({ release }) {
  const criteria = release?.criteria || [];

  if (!criteria.length) {
    return (
      <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
        Not evaluated yet — re-evaluate to read the current criteria.
      </p>
    );
  }

  return (
    <div className="space-y-1.5">
      {criteria.map((row) => {
        const failing = row.blocking && !row.satisfied;
        const Icon = row.satisfied ? CheckCircle2 : failing ? XCircle : TriangleAlert;
        const tone = row.satisfied ? 'text-emerald-600' : failing ? 'text-red-600' : 'text-amber-600';
        return (
          <div
            key={row.key}
            className={`flex items-start gap-2 rounded-lg border px-3 py-2 ${
              failing ? 'border-red-200 bg-red-50' : row.satisfied ? 'border-border bg-card' : 'border-amber-200 bg-amber-50'
            }`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone}`} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground">
                {row.label}
                {!row.blocking ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">(advisory)</span> : null}
              </p>
              <p className="text-xs text-muted-foreground">{row.detail}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}