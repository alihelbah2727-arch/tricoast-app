import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronUp, ExternalLink, GitBranch, Loader2, Pencil, RefreshCw, TriangleAlert } from 'lucide-react';
import { EnvironmentBadge, Tag } from '@/components/qa/QAMetric';
import QAReleaseCriteriaList from '@/components/qa/QAReleaseCriteriaList';
import QAReleaseEvidence from '@/components/qa/QAReleaseEvidence';
import QAReleaseApprovalPanel from '@/components/qa/QAReleaseApprovalPanel';
import QAReleaseWorkflowsPanel from '@/components/qa/QAReleaseWorkflowsPanel';
import QAReleaseActivity from '@/components/qa/QAReleaseActivity';
import QAReleaseDialog from '@/components/qa/QAReleaseDialog';
import { RELEASE_STATUS_STYLE, errorMessage } from '@/lib/releaseGate';

/** One release going through the gate: verdict, evidence, sign-off and history. */
export default function QAReleaseCard({ release, canApprove, canManage, onChanged }) {
  const [evaluating, setEvaluating] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [editing, setEditing] = useState(false);

  const reEvaluate = async () => {
    setEvaluating(true);
    try {
      const res = await base44.functions.invoke('evaluateReleaseGate', { release_id: release.id });
      const updated = res?.data?.releases?.[0] || null;
      onChanged?.(updated);
    } catch (error) {
      toast.error(errorMessage(error, 'Could not evaluate this release.'));
    } finally {
      setEvaluating(false);
    }
  };

  const blocking = release.blocking_reasons || [];
  const warnings = release.warnings || [];

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="font-mono text-sm font-semibold text-foreground">{release.version}</span>
        {release.build ? <Tag label={'build ' + release.build} className="bg-slate-100 text-slate-600" /> : null}
        <EnvironmentBadge environment={release.environment} />
        <Tag label={release.status || 'Blocked'} className={RELEASE_STATUS_STYLE[release.status] || 'bg-slate-100 text-slate-600'} />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={reEvaluate} disabled={evaluating}>
            {evaluating ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1 h-3.5 w-3.5" />}
            Re-evaluate
          </Button>
          {canManage ? (
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)} aria-label="Edit release">
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <GitBranch className="h-3.5 w-3.5" />
          {release.repo || 'repo'} · {release.branch || 'main'}
        </span>
        {release.commit_short ? (
          release.commit_url ? (
            <a className="inline-flex items-center gap-1 text-primary hover:underline" href={release.commit_url} target="_blank" rel="noreferrer">
              {release.commit_short}
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : (
            <span className="font-mono">{release.commit_short}</span>
          )
        ) : (
          <span>No commit linked yet</span>
        )}
        {release.commit_message ? <span className="min-w-0 truncate">{release.commit_message}</span> : null}
        {release.commit_author ? <span>{release.commit_author}</span> : null}
      </div>

      {blocking.length > 0 ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-red-800">Holding the release back</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-red-900">
            {blocking.map((reason) => <li key={reason}>{reason}</li>)}
          </ul>
        </div>
      ) : null}

      {blocking.length === 0 && warnings.length > 0 ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-900">
            <TriangleAlert className="h-3.5 w-3.5" /> Residual risk
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-amber-900">
            {warnings.map((warning) => <li key={warning}>{warning}</li>)}
          </ul>
        </div>
      ) : null}

      <QAReleaseApprovalPanel release={release} canApprove={canApprove} onChanged={onChanged} />

      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Release-gating criteria</p>
        <QAReleaseCriteriaList release={release} />
      </div>

      <QAReleaseEvidence release={release} />

      <QAReleaseWorkflowsPanel release={release} onChanged={onChanged} />

      <div>
        <Button size="sm" variant="ghost" onClick={() => setShowHistory((value) => !value)}>
          {showHistory ? <ChevronUp className="mr-1 h-3.5 w-3.5" /> : <ChevronDown className="mr-1 h-3.5 w-3.5" />}
          Audit trail ({(release.activity || []).length})
        </Button>
        {showHistory ? (
          <div className="mt-2 rounded-lg border border-border px-3 py-2">
            <QAReleaseActivity activity={release.activity} />
          </div>
        ) : null}
      </div>

      <QAReleaseDialog open={editing} onOpenChange={setEditing} release={release} onSaved={() => onChanged?.(null)} />
    </div>
  );
}