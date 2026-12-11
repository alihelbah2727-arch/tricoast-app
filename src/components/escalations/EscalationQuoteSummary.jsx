import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { formatCurrency } from '@/lib/quoteUtils';
import { ExternalLink, Wrench, Package } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';

const STATUS_COLORS = {
  New: 'bg-slate-100 text-slate-600',
  Pending: 'bg-amber-50 text-amber-700',
  Sent: 'bg-blue-50 text-blue-700',
  Sold: 'bg-emerald-50 text-emerald-700',
  'Sold Paid in Full': 'bg-emerald-100 text-emerald-800',
  'Ready for Scheduling': 'bg-purple-50 text-purple-700',
  Merged: 'bg-slate-100 text-slate-500',
};

export default function EscalationQuoteSummary({ quoteId }) {
  const navigate = useNavigate();

  const { data: quotes = [] } = useQuery({
    queryKey: ['quote-summary', quoteId],
    queryFn: () => base44.entities.Quote.filter({ id: quoteId }),
    enabled: !!quoteId,
  });

  const { data: serviceLines = [] } = useQuery({
    queryKey: ['escalation-services', quoteId],
    queryFn: () => base44.entities.ServiceLineItem.filter({
      quote_id: quoteId,
      is_optional: { $ne: true },
      line_item_name: { $ne: '' },
    }),
    enabled: !!quoteId,
  });

  const { data: materialLines = [] } = useQuery({
    queryKey: ['escalation-materials', quoteId],
    queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: quoteId, material: { $ne: '' } }),
    enabled: !!quoteId,
  });

  // All quotes for this customer to show renovation history
  const quote = quotes[0];
  const { data: allCustomerQuotes = [] } = useQuery({
    queryKey: ['customer-quote-history', quote?.customer_name],
    queryFn: () => base44.entities.Quote.filter({ customer_name: quote.customer_name, id: { $ne: quoteId } }),
    enabled: !!quote?.customer_name,
  });

  if (!quoteId) return null;

  if (!quote) {
    return (
      <div className="bg-muted/30 rounded-lg p-4 animate-pulse">
        <div className="h-4 bg-muted rounded w-1/2 mb-2" />
        <div className="h-3 bg-muted rounded w-3/4" />
      </div>
    );
  }

  const validServices = serviceLines;
  const validMaterials = materialLines;

  // Group services by type
  const grouped = {};
  validServices.forEach(s => {
    const key = s.service_type || s.category || 'Other';
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(s);
  });

  const otherQuotes = allCustomerQuotes;

  return (
    <div className="border-l-2 border-primary/20 pl-4 space-y-4">
      {/* Quote Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-sm font-bold text-primary">{quote.quote_number}</span>
            <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[quote.status] || 'bg-muted text-muted-foreground'}`}>{quote.status}</span>
            {quote.renovation_type && (
              <span className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full">{quote.renovation_type}</span>
            )}
          </div>
          {quote.quote_date && (
            <p className="text-xs text-muted-foreground mt-1">Quoted: {format(new Date(quote.quote_date), 'MMM d, yyyy')}</p>
          )}
        </div>
        <button
          onClick={() => navigate(`/quote/${quoteId}`)}
          className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-medium shrink-0"
        >
          Open Quote <ExternalLink className="w-3 h-3" />
        </button>
      </div>

      {/* Financials */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="bg-muted/40 rounded-lg p-2">
          <p className="text-xs text-muted-foreground">Subtotal</p>
          <p className="text-sm font-semibold">{formatCurrency(quote.subtotal || 0)}</p>
        </div>
        <div className="bg-muted/40 rounded-lg p-2">
          <p className="text-xs text-muted-foreground">Total</p>
          <p className="text-sm font-semibold text-primary">{formatCurrency(quote.total || 0)}</p>
        </div>
        <div className="bg-muted/40 rounded-lg p-2">
          <p className="text-xs text-muted-foreground">Tax</p>
          <p className="text-sm font-semibold">{formatCurrency(quote.tax_amount || 0)}</p>
        </div>
      </div>

      {/* Service Line Items */}
      {Object.keys(grouped).length > 0 && (
        <div>
          <div className="flex items-center gap-1.5 mb-2">
            <Wrench className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Scope of Work ({validServices.length} items)</span>
          </div>
          <div className="space-y-2">
            {Object.entries(grouped).map(([type, items]) => (
              <div key={type}>
                <p className="text-xs font-semibold text-foreground mb-1">{type}</p>
                <ul className="space-y-0.5">
                  {items.map((s, i) => (
                    <li key={i} className="text-xs text-muted-foreground flex justify-between gap-2">
                      <span className="truncate">{s.line_item_name}</span>
                      {s.unit_price > 0 && <span className="shrink-0 font-medium">{formatCurrency(s.unit_price)}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Materials */}
      {validMaterials.length > 0 && (
        <div>
          <div className="flex items-center gap-1.5 mb-2">
            <Package className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Materials ({validMaterials.length})</span>
          </div>
          <ul className="space-y-0.5">
            {validMaterials.map((m, i) => (
              <li key={i} className="text-xs text-muted-foreground flex justify-between gap-2">
                <span className="truncate">{m.material}{m.description ? ` – ${m.description}` : ''}</span>
                {m.total_allowance > 0 && <span className="shrink-0 font-medium">{formatCurrency(m.total_allowance)}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Customer Renovation History */}
      {otherQuotes.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Other Quotes for {quote.customer_name}</p>
          <div className="space-y-1">
            {otherQuotes.slice(0, 5).map(q => (
              <div
                key={q.id}
                onClick={() => navigate(`/quote/${q.id}`)}
                className="flex items-center justify-between text-xs px-2 py-1.5 rounded-md bg-muted/30 hover:bg-muted/60 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-primary font-semibold">{q.quote_number}</span>
                  {q.renovation_type && <span className="text-muted-foreground truncate">{q.renovation_type}</span>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-xs px-1.5 py-0.5 rounded-full ${STATUS_COLORS[q.status] || 'bg-muted text-muted-foreground'}`}>{q.status}</span>
                  {q.total > 0 && <span className="font-medium">{formatCurrency(q.total)}</span>}
                </div>
              </div>
            ))}
            {otherQuotes.length > 5 && (
              <p className="text-xs text-muted-foreground text-center pt-1">+{otherQuotes.length - 5} more quotes</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}