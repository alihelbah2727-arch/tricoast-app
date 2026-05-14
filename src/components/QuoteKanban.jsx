import React, { useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Link } from 'react-router-dom';
import { formatCurrency } from '@/lib/quoteUtils';

const KANBAN_STATUSES = [
  { status: 'Pending', color: 'bg-amber-50 border-amber-200', textColor: 'text-amber-700' },
  { status: 'Sent', color: 'bg-blue-50 border-blue-200', textColor: 'text-blue-700' },
  { status: 'Ready for Scheduling', color: 'bg-purple-50 border-purple-200', textColor: 'text-purple-700' },
  { status: 'Sold', color: 'bg-emerald-50 border-emerald-200', textColor: 'text-emerald-700' },
];

export default function QuoteKanban({ quotes, onQuoteClick }) {
  const groupedByStatus = useMemo(() => {
    const groups = {};
    KANBAN_STATUSES.forEach(s => { groups[s.status] = []; });
    quotes.filter(q => q.is_active !== false).forEach(q => {
      if (groups[q.status]) groups[q.status].push(q);
    });
    return groups;
  }, [quotes]);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      {KANBAN_STATUSES.map(({ status, color, textColor }) => {
        const cards = groupedByStatus[status] || [];
        return (
          <div key={status} className="flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <h3 className={`font-semibold text-sm ${textColor}`}>{status}</h3>
              <Badge variant="secondary">{cards.length}</Badge>
            </div>
            <div className="space-y-2 flex-1">
              {cards.length === 0 ? (
                <div className={`p-4 text-center rounded-lg border-2 border-dashed ${color}`}>
                  <p className="text-xs text-muted-foreground">No quotes</p>
                </div>
              ) : (
                cards.map(q => (
                  <Link
                    key={q.id}
                    to={`/quote/${q.id}`}
                    className={`block p-3 rounded-lg border-2 ${color} hover:shadow-md transition-shadow cursor-pointer`}
                  >
                    <p className="text-xs font-mono font-semibold text-primary mb-1">{q.quote_number}</p>
                    <p className="text-sm font-medium text-foreground line-clamp-2">{q.customer_name}</p>
                    <p className="text-xs text-muted-foreground mt-2">{q.renovation_type}</p>
                    <p className="text-xs font-semibold text-foreground mt-2">{formatCurrency(q.total)}</p>
                  </Link>
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}