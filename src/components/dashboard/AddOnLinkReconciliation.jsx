import React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, Link2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { formatCurrency } from '@/lib/quoteUtils';

const QK = ['addon-link-reviews'];

/**
 * Add-on parent-link reconciliation (admin).
 *
 * Links existing add-on contracts to their main job only when exactly one main
 * job matches; anything ambiguous is reported and left untouched. Only the
 * add-on's parent link is ever written — no money, status, order, schedule or
 * history is changed.
 */
export default function AddOnLinkReconciliation() {
  const qc = useQueryClient();

  const { data: runs = [], isLoading } = useQuery({
    queryKey: QK,
    queryFn: async () => {
      const page = await base44.entities.AddOnLinkReview.filter({}, { sort: '-created_date', limit: 3 });
      return page.items || [];
    },
  });

  const run = useMutation({
    mutationFn: (dryRun) => base44.functions.invoke('reconcileAddOnLinks', { dry_run: dryRun }),
    onSuccess: () => qc.invalidateQueries({ queryKey: QK }),
  });

  const latest = runs[0];
  const result = run.data?.data;
  const ambiguous = result?.ambiguous || latest?.ambiguous || [];

  return (
    <Card className="mt-4">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link2 className="w-5 h-5 text-primary" />
            <div>
              <CardTitle className="text-base">Add-on contract links</CardTitle>
              <CardDescription className="text-xs">
                Attach add-on / AFS change-order contracts to their main job. One job, one value — add-ons are never counted as separate jobs.
              </CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={run.isPending} onClick={() => run.mutate(true)}>
              {run.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <AlertTriangle className="w-4 h-4" />}
              Check only
            </Button>
            <Button size="sm" disabled={run.isPending} onClick={() => run.mutate(false)}>
              {run.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              Link unambiguous
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {run.isError && <p className="text-xs text-red-600">Reconciliation failed: {String(run.error?.message || run.error)}</p>}

        {isLoading ? (
          <p className="text-xs text-muted-foreground">Loading…</p>
        ) : !latest ? (
          <p className="text-xs text-muted-foreground">
            No reconciliation has run yet. "Check only" reports what would change and writes nothing.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-md border p-2">
                <p className="text-[10px] text-muted-foreground uppercase">Examined</p>
                <p className="text-lg font-bold">{latest.scanned}</p>
              </div>
              <div className="rounded-md border p-2">
                <p className="text-[10px] text-muted-foreground uppercase">Already linked</p>
                <p className="text-lg font-bold text-emerald-700">{latest.already_linked_count}</p>
              </div>
              <div className="rounded-md border p-2">
                <p className="text-[10px] text-muted-foreground uppercase">{latest.dry_run ? 'Would link' : 'Linked'}</p>
                <p className="text-lg font-bold text-emerald-700">{latest.linked_count}</p>
              </div>
              <div className="rounded-md border p-2">
                <p className="text-[10px] text-muted-foreground uppercase">Needs review</p>
                <p className="text-lg font-bold text-amber-700">{latest.ambiguous_count}</p>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {latest.summary} · {latest.run_at ? new Date(latest.run_at).toLocaleString('en-CA') : ''}
            </p>

            {ambiguous.length > 0 && (
              <div className="space-y-2">
                {ambiguous.slice(0, 6).map((a) => (
                  <div key={a.addon_id} className="rounded-md border border-amber-200 bg-amber-50 p-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/quote/${a.addon_id}`} className="font-mono text-xs font-semibold text-primary hover:underline">
                        {a.addon_number || a.addon_id}
                      </Link>
                      <span className="text-xs">{a.customer_name}</span>
                      <span className="text-xs text-muted-foreground">{formatCurrency(a.total)}</span>
                      {a.status && <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">{a.status}</span>}
                    </div>
                    <p className="mt-1 text-[11px] text-amber-800">{a.reason}</p>
                    {a.candidate_parents?.length > 0 && (
                      <p className="mt-1 text-[11px] text-amber-700">
                        Candidates: {a.candidate_parents.map((c) => c.quote_number).filter(Boolean).join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}