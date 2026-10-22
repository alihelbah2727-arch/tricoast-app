import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, ShieldAlert, PackageSearch, AlertOctagon, AlertTriangle, Info, CheckCircle2 } from 'lucide-react';

const QK = ['mli-ref-investigations'];

const CLASS = {
  'active-critical': { label: 'Active-critical', className: 'bg-red-100 text-red-700', icon: AlertOctagon },
  optional: { label: 'Optional', className: 'bg-amber-100 text-amber-700', icon: AlertTriangle },
  'incorrectly-mapped': { label: 'Review (candidate PO)', className: 'bg-purple-100 text-purple-700', icon: AlertTriangle },
  historical: { label: 'Historical', className: 'bg-blue-100 text-blue-700', icon: Info },
};

const ACTION_LABEL = {
  clear: 'Clear material_order_id',
  review: 'Manual review',
  no_action: 'No action (preserve)',
};

function FindingRow({ f }) {
  const c = CLASS[f.classification] || CLASS.historical;
  const Icon = c.icon;
  return (
    <div className="flex items-start gap-2 py-1.5 border-b last:border-0 border-border/50">
      <Icon className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${c.className.replace('bg-', 'text-').replace('100', '600')}`} />
      <div className="min-w-0 flex-1 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${c.className}`}>{c.label}</span>
          <code className="text-[11px] text-muted-foreground truncate">line {f.line_item_id?.slice(-8)}</code>
          <span className="text-muted-foreground">→</span>
          <code className="text-[11px] text-muted-foreground truncate">po {f.material_order_id?.slice(-8)}</code>
          {f.quote_number && <span className="text-[10px] text-slate-600">{f.quote_number} · {f.quote_status}</span>}
        </div>
        <p className="text-muted-foreground mt-0.5">{f.business_impact}</p>
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
          {f.material && <span>material: {f.material}</span>}
          {f.line_total ? <span>line $: {f.line_total}</span> : null}
          {f.is_optional && <span className="text-amber-700">optional</span>}
          {f.is_required && <span className="text-red-700">required</span>}
          {f.po_sent_date && <span>PO sent</span>}
          {f.candidate_po_ids?.length > 0 && <span className="text-purple-700">{f.candidate_po_ids.length} candidate PO(s)</span>}
        </div>
        <p className="text-[11px] text-slate-600 mt-0.5"><span className="font-medium">Recommended:</span> {ACTION_LABEL[f.recommended_action] || f.recommended_action}</p>
      </div>
    </div>
  );
}

export default function MaterialLineItemRefAuditPanel() {
  const qc = useQueryClient();
  const [expanded, setExpanded] = useState(false);

  const { data: investigations = [], isLoading } = useQuery({
    queryKey: QK,
    queryFn: async () => {
      const page = await base44.entities.MaterialLineItemRefInvestigation.filter({}, { sort: '-created_date', limit: 5 });
      return page.items || [];
    },
  });

  const run = useMutation({
    mutationFn: () => base44.functions.invoke('investigateMaterialLineItemRefs', {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: QK }),
  });

  const latest = investigations[0];

  return (
    <section>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <PackageSearch className="w-5 h-5 text-primary" />
              <div>
                <CardTitle className="text-base">MaterialLineItem → MaterialOrder Reference Audit</CardTitle>
                <CardDescription className="text-xs">
                  Complete production audit of line items whose PO has been deleted, with a total-preserving remediation proposal. Read-only — no changes without explicit admin approval.
                </CardDescription>
              </div>
            </div>
            <Button size="sm" disabled={run.isPending} onClick={() => run.mutate()}>
              {run.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldAlert className="w-4 h-4" />}
              Run audit
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {run.isError && (
            <p className="text-xs text-red-600">Audit failed: {String(run.error?.message || run.error)}</p>
          )}
          {isLoading ? (
            <p className="text-xs text-muted-foreground">Loading…</p>
          ) : !latest ? (
            <p className="text-xs text-muted-foreground">No audit has been run yet. Click "Run audit" to examine every MaterialLineItem → MaterialOrder reference (read-only).</p>
          ) : (
            <>
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${latest.sampled ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                  {latest.sampled ? 'SAMPLED (partial)' : 'COMPLETE'}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {latest.investigated_at ? new Date(latest.investigated_at).toLocaleString('en-CA') : ''} · by {latest.investigated_by_email}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-md border p-2">
                  <p className="text-[10px] text-muted-foreground uppercase">Active-critical</p>
                  <p className="text-lg font-bold text-red-700">{latest.active_critical_count || 0}</p>
                </div>
                <div className="rounded-md border p-2">
                  <p className="text-[10px] text-muted-foreground uppercase">Optional</p>
                  <p className="text-lg font-bold text-amber-700">{latest.optional_count || 0}</p>
                </div>
                <div className="rounded-md border p-2">
                  <p className="text-[10px] text-muted-foreground uppercase">Review (candidate PO)</p>
                  <p className="text-lg font-bold text-purple-700">{latest.incorrectly_mapped_count || 0}</p>
                </div>
                <div className="rounded-md border p-2">
                  <p className="text-[10px] text-muted-foreground uppercase">Historical (no action)</p>
                  <p className="text-lg font-bold text-blue-700">{latest.historical_count || 0}</p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-md border p-2 bg-emerald-50/40">
                  <p className="text-[10px] text-muted-foreground uppercase">Clear (recommended)</p>
                  <p className="text-base font-bold text-emerald-700">{latest.clear_recommended || 0}</p>
                </div>
                <div className="rounded-md border p-2 bg-purple-50/40">
                  <p className="text-[10px] text-muted-foreground uppercase">Review</p>
                  <p className="text-base font-bold text-purple-700">{latest.review_required || 0}</p>
                </div>
                <div className="rounded-md border p-2">
                  <p className="text-[10px] text-muted-foreground uppercase">No action</p>
                  <p className="text-base font-bold">{latest.no_action_count || 0}</p>
                </div>
              </div>

              <div className="rounded-md border bg-muted/30 p-2.5">
                <p className="text-xs leading-relaxed">{latest.summary}</p>
              </div>

              {latest.findings && latest.findings.length > 0 && (
                <div>
                  <p className="text-[11px] text-muted-foreground mb-1">
                    Findings ({latest.findings.length}{latest.total_broken > latest.findings.length ? ` of ${latest.total_broken}` : ''}):
                  </p>
                  <div className={`space-y-0 ${expanded ? '' : 'max-h-[320px] overflow-hidden'}`}>
                    {latest.findings.map((f, i) => <FindingRow key={i} f={f} />)}
                  </div>
                  {latest.findings.length > 6 && (
                    <button className="text-xs text-primary hover:underline mt-1" onClick={() => setExpanded((v) => !v)}>
                      {expanded ? 'Show less' : `Show all ${latest.findings.length} findings`}
                    </button>
                  )}
                </div>
              )}
              {latest.findings && latest.findings.length === 0 && (
                <p className="text-xs text-emerald-700 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> No broken MaterialLineItem → MaterialOrder references found.</p>
              )}

              {latest.recommendations && latest.recommendations.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-2.5">
                  <p className="text-xs font-semibold text-amber-800 mb-1">Remediation proposal (requires explicit admin approval — no auto-changes, no totals change)</p>
                  <ul className="list-disc pl-4 text-xs text-amber-800 space-y-0.5">
                    {latest.recommendations.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </section>
  );
}