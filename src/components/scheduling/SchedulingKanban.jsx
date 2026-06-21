import React from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CalendarClock, User, MapPin, Wrench, AlertTriangle, CheckCircle2, Clock, ArrowRight } from 'lucide-react';
import { format } from 'date-fns';
import StatusPill from '@/components/StatusPill';
import SchedulingReadinessBadge from '@/components/scheduling/SchedulingReadinessBadge';

const COLUMNS = [
  { id: 'new', title: 'New', color: 'bg-slate-100 border-slate-200' },
  { id: 'pending', title: 'Pending', color: 'bg-blue-50 border-blue-200' },
  { id: 'sent', title: 'Sent', color: 'bg-amber-50 border-amber-200' },
  { id: 'sold', title: 'Sold', color: 'bg-emerald-50 border-emerald-200' },
];

const STATUS_TO_COLUMN = {
  'New': 'new',
  'Pending': 'pending',
  'Sent': 'sent',
  'Sold': 'sold',
  'Sold Paid in Full': 'sold',
};

export default function SchedulingKanban({ quotes, servicesByQuote, onQuoteClick, onMarkActioned }) {
  const quotesByStatus = quotes.reduce((acc, q) => {
    const col = STATUS_TO_COLUMN[q.status] || 'new';
    if (!acc[col]) acc[col] = [];
    acc[col].push(q);
    return acc;
  }, {});

  return (
    <div className="flex gap-4 overflow-x-auto pb-4">
      {COLUMNS.map(col => {
        const colQuotes = quotesByStatus[col.id] || [];
        const needsActionCount = colQuotes.filter(q => !q.scheduling_notified).length;
        
        return (
          <div
            key={col.id}
            className={`flex-shrink-0 w-80 rounded-xl border-2 ${col.color} p-3`}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-sm">{col.title}</h3>
              <Badge variant="outline" className="text-xs">
                {colQuotes.length}
              </Badge>
            </div>
            
            {needsActionCount > 0 && (
              <div className="mb-2 flex items-center gap-1 text-xs text-amber-700 bg-amber-100 px-2 py-1 rounded">
                <AlertTriangle className="w-3 h-3" />
                {needsActionCount} needs action
              </div>
            )}

            <div className="space-y-2 max-h-[600px] overflow-y-auto">
              {colQuotes.map(q => {
                const isStale = !q.scheduling_notified && q.updated_date && 
                  (new Date() - new Date(q.updated_date)) / (1000 * 60 * 60) > 48;
                
                return (
                  <Card
                    key={q.id}
                    className={`p-3 cursor-pointer hover:shadow-md transition-all ${
                      isStale ? 'border-2 border-amber-400 bg-amber-50/50' : ''
                    }`}
                    onClick={() => onQuoteClick?.(q.id)}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-mono text-primary font-semibold truncate">
                          {q.quote_number}
                        </p>
                        <p className="text-sm font-semibold truncate">{q.customer_name}</p>
                      </div>
                      {!q.scheduling_notified && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onMarkActioned?.(q);
                          }}
                          className="shrink-0 p-1 hover:bg-muted rounded"
                          title="Mark as actioned"
                        >
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        </button>
                      )}
                    </div>

                    <div className="space-y-1 text-xs text-muted-foreground">
                      {q.renovation_type && (
                        <div className="flex items-center gap-1">
                          <Wrench className="w-3 h-3" />
                          <span className="truncate">{q.renovation_type}</span>
                        </div>
                      )}
                      {q.sales_rep_name && (
                        <div className="flex items-center gap-1">
                          <User className="w-3 h-3" />
                          <span className="truncate">{q.sales_rep_name}</span>
                        </div>
                      )}
                      {q.region && (
                        <div className="flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          <span className="truncate">{q.region}</span>
                        </div>
                      )}
                      {q.updated_date && (
                        <div className="flex items-center gap-1">
                          <CalendarClock className="w-3 h-3" />
                          <span>{format(new Date(q.updated_date), 'MMM d')}</span>
                        </div>
                      )}
                    </div>

                    {isStale && (
                      <div className="mt-2 flex items-center gap-1 text-xs text-amber-700 bg-amber-100 px-1.5 py-1 rounded">
                        <AlertTriangle className="w-3 h-3" />
                        Stale ({Math.round((new Date() - new Date(q.updated_date)) / (1000 * 60 * 60))}h)
                      </div>
                    )}

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <SchedulingReadinessBadge quote={q} size="sm" />
                      {!q.scheduling_notified && (
                        <Clock className="w-3 h-3 text-amber-500" />
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}