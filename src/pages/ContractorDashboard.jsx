import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Wrench, MapPin, Calendar, User, CheckCircle2, Clock, AlertCircle, Package } from 'lucide-react';
import { format } from 'date-fns';

const SCOPE_COLORS = {
  Labour: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', dot: 'bg-amber-500' },
  Plumbing: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200', dot: 'bg-blue-500' },
  Electrical: { bg: 'bg-yellow-50', text: 'text-yellow-700', border: 'border-yellow-200', dot: 'bg-yellow-500' },
  HVAC: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', dot: 'bg-emerald-500' },
};

const STATUS_CONFIG = {
  'Sold': { icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50', label: 'Sold' },
  'Sold Paid in Full': { icon: CheckCircle2, color: 'text-emerald-700', bg: 'bg-emerald-50', label: 'Paid in Full' },
  'Ready for Scheduling': { icon: Clock, color: 'text-blue-600', bg: 'bg-blue-50', label: 'Ready for Scheduling' },
  'In-progress': { icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50', label: 'In Progress' },
  'Sent': { icon: AlertCircle, color: 'text-slate-600', bg: 'bg-slate-50', label: 'Sent' },
};

export default function ContractorDashboard() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  // Fetch all service line items assigned to this contractor
  const { data: assignedItems = [], isLoading: loadingItems } = useQuery({
    queryKey: ['contractorItems', user?.email],
    queryFn: () => base44.entities.ServiceLineItem.filter({ assigned_contractor_name: user?.full_name }),
    enabled: !!user?.full_name,
  });

  // Get unique quote IDs
  const quoteIds = [...new Set(assignedItems.map(i => i.quote_id).filter(Boolean))];

  // Fetch quote details for each unique quote
  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['contractorQuotes', quoteIds.join(',')],
    queryFn: () => Promise.all(quoteIds.map(qid => base44.entities.Quote.filter({ id: qid }).then(r => r[0]))),
    enabled: quoteIds.length > 0,
  });

  // Fetch material line items for all assigned quotes
  const { data: allMaterials = [], isLoading: loadingMaterials } = useQuery({
    queryKey: ['contractorMaterials', quoteIds.join(',')],
    queryFn: () => Promise.all(quoteIds.map(qid => base44.entities.MaterialLineItem.filter({ quote_id: qid }))).then(results => results.flat()),
    enabled: quoteIds.length > 0,
  });

  const handleMaterialReceived = async (materialId, checked) => {
    await base44.entities.MaterialLineItem.update(materialId, { received_on_site: checked });
    queryClient.invalidateQueries({ queryKey: ['contractorMaterials', quoteIds.join(',')] });
  };

  const quotesMap = Object.fromEntries(quotes.filter(Boolean).map(q => [q.id, q]));

  // Group items by quote
  const groupedByQuote = quoteIds.map(qid => ({
    quote: quotesMap[qid],
    items: assignedItems.filter(i => i.quote_id === qid),
  })).filter(g => g.quote);

  const isLoading = loadingItems || loadingQuotes || loadingMaterials;

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-primary/10">
          <Wrench className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-xl font-bold">My Assigned Work</h1>
          <p className="text-sm text-muted-foreground">
            {user?.trade ? `Trade: ${user.trade}` : ''} · {groupedByQuote.length} project{groupedByQuote.length !== 1 ? 's' : ''}
          </p>
        </div>
      </div>

      {groupedByQuote.length === 0 ? (
        <Card className="p-12 text-center">
          <Wrench className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="font-semibold text-foreground">No assignments yet</p>
          <p className="text-sm text-muted-foreground mt-1">You have no scope items assigned to you at this time.</p>
        </Card>
      ) : (
        groupedByQuote.map(({ quote, items }) => {
          const statusConfig = STATUS_CONFIG[quote.status] || STATUS_CONFIG['In-progress'];
          const StatusIcon = statusConfig.icon;
          return (
            <Card key={quote.id} className="overflow-hidden">
              {/* Project Header */}
              <div className="px-6 py-4 border-b bg-muted/30 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-sm font-semibold text-primary">{quote.quote_number}</span>
                    <span className="text-muted-foreground">·</span>
                    <span className="font-semibold text-foreground">{quote.renovation_type}</span>
                  </div>
                  <div className="flex items-center gap-4 mt-1 flex-wrap">
                    <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                      <User className="w-3.5 h-3.5" />
                      {quote.customer_name}
                    </div>
                    {quote.customer_address && (
                      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <MapPin className="w-3.5 h-3.5" />
                        {quote.customer_address}
                      </div>
                    )}
                    {quote.quote_date && (
                      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <Calendar className="w-3.5 h-3.5" />
                        {format(new Date(quote.quote_date), 'MMM d, yyyy')}
                      </div>
                    )}
                  </div>
                </div>
                <div className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${statusConfig.bg} ${statusConfig.color} shrink-0`}>
                  <StatusIcon className="w-3.5 h-3.5" />
                  {statusConfig.label}
                </div>
              </div>

              {/* Scope Items */}
              <div className="divide-y">
                {items.map((item, i) => {
                  const tradeColor = SCOPE_COLORS[item.assigned_contractor_trade] || SCOPE_COLORS['Labour'];
                  return (
                    <div key={item.id || i} className="px-6 py-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="font-semibold text-sm text-foreground">{item.line_item_name}</span>
                            {item.assigned_contractor_trade && (
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${tradeColor.bg} ${tradeColor.text} ${tradeColor.border}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${tradeColor.dot}`} />
                                {item.assigned_contractor_trade}
                              </span>
                            )}
                          </div>
                          {/* Trade-specific description */}
                          {(() => {
                            const trade = item.assigned_contractor_trade;
                            const tradeDesc =
                              trade === 'Labour' ? item.labour_description :
                              trade === 'Plumbing' ? item.plumbing_description :
                              trade === 'Electrical' ? item.electrical_description :
                              trade === 'HVAC' ? item.hvac_description :
                              item.description;
                            const desc = tradeDesc || item.scope_description || item.description;
                            return desc ? <p className="text-sm text-muted-foreground leading-relaxed">{desc}</p> : null;
                          })()}
                          {item.contractor_notes && (
                            <div className="mt-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-md text-sm text-amber-800">
                              <span className="font-semibold">Notes: </span>{item.contractor_notes}
                            </div>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          {item.quantity > 1 && (
                            <span className="text-xs text-muted-foreground">Qty: {item.quantity}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Materials Section */}
              {(() => {
                const quoteMaterials = allMaterials.filter(m => m.quote_id === quote.id && m.material);
                if (quoteMaterials.length === 0) return null;
                return (
                  <div className="px-6 py-4 border-t bg-slate-50/60">
                    <div className="flex items-center gap-2 mb-3">
                      <Package className="w-4 h-4 text-slate-500" />
                      <span className="text-sm font-semibold text-slate-700">Materials</span>
                      <span className="text-xs text-muted-foreground">
                        ({quoteMaterials.filter(m => m.received_on_site).length}/{quoteMaterials.length} received)
                      </span>
                    </div>
                    <div className="space-y-2">
                      {quoteMaterials.map((mat) => (
                        <div key={mat.id} className={`flex items-center gap-3 px-3 py-2 rounded-lg border transition-colors ${mat.received_on_site ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-border'}`}>
                          <Checkbox
                            checked={!!mat.received_on_site}
                            onCheckedChange={(checked) => handleMaterialReceived(mat.id, checked)}
                          />
                          <div className="flex-1 min-w-0">
                            <span className={`text-sm font-medium ${mat.received_on_site ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                              {mat.material}
                            </span>
                            {mat.description && <p className="text-xs text-muted-foreground truncate">{mat.description}</p>}
                          </div>
                          {mat.quantity > 1 && <span className="text-xs text-muted-foreground shrink-0">Qty: {mat.quantity}</span>}
                          {mat.received_on_site && (
                            <span className="text-xs font-medium text-emerald-600 shrink-0">Received ✓</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Store/Rep Info Footer */}
              <div className="px-6 py-3 bg-muted/20 border-t flex flex-wrap gap-4 text-xs text-muted-foreground">
                {quote.store_name && <span>Store: <strong className="text-foreground">{quote.store_name}</strong></span>}
                {quote.sales_rep_name && <span>Sales Rep: <strong className="text-foreground">{quote.sales_rep_name}</strong></span>}
                {quote.sales_rep_phone && <span>📞 {quote.sales_rep_phone}</span>}
              </div>
            </Card>
          );
        })
      )}
    </div>
  );
}