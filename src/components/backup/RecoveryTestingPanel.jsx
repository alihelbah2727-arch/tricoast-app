import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Loader2, ShieldCheck, FlaskConical, AlertTriangle, CheckCircle2, XCircle, Info } from 'lucide-react';

const QK = ['recovery-tests'];

function StatusBadge({ status }) {
  const map = {
    passed: { className: 'bg-emerald-100 text-emerald-700', icon: CheckCircle2, label: 'Passed' },
    warning: { className: 'bg-amber-100 text-amber-700', icon: AlertTriangle, label: 'Warning' },
    failed: { className: 'bg-red-100 text-red-700', icon: XCircle, label: 'Failed' },
  };
  const m = map[status] || { className: 'bg-muted text-muted-foreground', icon: Info, label: status };
  const Icon = m.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${m.className}`}>
      <Icon className="w-3.5 h-3.5" /> {m.label}
    </span>
  );
}

function Row({ label, value, hint }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 border-b border-border/60 last:border-0">
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        {hint ? <p className="text-[11px] text-muted-foreground/80">{hint}</p> : null}
      </div>
      <p className="text-sm font-medium text-right">{value}</p>
    </div>
  );
}

export default function RecoveryTestingPanel({ runs }) {
  const qc = useQueryClient();
  const [selectedRunId, setSelectedRunId] = useState('');
  const [result, setResult] = useState(null);

  const verifiedRuns = useMemo(
    () => (runs || []).filter((run) => run.status === 'completed' && run.verified),
    [runs]
  );

  const { data: pastTests, isLoading: testsLoading } = useQuery({
    queryKey: QK,
    queryFn: async () => {
      const page = await base44.entities.RecoveryTest.filter({}, { sort: '-created_date', limit: 20 });
      return page.items || [];
    },
  });

  const runTest = useMutation({
    mutationFn: async ({ run_id, prefix }) => base44.functions.invoke('testBackupRecovery', { run_id, prefix }),
    onSuccess: (res) => {
      setResult(res);
      qc.invalidateQueries({ queryKey: QK });
    },
    onError: (err) => setResult({ ok: false, error: String(err?.message || err) }),
  });

  const selectedRun = verifiedRuns.find((run) => run.id === selectedRunId);
  const running = runTest.isPending;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <FlaskConical className="w-5 h-5 text-primary" />
          <div>
            <CardTitle>Recovery Testing</CardTitle>
            <CardDescription>
              Dry-run validation of a verified backup. No production data is restored or modified.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3">
          <ShieldCheck className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
          <p className="text-xs text-amber-800">
            A backup is <strong>never</strong> marked fully recoverable by this test. A full recovery
            claim requires a successful isolated restore into a separate Base44 test app or independent
            database, which is not enabled here.
          </p>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground">Select a verified backup</label>
          <select
            value={selectedRunId}
            onChange={(e) => { setSelectedRunId(e.target.value); setResult(null); }}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            disabled={running || verifiedRuns.length === 0}
          >
            <option value="">{verifiedRuns.length ? 'Choose a verified run…' : 'No verified runs available'}</option>
            {verifiedRuns.map((run) => (
              <option key={run.id} value={run.id}>
                {run.run_date} — {run.trigger || 'manual'} — {Number(run.exported_records || 0).toLocaleString()} records
              </option>
            ))}
          </select>
        </div>

        <Button
          disabled={!selectedRunId || running}
          onClick={() => runTest.mutate({ run_id: selectedRunId })}
        >
          {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <FlaskConical className="w-4 h-4" />}
          Run dry-run recovery test
        </Button>

        {result && !result.ok && (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            Recovery test failed: {result.error || 'unknown error'}
            {result.manifest_status ? ` (manifest: ${result.manifest_status})` : ''}
          </div>
        )}

        {result && result.ok && result.report && (
          <div className="space-y-3 rounded-md border p-3">
            <div className="flex items-center justify-between">
              <StatusBadge status={result.report.status} />
              <span className="text-[11px] text-muted-foreground">
                {result.report.sampled ? 'Sampled read' : 'Full read'} · {result.report.part_read_count}/{result.report.part_total_count} parts
              </span>
            </div>
            <p className="text-sm">{result.report.dry_run_summary}</p>
            <div>
              <Row label="Manifest valid" value={result.report.manifest_valid ? 'Yes' : 'No'} />
              <Row label="Entities expected / present / verified" value={`${result.report.entities_total} / ${result.report.entities_present} / ${result.report.entities_verified_in_manifest}`} />
              <Row label="Entities validated / passed / issues" value={`${result.report.entities_validated} / ${result.report.entities_passed} / ${result.report.entities_with_issues}`} />
              <Row label="Total records read" value={Number(result.report.record_total || 0).toLocaleString()} />
              <Row label="IDs valid / unique" value={`${result.report.ids_valid ? 'Yes' : 'No'} / ${result.report.ids_unique ? 'Yes' : 'No'}`} />
              <Row label="References validated / broken / unvalidated" value={`${result.report.validated_reference_count} / ${result.report.broken_reference_count} / ${result.report.unvalidated_reference_count}`} />
              <Row label="Count mismatches" value={result.report.count_mismatches.length} />
              <Row label="Recoverable" value={result.report.recoverable ? 'Yes' : 'No — isolated restore not tested'} hint="Always No until an isolated restore succeeds" />
            </div>
            {result.report.missing_entities && result.report.missing_entities.length > 0 && (
              <p className="text-xs text-red-700">Missing entities: {result.report.missing_entities.join(', ')}</p>
            )}
            {result.report.broken_references_sample && result.report.broken_references_sample.length > 0 && (
              <div className="text-xs text-red-700">
                <p className="font-medium">Broken references (sample):</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {result.report.broken_references_sample.map((ref, i) => (
                    <li key={i}>{ref.from_entity}.{ref.field} → {ref.to_entity} ({ref.value})</li>
                  ))}
                </ul>
              </div>
            )}
            {result.report.validation_errors && result.report.validation_errors.length > 0 && (
              <div className="text-xs text-amber-700">
                <p className="font-medium">Notes:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {result.report.validation_errors.map((err, i) => <li key={i}>{err}</li>)}
                </ul>
              </div>
            )}
            {result.report.restore_requirements && (
              <details className="text-xs">
                <summary className="font-medium cursor-pointer">Requirements to restore into an isolated environment</summary>
                <ul className="list-decimal pl-5 mt-1 space-y-0.5 text-muted-foreground">
                  {result.report.restore_requirements.map((req, i) => <li key={i}>{req}</li>)}
                </ul>
              </details>
            )}
          </div>
        )}

        <div>
          <p className="text-xs font-medium text-muted-foreground mb-2">Past recovery tests</p>
          {testsLoading ? (
            <p className="text-xs text-muted-foreground">Loading…</p>
          ) : (pastTests || []).length === 0 ? (
            <p className="text-xs text-muted-foreground">No recovery tests have been run yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-muted-foreground">
                  <tr className="border-b">
                    <th className="text-left font-medium py-1.5">Tested</th>
                    <th className="text-left font-medium py-1.5">Backup</th>
                    <th className="text-left font-medium py-1.5">Status</th>
                    <th className="text-right font-medium py-1.5">Passed</th>
                    <th className="text-left font-medium py-1.5">Recoverable</th>
                    <th className="text-left font-medium py-1.5">By</th>
                  </tr>
                </thead>
                <tbody>
                  {pastTests.map((test) => (
                    <tr key={test.id} className="border-b last:border-0">
                      <td className="py-1.5">{test.tested_at ? new Date(test.tested_at).toLocaleString('en-CA') : ''}</td>
                      <td className="py-1.5">{test.run_date || test.prefix}</td>
                      <td className="py-1.5"><StatusBadge status={test.status} /></td>
                      <td className="py-1.5 text-right">{test.entities_passed}/{test.entities_validated || test.entities_present}</td>
                      <td className="py-1.5">{test.recoverable ? 'Yes' : 'No'}</td>
                      <td className="py-1.5 truncate max-w-[160px]">{test.tested_by_email}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}