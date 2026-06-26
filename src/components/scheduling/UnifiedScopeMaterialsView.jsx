import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ChevronDown, ChevronRight, Wrench, Package, CheckCircle2, Circle, AlertTriangle, Clock, CalendarClock, FileSpreadsheet } from 'lucide-react';
import { format } from 'date-fns';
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

  // Check if material list is complete (all materials either received on site OR delivered for online orders)
  const allMaterialsComplete = materialItems.length > 0 && materialItems.every(item => {
    if (item.source === 'Online') {
      return item.online_order_status === 'Delivered' || item.received_on_site;
    }
    return item.received_on_site;
  });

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

  // Compact inline summary row
  const tradeBadges = Object.entries(groupedServices).map(([trade, items]) => {
    const config = TRADE_CONFIG[trade] || TRADE_CONFIG.Custom;
    return { trade, count: items.length, color: config.color };
  });

  const receivedCount = materialsByStatus.received?.length || 0;
  const orderedCount = materialsByStatus.ordered?.length || 0;
  const pendingCount = materialsByStatus.pending?.length || 0;

  // Latest ETA across all online material items that have an ETA entered
  const onlineEtas = materialItems
    .filter(m => m.source === 'Online' && m.eta)
    .map(m => m.eta)
    .sort();
  const latestEta = onlineEtas.length > 0 ? onlineEtas[onlineEtas.length - 1] : null;

  return (
    <div className="space-y-4">
      {/* Rough Materials Prompt - shown when all materials are received */}
      {allMaterialsComplete && (
        <div className="flex items-center justify-between p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            <div>
              <p className="text-sm font-semibold text-emerald-800">All materials received on site</p>
              <p className="text-xs text-emerald-700">Ready to generate rough materials list</p>
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => window.location.href = `/rough-materials-advisor?quoteId=${quote.id}`}
            className="gap-2 bg-emerald-600 hover:bg-emerald-700"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Generate Rough Materials
          </Button>
        </div>
      )}

      {/* Progress */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
            <div className="h-full bg-primary transition-all" style={{ width: `${progressPercent}%` }} />
          </div>
          <span className="font-medium text-foreground">{progressPercent}%</span>
        </div>

        {/* Scope trade badges */}
        {tradeBadges.length > 0 && (
          <Collapsible open={expandedSections.scope} onOpenChange={(v) => setExpandedSections(prev => ({ ...prev, scope: v }))}>
            <CollapsibleTrigger className="flex items-center gap-1.5 hover:text-foreground transition-colors">
              <Wrench className="w-3.5 h-3.5" />
              <span>{serviceItems.length} scope item{serviceItems.length !== 1 ? 's' : ''}</span>
              <div className="flex gap-1">
                {tradeBadges.map(({ trade, count, color }) => (
                  <span key={trade} className={`px-1.5 py-0.5 rounded border text-xs font-medium ${color}`}>{trade} {count}</span>
                ))}
              </div>
              {expandedSections.scope ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="mt-2 pl-5 space-y-1">
                {serviceItems.map(item => (
                  <div key={item.id} className="flex items-center gap-2 py-0.5">
                    <span className="font-medium text-foreground">{item.line_item_name}</span>
                    {item.contractor_notes && <span className="text-amber-700">📝</span>}
                    {item.is_hidden_from_subcontractor && <span className="px-1 py-0.5 bg-slate-100 text-slate-500 rounded text-xs">Hidden</span>}
                  </div>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>
        )}

        {/* Materials summary */}
        {materialItems.length > 0 && (
          <Collapsible open={expandedSections.materials} onOpenChange={(v) => setExpandedSections(prev => ({ ...prev, materials: v }))}>
            <CollapsibleTrigger className="flex items-center gap-1.5 hover:text-foreground transition-colors">
              <Package className="w-3.5 h-3.5 text-blue-600" />
              <span>{materialItems.length} material{materialItems.length !== 1 ? 's' : ''}</span>
              <div className="flex gap-1">
                {receivedCount > 0 && <span className="px-1.5 py-0.5 rounded border text-xs font-medium bg-emerald-50 text-emerald-700 border-emerald-200"><CheckCircle2 className="w-2.5 h-2.5 inline mr-0.5" />{receivedCount}</span>}
                {orderedCount > 0 && <span className="px-1.5 py-0.5 rounded border text-xs font-medium bg-blue-50 text-blue-700 border-blue-200"><Clock className="w-2.5 h-2.5 inline mr-0.5" />{orderedCount}</span>}
                {pendingCount > 0 && <span className="px-1.5 py-0.5 rounded border text-xs font-medium bg-amber-50 text-amber-700 border-amber-200"><AlertTriangle className="w-2.5 h-2.5 inline mr-0.5" />{pendingCount}</span>}
              </div>
              {expandedSections.materials ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="mt-2 pl-5 space-y-1">
                {materialItems.map(item => (
                  <div key={item.id} className="flex items-center gap-2 py-0.5">
                    {item.received_on_site
                      ? <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                      : item.source === 'Online'
                        ? <Clock className="w-3 h-3 text-blue-600 shrink-0" />
                        : <Circle className="w-3 h-3 text-muted-foreground shrink-0" />
                    }
                    <span className="font-medium text-foreground">{item.material}</span>
                    {item.eta && <span className="text-muted-foreground">· ETA {item.eta}</span>}
                  </div>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>
        )}

        {/* ETA badge */}
        {latestEta && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-medium bg-teal-50 text-teal-700 border-teal-200">
            <CalendarClock className="w-3 h-3" />
            ETA: {format(new Date(latestEta + 'T12:00:00'), 'MMM d, yyyy')}
          </span>
        )}

        {serviceItems.length === 0 && materialItems.length === 0 && (
          <span className="text-muted-foreground/60 italic">No scope or materials yet</span>
        )}
      </div>
    </div>
  );
}