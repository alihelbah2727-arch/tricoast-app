import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, ShieldCheck, FlaskConical, AlertTriangle, CheckCircle2, XCircle, Info, AlertOctagon } from 'lucide-react';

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

function FindingSection({ icon: Icon, tone, title, count, groups }) {
  if (!count && (!groups || groups.length === 0)) return null;
  const tones = {
    critical: { border: 'border-red-200', bg: 'bg-red-50', text: 'text-red-700', chip: 'bg-red-100 text-red-700' },
    warning: { border: 'border-amber-200', bg: 'bg-amber-50', text: 'text-amber-700', chip: 'bg-amber-100 text-amber-700' },
    informational: { border: 'border-blue-200', bg: 'bg-blue-50', text: 'text-blue-700', chip: 'bg-blue-100 text-blue-700' },
  };
  const t = tones[tone];
  return (
    <div className={`rounded-md border ${t.border} ${t.bg} p-3`}>
      <div className="flex items-center gap-2 mb-2">
        <Icon className={`w-4 h-4 ${t.text}`} />
        <p className={`text-sm font-semibold ${t.text}`}>{title}</p>
        <span className={`ml-auto text-[11px] font-semibold px-2 py-0.5 rounded ${t.chip}`}>{count}</span>
      </div>
      {groups && groups.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className={t.text}>
              <tr className="border-b border-current/20">
                <th className="text-left font-medium py-1">Source</th>
                <th className="text-left font-medium py-1">Field</th>
                <th className="text-left font-medium py-1">References</th>
                <th className="text-right font-medium py-1">Count</th>
                <th className="text-right font-medium py-1">Affected</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g, i) => (
                <tr key={i} className="border-b last:border-0 border-current/10">
                  <td className="py-1">{g.from_entity}</td>
                  <td className="py-1 font-mono">{g.field}</td>
                  <td className="py-1">{g.to_entity}</td>
                  <td className="py-1 text-right">{g.count.toLocaleString()}</td>
                  <td className="py-1 text-right">{g.affected_count ? g.affected_count.toLocaleString() : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">None.</p>
      )}
    </div>
  );
}

function PerEntityTable({ perEntity }) {
  const rows = (perEntity || []).slice().sort((a, b) => a.name.localeCompare(b.name));
  return (
    <details className="text-xs">
      <summary className="font-medium cursor-pointer">Per-entity validation ({rows.length})</summary>
      <div className="overflow-x-auto mt-1">
        <table className="w-full text-xs">
          <thead className="text-muted-foreground">
            <tr className="border-b">
              <th className="text-left font-medium py-1">Entity</th>
              <th className="text-right font-medium py-1">Parts read</th>
              <th className="text-right font-medium py-1">Records</th>
              <th className="text-left font-medium py-1">IDs</th>
              <th className="text-right font-medium py-1">Broken refs</th>
              <th className="text-left font-medium py-1">Coverage</th>
              <th className="text-left font-medium py-1">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.name} className="border-b last:border-0">
                <td className="py-1">{p.name}</td>
                <td className="py-1 text-right">{p.parts_read}/{p.parts}</td>
                <td className="py-1 text-right">{p.records.toLocaleString()}</td>
                <td className="py-1">{p.ids_valid ? (p.ids_unique ? 'OK' : 'dups') : 'invalid'}</td>
                <td className="py-1 text-right">{p.broken_refs || 0}</td>
                <td className="py-1">
                  {p.fully_validated ? <span className="text-emerald-700">Full</span>
                    : p.sampled ? <span className="text-amber-700">Sampled</span>
                    : p.status === 'not_validated' ? <span className="text-muted-foreground">Skipped</span>
                    : <span className="text-amber-700">Partial</span>}
                </td>
                <td className="py-1"><StatusBadge status={p.status === 'not_validated' ? 'warning' : p.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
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
    onSuccess: (res) => { setResult(res); qc.invalidateQueries({ queryKey: QK }); },
    onError: (err) => setResult({ ok: false, error: String(err?.message || err) }),
  });

  const selectedRun = verifiedRuns.find((run) => run.id === selectedRunId);
  const running = runTest.isPending;
  const r = result && result.ok ? result.report : null;
  const criticalGroups = r ? (r.reference_groups || []).filter((g) => g.classification === 'critical') : [];
  const optionalGroups = r ? (r.reference_groups || []).filter((g) => g.classification === 'optional') : [];
  const historicalGroups = r ? (r.reference_groups || []).filter((g) => g.classification === 'historical') : [];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <FlaskConical className="w-5 h-5 text-primary" />
          <div>
            <CardTitle>Recovery Testing</CardTitle>
            <CardDescription>
              Dry-run validation of a verified backup. Read-only — no production data is restored or modified.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3">
          <ShieldCheck className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
          <p className="text-xs text-amber-800">
            A backup is <strong>never</strong> marked fully recoverable by this test. Historical audit-log references to
            deleted records are expected and do not fail a backup; only missing entities, corrupt JSON, incomplete
            manifests or count mismatches do.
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

        <Button disabled={!selectedRunId || running} onClick={() => runTest.mutate({ run_id: selectedRunId })}>
          {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <FlaskConical className="w-4 h-4" />}
          Run dry-run recovery test
        </Button>

        {result && !result.ok && (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            Recovery test failed: {result.error || 'unknown error'}
            {result.manifest_status ? ` (manifest: ${result.manifest_status})` : ''}
          </div>
        )}

        {r && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <StatusBadge status={r.status} />
              <span className="text-[11px] text-muted-foreground">
                {r.sampled ? 'Sampled read' : 'Full read'} · {r.part_read_count}/{r.part_total_count} parts · {r.entities_fully_validated}/{r.entities_validated} entities fully validated
              </span>
            </div>

            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-xs font-medium text-muted-foreground mb-1">Integrity summary</p>
              <p className="text-sm leading-relaxed">{r.integrity_summary}</p>
            </div>

            {r.validation_errors && r.validation_errors.length > 0 && (
              <div className="rounded-md border border-red-200 bg-red-50 p-3">
                <p className="text-xs font-semibold text-red-700 mb-1">Hard integrity failures</p>
                <ul className="list-disc pl-4 text-xs text-red-700 space-y-0.5">
                  {r.validation_errors.map((err, i) => <li key={i}>{err}</li>)}
                </ul>
              </div>
            )}

            <Row label="Manifest valid / verified" value={`${r.manifest_valid ? 'Yes' : 'No'} / ${r.manifest_verification_status}`} />
            <Row label="Entities expected / present / fully validated" value={`${r.entities_total} / ${r.entities_present} / ${r.entities_fully_validated}`} />
            <Row label="Total records read" value={Number(r.record_total || 0).toLocaleString()} />
            <Row label="References validated / broken / unvalidated" value={`${r.validated_reference_count} / ${r.broken_reference_count} / ${r.unvalidated_reference_count}`} />
            <Row label="Recoverable" value={r.recoverable ? 'Yes' : 'No — isolated restore not tested'} hint="Always No until an isolated restore succeeds" />

            <FindingSection icon={AlertOctagon} tone="critical" title="Critical — broken active operational relationships" count={r.critical_count} groups={criticalGroups} />
            <FindingSection icon={AlertTriangle} tone="warning" title="Warning — optional / other broken references" count={r.optional_count} groups={optionalGroups} />
            <FindingSection icon={Info} tone="informational" title="Informational — historical audit-log references to deleted records" count={r.historical_count} groups={historicalGroups} />

            <PerEntityTable perEntity={r.per_entity} />

            {r.restore_requirements && (
              <details className="text-xs">
                <summary className="font-medium cursor-pointer">Requirements to restore into an isolated environment</summary>
                <ul className="list-decimal pl-5 mt-1 space-y-0.5 text-muted-foreground">
                  {r.restore_requirements.map((req, i) => <li key={i}>{req}</li>)}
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
                    <th className="text-right font-medium py-1.5">Critical</th>
                    <th className="text-right font-medium py-1.5">Historical</th>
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
                      <td className="py-1.5 text-right">{test.critical_count ?? 0}</td>
                      <td className="py-1.5 text-right">{test.historical_count ?? 0}</td>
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