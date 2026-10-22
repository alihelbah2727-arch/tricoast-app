import React from 'react';
import { BUG_STATUS_STYLE, PRIORITY_STYLE, RESULT_STYLE, SEVERITY_STYLE, TEST_STATUS_STYLE } from '@/lib/qaConfig';

const TONE = {
  default: 'bg-card',
  good: 'bg-emerald-50 border-emerald-200',
  warn: 'bg-amber-50 border-amber-200',
  bad: 'bg-red-50 border-red-200',
  info: 'bg-sky-50 border-sky-200',
  muted: 'bg-muted/40',
};

export function MetricCard({ label, value, hint, tone = 'default', icon: Icon }) {
  return (
    <div className={`rounded-xl border border-border p-3 sm:p-4 ${TONE[tone] || TONE.default}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground leading-tight">{label}</p>
        {Icon ? <Icon className="w-4 h-4 text-muted-foreground shrink-0" /> : null}
      </div>
      <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function Tag({ label, className }) {
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${className}`}>
      {label}
    </span>
  );
}

export function BugStatusBadge({ status }) {
  return <Tag label={status || 'Open'} className={BUG_STATUS_STYLE[status] || 'bg-slate-100 text-slate-600'} />;
}

export function TestStatusBadge({ status }) {
  return <Tag label={status || 'Draft'} className={TEST_STATUS_STYLE[status] || 'bg-slate-100 text-slate-600'} />;
}

export function SeverityBadge({ severity }) {
  return <Tag label={severity || 'Medium'} className={SEVERITY_STYLE[severity] || 'bg-slate-100 text-slate-600'} />;
}

export function PriorityBadge({ priority }) {
  return <Tag label={priority || 'Medium'} className={PRIORITY_STYLE[priority] || 'bg-slate-100 text-slate-600'} />;
}

export function ResultBadge({ result }) {
  return <Tag label={result || '—'} className={RESULT_STYLE[result] || 'bg-slate-100 text-slate-600'} />;
}

export function EnvironmentBadge({ environment }) {
  const isProduction = environment === 'Production';
  return (
    <Tag
      label={environment || 'Staging'}
      className={isProduction ? 'bg-purple-100 text-purple-700' : 'bg-sky-100 text-sky-700'}
    />
  );
}

export function EmptyState({ icon: Icon, title, description }) {
  return (
    <div className="rounded-xl border border-dashed border-border p-8 text-center">
      {Icon ? <Icon className="w-7 h-7 mx-auto text-muted-foreground" /> : null}
      <p className="mt-2 text-sm font-medium text-foreground">{title}</p>
      {description ? <p className="mt-1 text-xs text-muted-foreground">{description}</p> : null}
    </div>
  );
}