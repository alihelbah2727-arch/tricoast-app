import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CheckCircle2, Circle, Loader2, Plus, X } from 'lucide-react';
import { Tag } from '@/components/qa/QAMetric';
import { errorMessage, formatDateTime } from '@/lib/releaseGate';

/**
 * The workflows this release touches. Each one has to be retested before the
 * release can be approved; every retest is stamped with who confirmed it.
 */
export default function QAReleaseWorkflowsPanel({ release, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');

  const workflows = release.affected_workflows || [];
  const pending = workflows.filter((row) => !row.retested).length;

  const send = async (payload, message) => {
    setBusy(true);
    try {
      const res = await base44.functions.invoke('decideRelease', Object.assign({ release_id: release.id }, payload));
      setDraft('');
      if (message) toast.success(message);
      onChanged?.(res?.data?.release || null);
    } catch (error) {
      toast.error(errorMessage(error, 'Could not save the workflow list.'));
    } finally {
      setBusy(false);
    }
  };

  const names = workflows.map((row) => row.name);
  const addWorkflow = () => {
    const name = draft.trim();
    if (!name) return;
    send({ action: 'set_workflows', workflows: names.concat([name]) });
  };
  const removeWorkflow = (name) => send({ action: 'set_workflows', workflows: names.filter((value) => value !== name) }, 'Workflow removed.');
  const toggle = (row) => send({ action: 'mark_workflow', name: row.name, retested: !row.retested }, row.retested ? 'Retest withdrawn.' : 'Workflow marked retested.');

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Affected workflows {workflows.length ? '· ' + (workflows.length - pending) + ' of ' + workflows.length + ' retested' : ''}
        </p>
      </div>

      {workflows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
          List the workflows this release changes, then mark each one retested.
        </p>
      ) : (
        <ul className="space-y-1">
          {workflows.map((row) => (
            <li key={row.name} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border px-3 py-1.5">
              {row.retested ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <Circle className="h-3.5 w-3.5 text-slate-400" />}
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">{row.name}</span>
              {row.retested ? (
                <Tag label={'Retested ' + formatDateTime(row.retested_at)} className="bg-emerald-100 text-emerald-700" />
              ) : (
                <Tag label="Not retested" className="bg-amber-100 text-amber-700" />
              )}
              <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => toggle(row)} disabled={busy}>
                {row.retested ? 'Undo' : 'Mark retested'}
              </Button>
              <Button size="sm" variant="ghost" className="h-6 px-1.5" onClick={() => removeWorkflow(row.name)} disabled={busy} aria-label="Remove workflow">
                <X className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center gap-2">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') addWorkflow(); }}
          placeholder="Workflow name, e.g. Quote approval"
        />
        <Button size="sm" variant="outline" onClick={addWorkflow} disabled={busy}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
        </Button>
      </div>
    </div>
  );
}