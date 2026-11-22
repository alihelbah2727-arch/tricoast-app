import React from 'react';
import { CheckCircle2, XCircle, AlertTriangle, Info } from 'lucide-react';

const STATUS = {
  passed: { cls: 'bg-emerald-100 text-emerald-700', Icon: CheckCircle2, label: 'Passed' },
  warning: { cls: 'bg-amber-100 text-amber-700', Icon: AlertTriangle, label: 'Passed with notes' },
  failed: { cls: 'bg-red-100 text-red-700', Icon: XCircle, label: 'Failed' },
  skipped: { cls: 'bg-muted text-muted-foreground', Icon: Info, label: 'Skipped' },
};

function Pill({ status }) {
  const s = STATUS[status] || STATUS.skipped;
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${s.cls}`}>
      <s.Icon className="w-3.5 h-3.5" /> {s.label}
    </span>
  );
}

export default function RestoreDrillResult({ result }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Pill status={result.status} />
        <span className="text-xs text-muted-foreground">
          {result.records_sampled} records sampled · {result.id_map_size} fresh ids assigned · 0 production writes
        </span>
      </div>
      <p className="text-sm leading-relaxed rounded-md border bg-muted/30 p-3">{result.summary}</p>

      <div className="rounded-md border divide-y">
        {(result.checks || []).map((check) => (
          <div key={check.key} className="flex items-start gap-2 p-2.5">
            {check.passed ? <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" /> : <XCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />}
            <div>
              <p className="text-sm font-medium">{check.label}</p>
              <p className="text-xs text-muted-foreground">{check.detail}</p>
            </div>
          </div>
        ))}
      </div>

      <details className="text-xs" open>
        <summary className="font-medium cursor-pointer">Per-entity results ({(result.per_entity || []).length})</summary>
        <div className="overflow-x-auto mt-1">
          <table className="w-full text-xs">
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th className="text-left font-medium py-1">Entity</th>
                <th className="text-right font-medium py-1">In backup</th>
                <th className="text-right font-medium py-1">Sampled</th>
                <th className="text-right font-medium py-1">Restored</th>
                <th className="text-right font-medium py-1">Field diffs</th>
                <th className="text-right font-medium py-1">Rels rewritten</th>
                <th className="text-right font-medium py-1">Outside sample</th>
                <th className="text-right font-medium py-1">Broken</th>
                <th className="text-left font-medium py-1 pl-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {result.per_entity.map((e) => (
                <tr key={e.name} className="border-b last:border-0">
                  <td className="py-1">{e.name}{e.error ? <span className="text-red-700"> — {e.error}</span> : null}</td>
                  <td className="py-1 text-right">{Number(e.backup_records).toLocaleString()}</td>
                  <td className="py-1 text-right">{e.sampled}</td>
                  <td className="py-1 text-right">{e.restored}</td>
                  <td className="py-1 text-right">{e.field_mismatches}</td>
                  <td className="py-1 text-right">{e.relationships_rewritten}</td>
                  <td className="py-1 text-right">{e.relationships_outside_sample}</td>
                  <td className="py-1 text-right">{e.relationships_broken}</td>
                  <td className="py-1 pl-3"><Pill status={e.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      {result.errors?.length > 0 && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3">
          <p className="text-xs font-semibold text-red-700 mb-1">Errors</p>
          <ul className="list-disc pl-4 text-xs text-red-700">{result.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}

      <details className="text-xs">
        <summary className="font-medium cursor-pointer">Audit trail</summary>
        <ul className="mt-1 space-y-0.5 text-muted-foreground">
          {(result.audit || []).map((a, i) => (
            <li key={i}><span className="font-mono">{new Date(a.at).toLocaleTimeString('en-CA')}</span> · <strong>{a.step}</strong> — {a.detail}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}