import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, ShieldAlert, Database, AlertOctagon, AlertTriangle, Info, CheckCircle2 } from 'lucide-react';
import AddOnLinkReconciliation from '@/components/dashboard/AddOnLinkReconciliation';

const QK = ['data-integrity-investigations'];

const SEVERITY = {
  broken_active: { label: 'Critical', className: 'bg-red-100 text-red-700', icon: AlertOctagon },
  incorrect_mapping: { label: 'Warning', className: 'bg-amber-100 text-amber-700', icon: AlertTriangle },
  historical_deletion: { label: 'Informational', className: 'bg-blue-100 text-blue-700', icon: Info },
};

function PriorityBadge({ priority }) {
  const map = { high: 'bg-red-100 text-red-700', medium: 'bg-amber-100 text-amber-700', low: 'bg-slate-100 text-slate-600' };
  return <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${map[priority] || map.low}`}>{priority?.toUpperCase()}</span>;
}

function FindingRow({ f }) {
  const s = SEVERITY[f.classification] || SEVERITY.historical_deletion;
  const Icon = s.icon;
  return (
    <div className="flex items-start gap-2 py-1.5 border-b last:border-0 border-border/50">
      <Icon className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${s.className.replace('bg-', 'text-').replace('100', '600')}`} />
      <div className="min-w-0 flex-1 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${s.className}`}>{s.label}</span>
          <code className="text-[11px] text-muted-foreground truncate">src {f.source_id?.slice(-8)}</code>
          <span className="text-muted-foreground">→</span>
          <code className="text-[11px] text-muted-foreground truncate">tgt {f.target_id?.slice(-8)}</code>
          {f.alt_target_id ? <span className="text-[10px] text-amber-700">alt {f.alt_target_id.slice(-8)}</span> : null}
        </div>
        <p className="text-muted-foreground mt-0.5">{f.impact_summary}</p>
        {f.used_by && f.used_by !== 'No active dependent records' && f.used_by !== 'No active dependent quote' ? (
          <p className="text-[11px] text-slate-600 mt-0.5">Depends on: {f.used_by}</p>
        ) : null}
        <p className="text-[11px] text-slate-500 mt-0.5"><span className="font-medium">Remediation:</span> {f.remediation}</p>
      </div>
    </div>
  );
}

function GroupCard({ g }) {
  return (
    <div className={`rounded-md border p-3 ${g.investigated ? 'border-border' : 'border-amber-200 bg-amber-50/40'}`}>
      <div className="flex items-center gap-2 mb-2">
        <PriorityBadge priority={g.priority} />
        <p className="text-sm font-semibold">{g.from_entity}.{g.field} → {g.to_entity}</p>
        {!g.investigated && <span className="text-[10px] text-amber-700 font-medium">not fully investigated (sampled)</span>}
      </div>
      <div className="flex flex-wrap gap-3 text-xs mb-2">
        <span className="text-red-700 font-medium">Broken-active: {g.broken_active}</span>
        <span className="text-amber-700 font-medium">Incorrect-mapping: {g.incorrect_mapping}</span>
        <span className="text-blue-700 font-medium">Historical: {g.historical_deletion}</span>
        <span className="text-muted-foreground">Total: {g.total_broken}</span>
      </div>
      {g.investigated && g.affected_sample && g.affected_sample.length > 0 ? (
        <div>
          <p className="text-[11px] text-muted-foreground mb-1">Affected records (sample of {g.affected_sample.length}{g.total_broken > g.affected_sample.length ? ` of ${g.total_broken}` : ''}):</p>
          {g.affected_sample.map((f, i) => <FindingRow key={i} f={f} />)}
        </div>
      ) : g.investigated ? (
        <p className="text-xs text-emerald-700 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> No broken references found.</p>
      ) : (
        <p className="text-xs text-muted-foreground">Source or target entity set was incomplete; rerun when read limits allow a complete pass.</p>
      )}
    </div>
  );
}

export default function DataIntegritySection() {
  const qc = useQueryClient();
  const [expanded, setExpanded] = useState(false);

  const { data: investigations = [], isLoading } = useQuery({
    queryKey: QK,
    queryFn: async () => {
      const page = await base44.entities.DataIntegrityInvestigation.filter({}, { sort: '-created_date', limit: 5 });
      return page.items || [];
    },
  });

  const run = useMutation({
    mutationFn: () => base44.functions.invoke('investigateDataIntegrity', {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: QK }),
  });

  const latest = investigations[0];
  const hasCritical = latest && latest.broken_active_total > 0;

  return (
    <section>
      <div className="flex items-center gap-2 mb-4">
        <span className="h-4 w-1 rounded-full bg-gradient-to-b from-orange-400 to-emerald-400" />
        <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">Data Integrity</h2>
      </div>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <Database className="w-5 h-5 text-primary" />
              <div>
                <CardTitle className="text-base">Production Relationship Integrity</CardTitle>
                <CardDescription className="text-xs">
                  Read-only investigation of broken references affecting active Leads, Quotes, Contracts, Jobs, Customers, Payments and Material Orders.
                </CardDescription>
              </div>
            </div>
            <Button size="sm" disabled={run.isPending} onClick={() => run.mutate()}>
              {run.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldAlert className="w-4 h-4" />}
              Run investigation
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {run.isError && (
            <p className="text-xs text-red-600">Investigation failed: {String(run.error?.message || run.error)}</p>
          )}
          {isLoading ? (
            <p className="text-xs text-muted-foreground">Loading…</p>
          ) : !latest ? (
            <p className="text-xs text-muted-foreground">No investigation has been run yet. Click "Run investigation" to examine production relationship integrity (read-only).</p>
          ) : (
            <>
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${latest.sampled ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                  {latest.sampled ? 'SAMPLED (partial)' : 'COMPLETE'}
                </span>
                {hasCritical && <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-red-100 text-red-700">{latest.broken_active_total} critical</span>}
                <span className="text-[11px] text-muted-foreground">
                  {latest.investigated_at ? new Date(latest.investigated_at).toLocaleString('en-CA') : ''} · by {latest.investigated_by_email}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-md border p-2">
                  <p className="text-[10px] text-muted-foreground uppercase">Broken-active</p>
                  <p className="text-lg font-bold text-red-700">{latest.broken_active_total}</p>
                </div>
                <div className="rounded-md border p-2">
                  <p className="text-[10px] text-muted-foreground uppercase">Incorrect-mapping</p>
                  <p className="text-lg font-bold text-amber-700">{latest.incorrect_mapping_total}</p>
                </div>
                <div className="rounded-md border p-2">
                  <p className="text-[10px] text-muted-foreground uppercase">Historical</p>
                  <p className="text-lg font-bold text-blue-700">{latest.historical_deletion_total}</p>
                </div>
                <div className="rounded-md border p-2">
                  <p className="text-[10px] text-muted-foreground uppercase">Total broken</p>
                  <p className="text-lg font-bold">{latest.broken_total}</p>
                </div>
              </div>

              <div className="rounded-md border bg-muted/30 p-2.5">
                <p className="text-xs leading-relaxed">{latest.summary}</p>
              </div>

              <div className={`space-y-2 ${expanded ? '' : 'max-h-[280px] overflow-hidden'}`}>
                {(latest.groups || []).map((g, i) => <GroupCard key={i} g={g} />)}
              </div>
              {(latest.groups || []).length > 1 && (
                <button className="text-xs text-primary hover:underline" onClick={() => setExpanded((v) => !v)}>
                  {expanded ? 'Show less' : `Show all ${latest.groups.length} groups`}
                </button>
              )}

              {latest.recommendations && latest.recommendations.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-2.5">
                  <p className="text-xs font-semibold text-amber-800 mb-1">Recommended remediation (requires explicit admin approval — no auto-changes)</p>
                  <ul className="list-disc pl-4 text-xs text-amber-800 space-y-0.5">
                    {latest.recommendations.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
      <AddOnLinkReconciliation />
    </section>
  );
}