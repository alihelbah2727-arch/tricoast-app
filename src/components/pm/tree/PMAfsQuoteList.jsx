import React from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';
import { STATUS_CONFIG, formatCurrency } from '@/lib/quoteUtils';

/**
 * The AFS change orders raised on a job, in every status — a change order still
 * pending approval is part of the job and must be visible to the project
 * manager, not only the ones that have already been sold.
 */
export default function PMAfsQuoteList({ afsQuotes = [] }) {
  const rows = (afsQuotes || []).filter(q => q?.id);
  if (rows.length === 0) return null;

  return (
    <div className="rounded-lg border border-border overflow-hidden bg-card">
      <div className="px-2.5 py-1.5 border-b bg-purple-50 text-purple-700">
        <span className="text-[11px] font-semibold uppercase tracking-wide">
          AFS change orders ({rows.length})
        </span>
      </div>
      <div className="divide-y divide-border/50">
        {rows.map(q => {
          const cfg = STATUS_CONFIG[q.status] || STATUS_CONFIG['Pending'];
          return (
            <div key={q.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
              <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                <AddOnTypeBadge quote={q} />
                <span className="font-mono text-xs">{q.quote_number || '—'}</span>
                <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${cfg.bg} ${cfg.text}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                  {q.status || 'Pending'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-semibold">{formatCurrency(Number(q.total) || 0)}</span>
                <Link
                  to={`/quote/${q.id}`}
                  className="text-muted-foreground hover:text-foreground"
                  title="Open change order"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}