import React from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Calendar, MapPin, Wrench, User, Clock } from 'lucide-react';
import { format } from 'date-fns';
import StatusPill from '@/components/StatusPill';

const STATUS_COLUMNS = [
  { id: 'New', label: 'New', color: 'bg-slate-100 border-slate-200' },
  { id: 'In Progress', label: 'In Progress', color: 'bg-blue-50 border-blue-200' },
  { id: 'Pending', label: 'Pending', color: 'bg-amber-50 border-amber-200' },
  { id: 'Sold', label: 'Sold', color: 'bg-emerald-50 border-emerald-200' },
  { id: 'Lost', label: 'Lost', color: 'bg-red-50 border-red-200' },
];

export default function KanbanBoard({ quotes }) {
  const quotesByStatus = quotes.reduce((acc, quote) => {
    const status = quote.status || 'New';
    if (!acc[status]) acc[status] = [];
    acc[status].push(quote);
    return acc;
  }, {});

  return (
    <div className="flex gap-4 overflow-x-auto pb-4">
      {STATUS_COLUMNS.map(column => {
        const columnQuotes = quotesByStatus[column.id] || [];
        return (
          <div
            key={column.id}
            className={`flex-shrink-0 w-80 rounded-xl border-2 ${column.color} p-3`}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-sm">{column.label}</h3>
              <Badge variant="outline" className="text-xs">
                {columnQuotes.length}
              </Badge>
            </div>
            
            <div className="space-y-2">
              {columnQuotes.length === 0 ? (
                <div className="text-center py-8 text-xs text-muted-foreground">
                  No projects
                </div>
              ) : (
                columnQuotes.map(quote => (
                  <Card
                    key={quote.id}
                    className="p-3 bg-card border shadow-sm hover:shadow-md transition-shadow cursor-pointer"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono text-primary font-semibold">
                          {quote.quote_number}
                        </span>
                        <StatusPill status={quote.status} />
                      </div>
                      
                      <h4 className="font-semibold text-sm truncate">
                        {quote.customer_name}
                      </h4>
                      
                      {quote.renovation_type && (
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Wrench className="w-3 h-3" />
                          <span className="truncate">{quote.renovation_type}</span>
                        </div>
                      )}
                      
                      {quote.region && (
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <MapPin className="w-3 h-3" />
                          <span className="truncate">{quote.region}</span>
                        </div>
                      )}
                      
                      {quote.sales_rep_name && (
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <User className="w-3 h-3" />
                          <span className="truncate">{quote.sales_rep_name}</span>
                        </div>
                      )}
                      
                      {quote.updated_date && (
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Clock className="w-3 h-3" />
                          <span>
                            {format(new Date(quote.updated_date), 'MMM d, yyyy')}
                          </span>
                        </div>
                      )}
                    </div>
                  </Card>
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}