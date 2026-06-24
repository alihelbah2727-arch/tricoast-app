import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ChevronDown, ChevronRight, Wrench, Package, CheckCircle2, Circle, AlertTriangle, Clock } from 'lucide-react';
import { getScopeDesc, getItemTrade } from '@/lib/getScopeDesc';

const TRADE_CONFIG = {
  Plumbing:   { color: 'bg-blue-50 text-blue-700 border-blue-200' },
  Electrical: { color: 'bg-amber-50 text-amber-700 border-amber-200' },
  HVAC:       { color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  Labour:     { color: 'bg-purple-50 text-purple-700 border-purple-200' },
  Custom:     { color: 'bg-slate-50 text-slate-700 border-slate-200' },
};

export default function UnifiedScopeMaterialsView({ quote }) {
  const [expandedSections, setExpandedSections] = useState({
    scope: false,
    materials: false,
  });

  const { data: serviceItems = [], isLoading: loadingServices, error: serviceError } = useQuery({
    queryKey: ['scope-items', quote.id],
    queryFn: async () => {
      const items = await base44.entities.ServiceLineItem.filter({ quote_id: quote.id });
      console.log(`[UnifiedScopeMaterialsView] Fetched ${items.length} service items for quote ${quote.quote_number} (${quote.id})`);
      return items;
    },
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const { data: materialItems = [], isLoading: loadingMaterials, error: materialError } = useQuery({
    queryKey: ['materials-items', quote.id],
    queryFn: async () => {
      const items = await base44.entities.MaterialLineItem.filter({ quote_id: quote.id });
      console.log(`[UnifiedScopeMaterialsView] Fetched ${items.length} material items for quote ${quote.quote_number} (${quote.id})`);
      return items;
    },
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  // Debug errors
  if (serviceError) console.error('[UnifiedScopeMaterialsView] Service items error:', serviceError);
  if (materialError) console.error('[UnifiedScopeMaterialsView] Material items error:', materialError);

  const isLoading = loadingServices || loadingMaterials;

  const groupedServices = serviceItems.reduce((acc, item) => {
    const trade = getItemTrade(item) || item.category || 'Custom';
    if (!acc[trade]) acc[trade] = [];
    acc[trade].push(item);
    return acc;
  }, {});

  const materialsByStatus = materialItems.reduce((acc, item) => {
    const status = item.received_on_site ? 'received' : (item.source === 'Online' ? 'ordered' : 'pending');
    if (!acc[status]) acc[status] = [];
    acc[status].push(item);
    return acc;
  }, {});

  const totalItems = serviceItems.length + materialItems.length;
  const completedItems = serviceItems.length + (materialsByStatus.received?.length || 0);
  const progressPercent = totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 p-4 text-center text-sm text-muted-foreground">
          <div className="w-4 h-4 border-2 border-muted border-t-primary rounded-full animate-spin" />
          Loading scope and materials...
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Progress Summary */}
      <div className="flex items-center gap-4 p-3 bg-muted/30 rounded-lg border">
        <div className="flex-1">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-medium text-muted-foreground">Readiness Progress</span>
            <span className="text-xs font-semibold">{progressPercent}%</span>
          </div>
          <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
            <div 
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
        <div className="flex gap-3 text-xs">
          <div className="flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span className="text-muted-foreground">{completedItems}</span>
          </div>
          <div className="flex items-center gap-1">
            <Circle className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="text-muted-foreground">{totalItems - completedItems}</span>
          </div>
        </div>
      </div>

      {/* Scope Section */}
      <Collapsible open={expandedSections.scope} onOpenChange={(v) => setExpandedSections(prev => ({ ...prev, scope: v }))}>
        <CollapsibleTrigger className="flex items-center gap-2 w-full text-left p-3 rounded-lg border bg-card hover:bg-muted/30 transition-colors">
          {expandedSections.scope ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
          <Wrench className="w-4 h-4 text-primary" />
          <span className="font-semibold text-sm">Trade Scope ({serviceItems.length} items)</span>
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-3">
          {serviceItems.length === 0 ? (
            <div className="pl-9 space-y-2">
              <p className="text-sm text-muted-foreground">No scope items found</p>
              <p className="text-xs text-muted-foreground">Add services in the Quote Builder</p>
            </div>
          ) : (
            <div className="space-y-3 pl-9">
              {Object.entries(groupedServices).map(([trade, items]) => {
                const config = TRADE_CONFIG[trade] || TRADE_CONFIG.Custom;
                return (
                  <div key={trade}>
                    <Badge variant="outline" className={`mb-2 ${config.color} border`}>
                      {trade}
                    </Badge>
                    <div className="space-y-2">
                      {items.map(item => (
                        <div key={item.id} className="text-xs p-2 rounded-md bg-muted/40">
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-medium">{item.line_item_name}</span>
                            {item.is_hidden_from_subcontractor && (
                              <Badge variant="outline" className="text-xs bg-slate-100">Hidden</Badge>
                            )}
                          </div>
                          {(() => {
                            const desc = getScopeDesc(item, trade);
                            return desc ? <p className="text-muted-foreground mt-1">{desc}</p> : null;
                          })()}
                          {item.contractor_notes && (
                            <p className="mt-1 text-amber-700 bg-amber-50 rounded px-1.5 py-0.5">
                              📝 {item.contractor_notes}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CollapsibleContent>
      </Collapsible>

      {/* Materials Section */}
      <Collapsible open={expandedSections.materials} onOpenChange={(v) => setExpandedSections(prev => ({ ...prev, materials: v }))}>
        <CollapsibleTrigger className="flex items-center gap-2 w-full text-left p-3 rounded-lg border bg-card hover:bg-muted/30 transition-colors">
          {expandedSections.materials ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
          <Package className="w-4 h-4 text-blue-600" />
          <span className="font-semibold text-sm">Materials ({materialItems.length} items)</span>
          {materialsByStatus.received?.length > 0 && (
            <Badge variant="outline" className="ml-auto bg-emerald-50 text-emerald-700 border-emerald-200">
              {materialsByStatus.received.length} Received
            </Badge>
          )}
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-3">
          {materialItems.length === 0 ? (
            <div className="pl-9 space-y-2">
              <p className="text-sm text-muted-foreground">No materials found</p>
              <p className="text-xs text-muted-foreground">Add materials in the Quote Builder</p>
            </div>
          ) : (
            <div className="space-y-3 pl-9">
              {/* Received Materials */}
              {materialsByStatus.received?.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 mb-2 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Received On-Site ({materialsByStatus.received.length})
                  </div>
                  <div className="space-y-1.5">
                    {materialsByStatus.received.map(item => (
                      <div key={item.id} className="text-xs p-2 rounded-md bg-emerald-50/50 border border-emerald-100">
                        <div className="flex items-center justify-between">
                          <span className="font-medium">{item.material}</span>
                          <Badge variant="outline" className="text-xs bg-emerald-100 text-emerald-700 border-emerald-200">
                            Received
                          </Badge>
                        </div>
                        {item.description && <p className="text-muted-foreground mt-1">{item.description}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Ordered Materials */}
              {materialsByStatus.ordered?.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 mb-2 text-xs font-medium text-blue-700">
                    <Clock className="w-3.5 h-3.5" />
                    Ordered / In Transit ({materialsByStatus.ordered.length})
                  </div>
                  <div className="space-y-1.5">
                    {materialsByStatus.ordered.map(item => (
                      <div key={item.id} className="text-xs p-2 rounded-md bg-blue-50/50 border border-blue-100">
                        <div className="flex items-center justify-between">
                          <span className="font-medium">{item.material}</span>
                          <Badge variant="outline" className="text-xs bg-blue-100 text-blue-700 border-blue-200">
                            {item.online_order_status || 'Ordered'}
                          </Badge>
                        </div>
                        {item.eta && <p className="text-muted-foreground mt-1">ETA: {item.eta}</p>}
                        {item.description && <p className="text-muted-foreground mt-1">{item.description}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Pending Materials */}
              {materialsByStatus.pending?.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 mb-2 text-xs font-medium text-amber-700">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Pending Order ({materialsByStatus.pending.length})
                  </div>
                  <div className="space-y-1.5">
                    {materialsByStatus.pending.map(item => (
                      <div key={item.id} className="text-xs p-2 rounded-md bg-amber-50/50 border border-amber-100">
                        <span className="font-medium">{item.material}</span>
                        {item.description && <p className="text-muted-foreground mt-1">{item.description}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}