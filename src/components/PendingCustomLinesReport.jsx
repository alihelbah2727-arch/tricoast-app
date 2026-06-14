import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Clock, AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { formatDistance } from 'date-fns';
import { formatCurrency } from '@/lib/quoteUtils';
import { useNavigate } from 'react-router-dom';

export default function PendingCustomLinesReport() {
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);

  const { data: pendingLines = [], isLoading } = useQuery({
    queryKey: ['pendingCustomLines'],
    queryFn: () => base44.entities.ServiceLineItem.filter({ is_custom: true, approval_status: 'Pending' }, '-created_date', 100),
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['quotesForPending'],
    queryFn: () => base44.entities.Quote.list('-created_date', 500),
    enabled: !!pendingLines.length,
  });

  const quotesMap = useMemo(() => {
    const map = {};
    quotes.forEach(q => { map[q.id] = q; });
    return map;
  }, [quotes]);

  if (isLoading) {
    return (
      <Card className="p-4 mb-6">
        <div className="flex justify-center py-4">
          <div className="w-6 h-6 border-3 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      </Card>
    );
  }

  if (pendingLines.length === 0) return null;

  return (
    <Card className="p-4 mb-6 border-amber-200 bg-amber-50">
      <div className="flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-amber-600 mt-0.5 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <button
            className="flex items-center gap-2 w-full text-left mb-3"
            onClick={() => setCollapsed(c => !c)}
          >
            <h3 className="font-semibold text-amber-900">Pending Custom Line Items ({pendingLines.length})</h3>
            {collapsed
              ? <ChevronDown className="w-4 h-4 text-amber-600 ml-auto" />
              : <ChevronUp className="w-4 h-4 text-amber-600 ml-auto" />
            }
          </button>
          {!collapsed && (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {pendingLines.map(line => {
                const quote = quotesMap[line.quote_id];
                const waitingTime = formatDistance(new Date(line.created_date), new Date(), { addSuffix: true });
                return (
                  <div key={line.id} className="flex items-center justify-between p-2 bg-white rounded border border-amber-100 text-sm">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-amber-900 truncate">{line.line_item_name}</p>
                      <p className="text-xs text-amber-700">
                        {quote?.customer_name || 'Unknown'} • Quote {quote?.quote_number || '—'}
                      </p>
                      <div className="flex items-center gap-1 text-xs text-amber-600 mt-1">
                        <Clock className="w-3 h-3" />
                        {waitingTime}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 ml-2 flex-shrink-0">
                      <p className="font-semibold text-amber-900">{formatCurrency(line.unit_price)}</p>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs h-7 border-amber-300 hover:bg-amber-100"
                        onClick={() => navigate('/approvals')}
                      >
                        Review
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}