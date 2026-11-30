import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowRight, X } from 'lucide-react';
import { formatCurrency } from '@/lib/reportingCurrency';
import { formatPersonName } from '@/lib/displayName';

const PREVIEW_ROWS = 12;

/**
 * The records a Reporting KPI is made of, opened inline under the tiles.
 * Quote rows link straight to the job so a figure can be verified and followed
 * up without leaving the overview; the list uses the same filters as the KPI.
 */
export default function KpiRecordDrilldown({ title, total, rows = [], kind = 'quote', onClose, onOpenFull }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? rows : rows.slice(0, PREVIEW_ROWS);
  const complete = rows.length === total;
  const amountTotal = rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const noun = kind === 'lead' ? 'lead' : 'job';

  return (
    <Card className="p-5 ring-1 ring-primary/20 bg-muted/20">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {complete
              ? `${total} matching ${noun}${total === 1 ? '' : 's'}`
              : `Showing the latest ${rows.length} of ${total} matching ${noun}s`}
            {kind === 'quote' && complete && total > 0 && ` · ${formatCurrency(amountTotal)} in total`}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onOpenFull && (
            <Button variant="ghost" size="sm" onClick={onOpenFull} className="gap-1 px-2 text-primary hover:text-primary">
              Full report <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onClose} className="gap-1 px-2">
            <X className="w-4 h-4" /> Close
          </Button>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">No matching records for these filters.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-muted-foreground border-b">
                  <th className="text-left font-medium py-2 pr-3">{kind === 'lead' ? 'Lead' : 'Job'}</th>
                  <th className="text-left font-medium py-2 px-3">Status</th>
                  <th className="text-left font-medium py-2 px-3">{kind === 'lead' ? 'Created' : 'Date'}</th>
                  <th className="text-left font-medium py-2 px-3">{kind === 'lead' ? 'Region / Type' : 'Consultant / Region'}</th>
                  <th className="text-right font-medium py-2 pl-3">{kind === 'lead' ? 'Phone' : 'Amount'}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((row) => (
                  <tr key={row.id} className="align-top hover:bg-background/60">
                    <td className="py-2 pr-3">
                      {kind === 'quote' ? (
                        <Link to={`/quote/${row.id}`} className="block hover:text-primary">
                          <span className="font-medium tabular-nums">{row.quote_number || '—'}</span>
                          <span className="block text-xs text-muted-foreground truncate max-w-[220px]">{row.customer_name}</span>
                        </Link>
                      ) : (
                        <>
                          <span className="font-medium tabular-nums">{row.lead_number || '—'}</span>
                          <span className="block text-xs text-muted-foreground truncate max-w-[220px]">{row.customer_name}</span>
                        </>
                      )}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">{row.status || '—'}</td>
                    <td className="py-2 px-3 whitespace-nowrap text-muted-foreground">{row.date || '—'}</td>
                    <td className="py-2 px-3">
                      <span className="block truncate max-w-[200px]">{kind === 'lead' ? row.region || '—' : formatPersonName(row.sales_rep_name) || '—'}</span>
                      <span className="block text-xs text-muted-foreground truncate max-w-[200px]">
                        {kind === 'lead' ? row.lead_type || '' : row.region || ''}
                      </span>
                    </td>
                    <td className="py-2 pl-3 text-right whitespace-nowrap tabular-nums">
                      {kind === 'lead' ? row.phone || '—' : formatCurrency(row.amount || 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > PREVIEW_ROWS && (
            <div className="mt-3 flex justify-center">
              <Button variant="outline" size="sm" onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'Show less' : `Show all ${rows.length} records`}
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}