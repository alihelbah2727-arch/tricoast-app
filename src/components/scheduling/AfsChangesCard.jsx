import React from 'react';
import { format } from 'date-fns';
import { FilePlus2, ExternalLink } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import { formatCurrency } from '@/lib/quoteUtils';
import { afsRollup } from '@/lib/jobAfsRollup';

/**
 * The AFS changes on a job, shown inside the parent job.
 *
 * Scheduling works the job, not the change order, so this card lists each AFS
 * change with its amount and rolls the AFS amounts into the job's contract
 * total. Each row still opens its own AFS scope, keeping the underlying record
 * reachable for traceability.
 */
export default function AfsChangesCard({ parentQuote, changes = [], onOpenScope, title = 'AFS Changes' }) {
  const { user } = useAuth();
  const { count, afsTotal, contractTotal } = afsRollup(parentQuote, changes);
  if (count === 0) return null;
  const showAmounts = user?.role !== 'data_admin' && user?.role !== 'user';

  return (
    <Card className="p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FilePlus2 className="w-4 h-4 text-purple-500" />
          <span className="text-xs font-semibold">{title}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 font-semibold">
            {count}
          </span>
        </div>
        {showAmounts && (
          <span className={`text-xs font-semibold ${afsTotal < 0 ? 'text-red-600' : 'text-foreground'}`}>
            {formatCurrency(afsTotal)}
          </span>
        )}
      </div>

      <ul className="mt-2 divide-y">
        {changes.map((c) => {
          const when = c.sold_date || c.created_date;
          return (
            <li key={c.id} className="flex items-center justify-between gap-2 py-1.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] font-bold text-primary">{c.quote_number || '—'}</span>
                  {when && <span className="text-[10px] text-muted-foreground">{format(new Date(when), 'MMM d, yyyy')}</span>}
                </div>
                <p className="text-[11px] text-muted-foreground truncate">{c.renovation_type || 'AFS Add-on'}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {showAmounts && (
                  <span className={`text-xs font-medium ${Number(c.total) < 0 ? 'text-red-600' : 'text-foreground'}`}>
                    {formatCurrency(c.total)}
                  </span>
                )}
                {onOpenScope && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-1.5 text-[10px] gap-1 text-muted-foreground hover:text-primary"
                    onClick={() => onOpenScope(c)}
                    title={`Open the AFS scope for ${c.quote_number || 'this change'}`}
                  >
                    <ExternalLink className="w-3 h-3" /> Scope
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {showAmounts && (
        <div className="mt-2 pt-2 border-t flex items-center justify-between text-xs">
          <span className="font-semibold">Job total incl. AFS</span>
          <span className="font-bold text-primary">{formatCurrency(contractTotal)}</span>
        </div>
      )}
    </Card>
  );
}