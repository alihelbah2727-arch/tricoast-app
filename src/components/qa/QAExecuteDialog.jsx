import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Loader2, Play, Bug, Upload, X } from 'lucide-react';
import { RUN_RESULTS } from '@/lib/qaConfig';
import { useQASettings } from '@/lib/useQASettings';
import { useAuth } from '@/lib/AuthContext';
import SignedMedia from '@/components/qa/SignedMedia';

/** Evidence is uploaded straight from the browser, so one guard rails the file size. */
const MAX_EVIDENCE_BYTES = 50 * 1024 * 1024;

const RESULT_TONE = {
  Passed: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  Failed: 'border-red-300 bg-red-50 text-red-800',
  Blocked: 'border-orange-300 bg-orange-50 text-orange-800',
  Skipped: 'border-slate-300 bg-slate-50 text-slate-700',
};

/**
 * Records one execution of a test case: writes the QATestRun, stamps the case
 * with the latest outcome, and can raise a bug straight from a failure.
 */
export default function QAExecuteDialog({ open, onOpenChange, testCase, onSaved }) {
  const qa = useQASettings();
  // Shared auth state — the signed-in user is already loaded app-wide, so
  // recording a run costs no extra /me request.
  const { user } = useAuth();
  const [result, setResult] = useState('Passed');
  const [actualResult, setActualResult] = useState('');
  const [notes, setNotes] = useState('');
  const [duration, setDuration] = useState('');
  const [raiseBug, setRaiseBug] = useState(false);
  const [evidence, setEvidence] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setResult('Passed');
    setActualResult('');
    setNotes('');
    setDuration('');
    setRaiseBug(false);
    setEvidence([]);
    setUploading(false);
  }, [open, testCase?.id]);

  if (!testCase) return null;

  const handleEvidence = async (files) => {
    const list = Array.from(files || []).slice(0, 6);
    if (!list.length) return;
    const tooLarge = list.find((file) => file.size > MAX_EVIDENCE_BYTES);
    if (tooLarge) {
      toast.error(`${tooLarge.name} is larger than 50 MB.`);
      return;
    }
    setUploading(true);
    try {
      const uploaded = [];
      for (const file of list) {
        const res = await base44.integrations.Core.UploadPrivateFile({ file });
        const uri = res?.file_uri || res?.data?.file_uri;
        if (uri) uploaded.push({ name: file.name, file_uri: uri });
      }
      if (uploaded.length) setEvidence((prev) => [...prev, ...uploaded]);
      else toast.error('Those files could not be stored.');
    } catch (error) {
      toast.error('Could not upload that file.');
    } finally {
      setUploading(false);
    }
  };

  const removeEvidence = (fileUri) => setEvidence((prev) => prev.filter((item) => item.file_uri !== fileUri));

  const handleSave = async () => {
    setSaving(true);
    let savedRunId = '';
    try {
      const now = new Date().toISOString();
      const actorEmail = (user?.email || '').toLowerCase();
      const actorName = user?.full_name || user?.email || '';

      const run = await base44.entities.QATestRun.create({
        test_case_id: testCase.id,
        test_case_title: testCase.title,
        test_id: testCase.test_id,
        module: testCase.module,
        priority: testCase.priority,
        test_type: testCase.test_type || 'Manual',
        result,
        release: testCase.release || qa.release,
        environment: testCase.environment || qa.defaultEnvironment,
        executed_by_email: actorEmail,
        executed_by_name: actorName,
        executed_at: now,
        duration_minutes: Number(duration) || 0,
        actual_result: actualResult,
        notes,
        attachments: evidence,
        app_version: qa.appVersion,
        browser_info: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      });
      savedRunId = run?.id || '';

      await base44.entities.QATestCase.update(testCase.id, {
        status: result,
        last_result: result,
        last_run_at: now,
        last_run_by: actorEmail,
      });

      let createdBugId = '';
      if (result === 'Failed' && raiseBug) {
        const bugTotal = await base44.entities.QABug.count({});
        const steps = (testCase.steps || [])
          .map((row, index) => `${index + 1}. ${row.step}${row.expected ? ` (expected: ${row.expected})` : ''}`)
          .join('\n');
        const bug = await base44.entities.QABug.create({
          bug_id: 'BUG-' + String(bugTotal + 1).padStart(4, '0'),
          title: testCase.title + ' — failed in test run',
          description: actualResult || notes || `Test case ${testCase.test_id} failed.`,
          module: testCase.module,
          severity: testCase.priority === 'Critical' ? 'Critical' : 'High',
          status: 'Open',
          environment: testCase.environment || qa.defaultEnvironment,
          release: testCase.release || qa.release,
          app_version: qa.appVersion,
          reproduction_steps: steps,
          expected_behavior: testCase.expected_result || '',
          actual_behavior: actualResult || '',
          user_role: user?.role || '',
          browser_info: typeof navigator !== 'undefined' ? navigator.userAgent : '',
          reported_by_email: actorEmail,
          reported_by_name: actorName,
          assigned_tester_email: testCase.tester_email || actorEmail,
          assigned_tester_name: testCase.tester_name || actorName,
          linked_test_case_id: testCase.id,
          linked_test_case_title: testCase.title,
          found_in_run_id: run.id,
          activity: [{ at: now, by: actorEmail, by_name: actorName, action: 'Bug raised from failed test run', detail: testCase.test_id || '' }],
        });
        createdBugId = bug.bug_id;
        await base44.entities.QATestRun.update(run.id, { bug_id: bug.id, bug_title: bug.title });
        await base44.entities.QATestCase.update(testCase.id, {
          linked_bug_ids: (testCase.linked_bug_ids || []).concat([bug.id]),
        });
        if (bug.severity === 'Critical') {
          try {
            await base44.functions.invoke('notifyQABug', { bug_id: bug.id, kind: 'critical' });
          } catch (error) {
            // the bug is saved; the alert is best-effort
          }
        }
      }

      toast.success(
        createdBugId
          ? `Run recorded and ${createdBugId} raised.`
          : `Run recorded — ${result}.`
      );
      onOpenChange?.(false);
      onSaved?.();
    } catch (error) {
      const detail = error?.message || '';
      if (savedRunId) {
        // The run itself is stored — say so instead of implying nothing was saved.
        toast.error(`Run saved, but the test case could not be updated${detail ? ` — ${detail}` : '.'}`);
        onOpenChange?.(false);
        onSaved?.();
      } else {
        toast.error(detail ? `Could not record the test run — ${detail}` : 'Could not record the test run.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm text-muted-foreground">{testCase.test_id}</span>
            <span>Run: {testCase.title}</span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {(testCase.steps || []).length > 0 && (
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Steps</p>
              <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-foreground">
                {testCase.steps.map((row, index) => (
                  <li key={index}>
                    {row.step}
                    {row.expected ? <span className="text-muted-foreground"> → {row.expected}</span> : null}
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div>
            <Label>Result</Label>
            <div className="mt-1 flex flex-wrap gap-2">
              {RUN_RESULTS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => { setResult(option); if (option !== 'Failed') setRaiseBug(false); }}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-all ${
                    result === option ? RESULT_TONE[option] : 'border-border text-muted-foreground hover:bg-muted/40'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          {result === 'Failed' && (
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
              <Checkbox checked={raiseBug} onCheckedChange={(v) => setRaiseBug(!!v)} className="mt-0.5" />
              <span className="text-sm text-red-900">
                <span className="flex items-center gap-1.5 font-medium"><Bug className="w-3.5 h-3.5" /> Raise a bug for this failure</span>
                <span className="text-xs">The bug is linked to this test case and this run, so the fix can be retested.</span>
              </span>
            </label>
          )}

          <div>
            <Label htmlFor="qa-run-actual">Actual result</Label>
            <Textarea id="qa-run-actual" rows={2} value={actualResult} onChange={(e) => setActualResult(e.target.value)} placeholder="What happened when you ran it" />
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
            <div>
              <Label htmlFor="qa-run-notes">Notes</Label>
              <Textarea id="qa-run-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="qa-run-duration">Minutes taken</Label>
              <Input id="qa-run-duration" type="number" min="0" value={duration} onChange={(e) => setDuration(e.target.value)} />
            </div>
          </div>

          <div>
            <Label>Evidence</Label>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {evidence.map((item) => (
                <div key={item.file_uri} className="relative">
                  <SignedMedia fileUri={item.file_uri} name={item.name} className="h-20 w-20 rounded-lg border border-border" />
                  <button
                    type="button"
                    onClick={() => removeEvidence(item.file_uri)}
                    className="absolute -top-1.5 -right-1.5 rounded-full bg-foreground text-background p-0.5"
                    aria-label={`Remove ${item.name}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
              <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-muted-foreground hover:bg-muted/40">
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span className="text-[10px]">{uploading ? 'Uploading' : 'Add'}</span>
                <input
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => { handleEvidence(e.target.files); e.target.value = ''; }}
                />
              </label>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Screenshots and screen recordings of this run upload to private storage (stored privately) and open through a secure link.
            </p>
          </div>

          <p className="text-xs text-muted-foreground">
            Recording against <span className="font-medium text-foreground">{testCase.environment || 'Staging'}</span> · release{' '}
            <span className="font-medium text-foreground">{testCase.release || qa.release}</span> · v{qa.appVersion}
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange?.(false)} disabled={saving}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Play className="w-4 h-4 mr-2" />}
            Record run
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}