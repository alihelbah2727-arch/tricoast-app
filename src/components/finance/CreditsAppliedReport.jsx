import React from 'react';
import { Link } from 'react-router-dom';
import { MinusCircle, ExternalLink } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';

const fmt = (n) => (n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Detects sold add-on contracts that contain credit-back line items
 * (service or material items whose name starts with "CREDIT — ").
 */
export function useCreditsApplied() {
  return useQuery({
    queryKey: ['finance-credits-applied'],
    queryFn: async () => {
      const [sold, soldPif, services, materials] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold' }, '-updated_date', 1000),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-updated_date', 500),
        base44.entities.ServiceLineItem.filter({}, '-updated_date', 500),
        base44.entities.MaterialLineItem.filter({}, '-updated_date', 500),
      ]);
      const addOnById = new Map(
        [...sold, ...soldPif]
          .filter((q) => q.is_active !== false && q.parent_quote_id)
          .map((q) => [q.id, q])
      );
      const byQuote = new Map();
      const add = (quoteId, amount) => {
        if (!addOnById.has(quoteId)) return;
        const cur = byQuote.get(quoteId) || { quote: addOnById.get(quoteId), total: 0, count: 0 };
        cur.total += Math.abs(amount || 0);
        cur.count += 1;
        byQuote.set(quoteId, cur);
      };
      services
        .filter((s) => s.line_item_name && s.line_item_name.startsWith('CREDIT — '))
        .forEach((s) => add(s.quote_id, s.total_price));
      materials
        .filter((m) => m.material && m.material.startsWith('CREDIT — '))
        .forEach((m) => add(m.quote_id, (m.unit_price || 0) * (m.quantity || 1)));
      const items = [...byQuote.values()].sort((a, b) => b.total - a.total);
      const totalCredit = items.reduce((sum, i) => sum + i.total, 0);
      return { items, totalCredit, count: items.length };
    },
    staleTime: 60000,
  });
}

export default function CreditsAppliedReport() {
  const { data, isLoading } = useCreditsApplied();
  if (isLoading) return null;
  const { items = [], totalCredit = 0, count = 0 } = data || {};
  if (count === 0) return null;

  return (
    <Card className="p-4 border-indigo-200 bg-indigo-50/40">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-indigo-100">
            <MinusCircle className="w-4 h-4 text-indigo-600" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground flex items-center gap-2">
              Credits Applied
              <Badge className="bg-indigo-600 text-white text-xs px-1.5 py-0">{count}</Badge>
            </p>
            <p className="text-xs text-muted-foreground">Sold add-on contracts with credit-back line items</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold text-indigo-700">${fmt(totalCredit)}</p>
          <p className="text-[11px] text-muted-foreground">total credited</p>
        </div>
      </div>
      <div className="space-y-1 max-h-56 overflow-y-auto">
        {items.map(({ quote, total, count: c }) => (
          <Link
            key={quote.id}
            to={`/quote/${quote.id}`}
            className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white/70 transition-colors"
          >
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium truncate">{quote.customer_name}</p>
              <p className="text-xs text-muted-foreground truncate">
                {quote.quote_number} · {c} credit item{c !== 1 ? 's' : ''}
              </p>
            </div>
            <span className="text-xs font-semibold text-indigo-700 shrink-0">−${fmt(total)}</span>
            <ExternalLink className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          </Link>
        ))}
      </div>
    </Card>
  );
}