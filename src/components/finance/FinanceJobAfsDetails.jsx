import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Loader2, Layers, ExternalLink } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { isAfsQuote } from '@/lib/jobAfsRollup';
import ScopeChangePanel from '@/components/shared/ScopeChangePanel';
import PMAfsChangesPanel from '@/components/pm/tree/PMAfsChangesPanel';

/**
 * Expanded detail for one main job in the Subcontractor Payments table: the AFS /
 * add-on contracts that roll into the job, the after-sold scope note, and the
 * scope + material lines each change order carries. Read-only — the change order
 * owns its own lines.
 */
export default function FinanceJobAfsDetails({ quoteId, addOnQuotes = [] }) {
  const { data: parent } = useQuery({
    queryKey: ['finance-job-parent', quoteId],
    queryFn: () => base44.entities.Quote.get(quoteId),
    enabled: !!quoteId,
    staleTime: 60000,
    refetchOnWindowFocus: false,
  });

  const { data: afsQuotes = [], isLoading } = useQuery({
    queryKey: ['finance-job-afs-changes', quoteId],
    queryFn: async () => {
      const children = await base44.entities.Quote.filter({ parent_quote_id: quoteId });
      return (children || []).filter((q) => q && !q.is_deleted && isAfsQuote(q));
    },
    enabled: !!quoteId,
    staleTime: 60000,
    refetchOnWindowFocus: false,
  });

  const contracts = useMemo(() => addOnQuotes.filter((q) => q.quoteNumber), [addOnQuotes]);
  const afsTotal = contracts.reduce((sum, q) => sum + (Number(q.total) || 0), 0);

  return (
    <div className="bg-muted/20 border-t px-4 py-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1">
          <Layers className="w-3.5 h-3.5" /> AFS &amp; Add-on Contracts
        </p>
        {contracts.length > 0 && (
          <span className="text-[11px] text-muted-foreground">
            {contracts.length} contract{contracts.length !== 1 ? 's' : ''} rolled in ·{' '}
            <span className="font-semibold text-foreground">{formatCurrency(afsTotal)}</span>
          </span>
        )}
      </div>

      {contracts.length === 0 ? (
        <p className="text-xs text-muted-foreground">No AFS or add-on contracts on this job.</p>
      ) : (
        <div className="rounded-lg border overflow-hidden bg-card">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-muted-foreground border-b">
                <th className="px-2.5 py-1.5 font-medium">Contract</th>
                <th className="px-2.5 py-1.5 font-medium">Type</th>
                <th className="px-2.5 py-1.5 font-medium">Status</th>
                <th className="px-2.5 py-1.5 font-medium text-right">Amount</th>
                <th className="px-2.5 py-1.5"></th>
              </tr>
            </thead>
            <tbody>
              {contracts.map((q, i) => (
                <tr key={`${q.quoteNumber}-${i}`} className="border-b last:border-0">
                  <td className="px-2.5 py-1.5 font-mono text-primary">{q.quoteNumber}</td>
                  <td className="px-2.5 py-1.5 text-muted-foreground">{q.renovationType || '—'}</td>
                  <td className="px-2.5 py-1.5 text-muted-foreground">{q.status || '—'}</td>
                  <td className={`px-2.5 py-1.5 text-right font-semibold ${(Number(q.total) || 0) < 0 ? 'text-red-600' : ''}`}>
                    {formatCurrency(Number(q.total) || 0)}
                  </td>
                  <td className="px-2.5 py-1.5 text-right">
                    {q.quoteId && (
                      <Link to={`/quote/${q.quoteId}`} className="text-[11px] text-primary inline-flex items-center gap-1 hover:underline">
                        Open <ExternalLink className="w-3 h-3" />
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ScopeChangePanel quote={parent} />

      {isLoading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading change order scope…
        </div>
      ) : (
        <PMAfsChangesPanel afsQuotes={afsQuotes} title="Change Order Scope" />
      )}
    </div>
  );
}