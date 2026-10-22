import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { BadgeCheck, Loader2, ShieldAlert, ShieldCheck, ShieldX, Undo2 } from 'lucide-react';
import { Tag } from '@/components/qa/QAMetric';
import QAReleaseWaiveDialog from '@/components/qa/QAReleaseWaiveDialog';
import { errorMessage, formatDateTime } from '@/lib/releaseGate';

/**
 * The IT Manager sign-off on one release. Approval is tied to the linked commit
 * and is withdrawn automatically when the code moves, so this panel always shows
 * whether a valid approval stands right now.
 */
export default function QAReleaseApprovalPanel({ release, canApprove, onChanged }) {
  const [busy, setBusy] = useState('');
  const [waiving, setWaiving] = useState(false);

  const exceptions = release.exceptions || [];
  const blocked = release.status === 'Blocked';

  const decide = async (action, extra) => {
    setBusy(action);
    try {
      const res = await base44.functions.invoke('decideRelease', Object.assign({ action, release_id: release.id }, extra || {}));
      toast.success(
        action === 'approve' ? 'Release approved by the IT Manager.' : action === 'revoke' ? 'Approval withdrawn.' : 'Exception withdrawn.'
      );
      onChanged?.(res?.data?.release || null);
    } catch (error) {
      const data = error && error.response ? error.response.data : null;
      const reasons = data && Array.isArray(data.blocking_reasons) ? data.blocking_reasons : [];
      toast.error(reasons.length ? 'Not approvable yet — ' + reasons[0] : errorMessage(error, 'That decision could not be saved.'));
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="space-y-2">
      {release.approved ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
          <ShieldCheck className="h-4 w-4 text-emerald-700" />
          <span className="text-sm font-medium text-emerald-900">
            Approved by {release.approved_by_name || release.approved_by} on {formatDateTime(release.approved_at)}
          </span>
          <Tag label={'at commit ' + (release.approved_commit_sha || '').slice(0, 7)} className="bg-emerald-100 text-emerald-700" />
          {canApprove ? (
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => decide('revoke')} disabled={!!busy}>
              {busy === 'revoke' ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Undo2 className="mr-1 h-3.5 w-3.5" />}
              Withdraw
            </Button>
          ) : null}
        </div>
      ) : (
        <div
          className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 ${
            release.approval_invalidated_reason ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50'
          }`}
        >
          {release.approval_invalidated_reason ? <ShieldX className="h-4 w-4 text-red-700" /> : <ShieldAlert className="h-4 w-4 text-amber-700" />}
          <span className={`text-sm font-medium ${release.approval_invalidated_reason ? 'text-red-900' : 'text-amber-900'}`}>
            {release.approval_invalidated_reason
              ? release.approval_invalidated_reason
              : blocked
                ? 'Release approval is blocked until the criteria above are met.'
                : 'Waiting for IT Manager approval.'}
          </span>
          {canApprove ? (
            <Button
              size="sm"
              className="ml-auto"
              onClick={() => decide('approve')}
              disabled={!!busy || blocked || !release.commit_sha}
              title={blocked ? 'A blocking criterion has to pass first.' : !release.commit_sha ? 'No commit is linked yet.' : undefined}
            >
              {busy === 'approve' ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <BadgeCheck className="mr-1 h-3.5 w-3.5" />}
              Approve release
            </Button>
          ) : (
            <span className="ml-auto text-xs text-muted-foreground">An IT Manager approves releases.</span>
          )}
        </div>
      )}

      {exceptions.length > 0 ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">Documented High-severity exceptions</p>
          <ul className="mt-1 space-y-1">
            {exceptions.map((row) => (
              <li key={row.bug_id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-amber-900">
                <span className="font-mono">{row.bug_ref || 'bug'}</span>
                <span className="min-w-0 flex-1 truncate" title={row.title}>{row.title}</span>
                <span className="text-amber-800/80">
                  {row.waived_by_name || row.waived_by} · {formatDateTime(row.waived_at)}
                </span>
                {canApprove ? (
                  <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => decide('remove_waiver', { bug_id: row.bug_id })} disabled={!!busy}>
                    Withdraw
                  </Button>
                ) : null}
                <span className="w-full text-amber-800/90">“{row.reason}”</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {canApprove ? (
        <div className="flex justify-end">
          <Button size="sm" variant="outline" onClick={() => setWaiving(true)}>
            <ShieldAlert className="mr-1 h-3.5 w-3.5" /> Waive a High bug
          </Button>
        </div>
      ) : null}

      <QAReleaseWaiveDialog open={waiving} onOpenChange={setWaiving} release={release} onChanged={onChanged} />
    </div>
  );
}