import React from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Link2, ChevronRight, Clock, CheckCircle2 } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { summarizeAddOns, addOnScopeChangeLines, addOnKind, isCommittedAddOn } from '@/lib/addOnRollup';

const KIND_LABEL = { afs: 'AFS', credit: 'Credit', addon: 'Add-on' };

/**
 * The main job's view of its linked add-on contracts.
 *
 * Original value + approved changes − credits = revised job value, then each
 * linked add-on with its own contract number, status and scope changes. Only
 * signed add-ons move the revised value; a draft or rejected one is listed as
 * "not committed" and contributes nothing, so it can never inflate the job.
 */
export default function LinkedAddOnsSection({ quote, childAddOnQuotes = [] }) {
  const children = (childAddOnQuotes || []).filter((c) => c && c.is_deleted !== true);
  if (!quote || children.length === 0) return null;

  const rollup = summarizeAddOns(children, quote.total || 0);
  const money = (v) => formatCurrency(Math.abs(Number(v) || 0));

  return (
    <Card className="p-5">
      <div className="flex items-center gap-2">
        <Link2 className="w-4 h-4 text-primary" />
        <h3 className="text-sm font-semibold text-foreground">Linked add-on contracts</h3>
        <span className="text-xs text-muted-foreground">
          {rollup.committed_count} committed
          {rollup.pending_count > 0 ? ` · ${rollup.pending_count} not committed` : ''}
        </span>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border bg-background p-3">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Original job value</p>
          <p className="text-lg font-bold text-foreground">{money(rollup.original_value)}</p>
        </div>
        <div className="rounded-lg border bg-background p-3">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Approved changes</p>
          <p className="text-lg font-bold text-emerald-700">+{money(rollup.approved_changes_amount)}</p>
        </div>
        <div className="rounded-lg border bg-background p-3">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Credits</p>
          <p className="text-lg font-bold text-amber-700">−{money(rollup.credits_amount)}</p>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-background p-3">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Revised job value</p>
          <p className="text-lg font-bold text-emerald-700">{money(rollup.revised_value)}</p>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        {children.map((child) => {
          const committed = isCommittedAddOn(child);
          const changes = addOnScopeChangeLines(child);
          const kind = addOnKind(child);
          return (
            <div key={child.id} className="rounded-lg border bg-background p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Link to={`/quote/${child.id}`} className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-primary hover:underline">
                  {child.quote_number || 'Add-on'}
                  <ChevronRight className="w-3 h-3" />
                </Link>
                {kind && <span className="rounded border border-border px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">{KIND_LABEL[kind]}</span>}
                <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${committed ? 'bg-emerald-100 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>
                  {child.status || 'Draft'}
                </span>
                <span className="text-[11px] text-muted-foreground inline-flex items-center gap-1">
                  {committed ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> : <Clock className="w-3 h-3" />}
                  {committed ? 'Counts toward job value' : 'Not committed — no change to job value'}
                </span>
                <span className={`ml-auto text-sm font-bold ${(child.total || 0) < 0 ? 'text-amber-700' : 'text-foreground'}`}>
                  {(child.total || 0) < 0 ? '−' : ''}{money(child.total)}
                </span>
              </div>

              {changes.length > 0 && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Scope changes ({changes.length})
                  </summary>
                  <ul className="mt-1.5 space-y-1">
                    {changes.slice(0, 40).map((line, i) => (
                      <li key={i} className="text-xs text-muted-foreground">{line}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-[11px] text-muted-foreground">
        Each add-on keeps its own contract number, document, signature and status. Scope changes are listed for the team to review — no schedule, order or assignment is created automatically.
      </p>
    </Card>
  );
}