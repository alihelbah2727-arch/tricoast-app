import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2, Pencil, Trash2, ShieldAlert, Clock, History, User, Bug } from 'lucide-react';
import { BUG_STATUSES } from '@/lib/qaConfig';
import { BugStatusBadge, SeverityBadge, EnvironmentBadge } from '@/components/qa/QAMetric';
import SignedImage from '@/components/qa/SignedImage';
import QABugFormDialog from '@/components/qa/QABugFormDialog';
import { useAuth } from '@/lib/AuthContext';

const TERMINAL = ['Closed', 'Resolved'];

export default function QABugDetailDialog({ bug, open, onOpenChange, onChanged }) {
  const { user } = useAuth();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  const isAdmin = user?.role === 'admin' || user?.role === 'data_admin';

  useEffect(() => {
    setNote('');
    setEditing(false);
  }, [bug?.id, open]);

  if (!bug) return null;

  const actorEmail = (user?.email || '').toLowerCase();
  const actorName = user?.full_name || user?.email || '';

  const applyStatus = async (next) => {
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const patch = {
        status: next,
        activity: (bug.activity || []).concat([
          {
            at: now,
            by: actorEmail,
            by_name: actorName,
            action: `Status: ${bug.status} → ${next}`,
            detail: note.trim(),
          },
        ]),
      };
      if (next === 'Ready for Retest') {
        patch.ready_for_retest_at = now;
        patch.ready_for_retest_by = actorEmail;
        if (note.trim()) patch.resolution_notes = note.trim();
      }
      if (next === 'Resolved') {
        patch.resolved_at = now;
        patch.resolved_by = actorEmail;
        if (note.trim()) patch.resolution_notes = note.trim();
      }
      if (next === 'Closed') {
        patch.closed_at = now;
        patch.closed_by = actorEmail;
      }
      if (next === 'Reopened') {
        patch.reopened_count = (bug.reopened_count || 0) + 1;
        patch.last_reopened_at = now;
      }
      if (next === 'Blocked' && note.trim()) patch.block_reason = note.trim();
      if (next === 'Triaged' && note.trim()) patch.triage_notes = note.trim();

      await base44.entities.QABug.update(bug.id, patch);
      toast.success(`${bug.bug_id || 'Bug'} moved to ${next}.`);

      if (next === 'Ready for Retest') {
        try {
          const res = await base44.functions.invoke('notifyQABug', { bug_id: bug.id, kind: 'retest' });
          const data = res?.data || {};
          if (data.sent) toast.info('Reporter and tester notified.');
          else if (data.reason) toast.info('Notification skipped: ' + data.reason);
        } catch (error) {
          toast.error('Status saved, but the retest notification could not be sent.');
        }
      }

      setNote('');
      onChanged?.();
    } catch (error) {
      toast.error('Could not update the bug status.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await base44.entities.QABug.update(bug.id, {
        is_deleted: true,
        activity: (bug.activity || []).concat([
          { at: new Date().toISOString(), by: actorEmail, by_name: actorName, action: 'Bug archived' },
        ]),
      });
      toast.success(`${bug.bug_id || 'Bug'} archived.`);
      onOpenChange?.(false);
      onChanged?.();
    } catch (error) {
      toast.error('Could not archive the bug.');
    } finally {
      setBusy(false);
    }
  };

  const rows = [
    ['Module', bug.module],
    ['Environment', bug.environment],
    ['Release', bug.release],
    ['App version', bug.app_version],
    ['Page', bug.page_path ? `${bug.page_label || 'Page'} (${bug.page_path})` : ''],
    ['Reported by', `${bug.reported_by_name || ''} ${bug.reported_by_email ? '<' + bug.reported_by_email + '>' : ''}`.trim()],
    ['Reported role', bug.user_role],
    ['Developer', bug.assigned_developer_name || bug.assigned_developer_email],
    ['Tester', bug.assigned_tester_name || bug.assigned_tester_email],
    ['Browser', bug.browser_info],
    ['Viewport', bug.viewport],
  ].filter(([, value]) => value);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground text-sm font-mono">{bug.bug_id}</span>
              <span>{bug.title}</span>
            </DialogTitle>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={bug.severity} />
            <BugStatusBadge status={bug.status} />
            <EnvironmentBadge environment={bug.environment} />
            {bug.reopened_count > 0 && (
              <span className="rounded-md bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700">
                Reopened {bug.reopened_count}×
              </span>
            )}
          </div>

          {bug.severity === 'Critical' && bug.status !== 'Closed' && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
              <span>
                Critical bug — the IT Manager is alerted automatically.
                {bug.critical_alert_sent_at ? ` Alert sent ${new Date(bug.critical_alert_sent_at).toLocaleString()}.` : ' Alert not sent yet.'}
              </span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 text-sm">
              {rows.map(([label, value]) => (
                <div key={label} className="flex gap-2">
                  <span className="w-24 shrink-0 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
                  <span className="min-w-0 break-words text-foreground">{value}</span>
                </div>
              ))}
            </div>
            <div className="space-y-3 text-sm">
              {bug.description && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Problem</p>
                  <p className="whitespace-pre-wrap text-foreground">{bug.description}</p>
                </div>
              )}
              {bug.reproduction_steps && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Steps to reproduce</p>
                  <p className="whitespace-pre-wrap text-foreground">{bug.reproduction_steps}</p>
                </div>
              )}
              {bug.expected_behavior && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Expected</p>
                  <p className="whitespace-pre-wrap text-foreground">{bug.expected_behavior}</p>
                </div>
              )}
              {bug.actual_behavior && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Actual</p>
                  <p className="whitespace-pre-wrap text-foreground">{bug.actual_behavior}</p>
                </div>
              )}
              {bug.block_reason && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Blocked because</p>
                  <p className="whitespace-pre-wrap text-foreground">{bug.block_reason}</p>
                </div>
              )}
              {bug.resolution_notes && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Resolution</p>
                  <p className="whitespace-pre-wrap text-foreground">{bug.resolution_notes}</p>
                </div>
              )}
            </div>
          </div>

          {(bug.screenshots || []).length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Screenshots</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {bug.screenshots.map((shot) => (
                  <SignedImage
                    key={shot.file_uri}
                    fileUri={shot.file_uri}
                    alt={shot.name}
                    className="h-24 w-24 rounded-lg border border-border"
                    onClick={() => setLightbox(shot)}
                  />
                ))}
              </div>
            </div>
          )}

          {bug.is_automation_bug && (
            <div className="space-y-2 rounded-xl border border-border p-3 text-sm">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Bug className="w-4 h-4" /> Automated regression
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Source</p>
                  <p className="text-foreground">{bug.source}{bug.automation_spec ? ` · ${bug.automation_spec}` : ''}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Failures</p>
                  <p className="tabular-nums text-foreground">{bug.failure_count ?? 1} run(s)</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">First failed</p>
                  <p className="text-foreground">{bug.first_failure_at ? new Date(bug.first_failure_at).toLocaleString() : '—'}{bug.first_failure_commit_short ? ` @ ${bug.first_failure_commit_short}` : ''}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Last failed</p>
                  <p className="text-foreground">{bug.last_failure_at ? new Date(bug.last_failure_at).toLocaleString() : '—'}{bug.last_failure_commit_short ? ` @ ${bug.last_failure_commit_short}` : ''}</p>
                </div>
              </div>
              {bug.last_failure_error && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Failure trace</p>
                  <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-muted/60 p-2 font-mono text-xs text-foreground">{bug.last_failure_error}</pre>
                </div>
              )}
              {bug.last_failure_workflow_run_url && (
                <a href={bug.last_failure_workflow_run_url} target="_blank" rel="noreferrer" className="inline-block text-xs font-medium text-primary hover:underline">
                  Open the GitHub Actions failure report ↗
                </a>
              )}
              {Array.isArray(bug.failure_history) && bug.failure_history.length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Failure history</p>
                  <ul className="mt-1 space-y-1">
                    {[...bug.failure_history].reverse().slice(0, 8).map((h, i) => (
                      <li key={i} className="text-xs text-muted-foreground">
                        {h.run_at ? new Date(h.run_at).toLocaleString() : '—'} @ {h.commit_short || '—'}
                        {h.workflow_run_url ? (
                          <a href={h.workflow_run_url} target="_blank" rel="noreferrer" className="ml-1 text-primary hover:underline">run ↗</a>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-border p-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Clock className="w-4 h-4" /> Update status
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-[200px_1fr]">
              <Select value={bug.status} onValueChange={applyStatus} disabled={busy}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {BUG_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
              <Textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional note — used as triage notes, block reason or resolution notes"
              />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Choosing <span className="font-medium text-foreground">Ready for Retest</span> notifies the reporter and the assigned tester automatically.
            </p>
          </div>

          {(bug.activity || []).length > 0 && (
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <History className="w-3.5 h-3.5" /> Activity
              </p>
              <ul className="mt-1 space-y-1">
                {[...bug.activity].reverse().map((entry, index) => (
                  <li key={`${entry.at}-${index}`} className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
                    <span className="text-foreground">{entry.action}</span>
                    <span className="inline-flex items-center gap-1"><User className="w-3 h-3" />{entry.by_name || entry.by}</span>
                    <span>{entry.at ? new Date(entry.at).toLocaleString() : ''}</span>
                    {entry.detail ? <span className="italic">{entry.detail}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                <Pencil className="w-3.5 h-3.5 mr-1.5" /> Edit
              </Button>
              {isAdmin && (
                <Button variant="outline" size="sm" className="text-red-600" onClick={handleDelete} disabled={busy}>
                  <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Archive
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              {TERMINAL.indexOf(bug.status) !== -1 && (
                <Button size="sm" onClick={() => applyStatus('Reopened')} disabled={busy}>
                  {busy ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : null} Reopen
                </Button>
              )}
              {bug.status !== 'Closed' && TERMINAL.indexOf(bug.status) === -1 && (
                <Button size="sm" onClick={() => applyStatus('Resolved')} disabled={busy}>
                  Mark resolved
                </Button>
              )}
              {bug.status === 'Resolved' && (
                <Button size="sm" onClick={() => applyStatus('Closed')} disabled={busy}>
                  Close bug
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <QABugFormDialog
        open={editing}
        onOpenChange={setEditing}
        bug={bug}
        onSaved={() => { setEditing(false); onChanged?.(); }}
      />

      {lightbox && (
        <div
          className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightbox(null)}
        >
          <SignedImage
            fileUri={lightbox.file_uri}
            alt={lightbox.name}
            className="max-h-[85vh] w-auto rounded-lg bg-transparent object-contain"
          />
        </div>
      )}
    </>
  );
}