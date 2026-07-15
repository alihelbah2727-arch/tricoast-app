import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { X, HardHat, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ScopePanel from '@/components/quote/ScopePanel';
import { buildGeneralLabourScopeHtml } from '@/lib/buildGeneralLabourScope';
import { Link } from 'react-router-dom';

function ScopePanelContent({ quote, materialLineItems, onSendGeneralLabour, onClose, autoOpenSchedule, isScheduling }) {
  const queryClient = useQueryClient();

  const { data: services = [] } = useQuery({
    queryKey: ['scope-services', quote.id],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: quote.id }),
    staleTime: 30000,
  });

  const suggestedScheduleDate = (() => {
    const onlineItems = materialLineItems.filter(m => m.quote_id === quote.id && m.source === 'Online' && m.eta);
    if (onlineItems.length === 0) return undefined;
    return onlineItems.map(m => m.eta).sort().pop();
  })();

  return (
    <ScopePanel
      quote={quote}
      services={services}
      buildGeneralLabourHtml={() => buildGeneralLabourScopeHtml(quote, services, [])}
      onSendGeneralLabour={() => onSendGeneralLabour(quote)}
      onQuoteUpdate={async (data) => {
        await base44.entities.Quote.update(quote.id, data);
        queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      }}
      suggestedScheduleDate={suggestedScheduleDate}
      autoOpenSchedule={autoOpenSchedule}
      isScheduling={isScheduling}
    />
  );
}

export default function ScopeSlidePanel({ quote, materialLineItems, onSendGeneralLabour, onClose, autoOpenSchedule = false }) {
  const { user } = useAuth();
  const isScheduling = user?.role === 'scheduling';
  if (!quote) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Slide-over panel */}
      <div className="fixed right-0 top-0 bottom-0 z-50 w-full max-w-3xl bg-background shadow-2xl flex flex-col border-l border-border overflow-hidden">
        {/* Panel header */}
        <div className="flex items-center justify-between px-5 py-4 border-b bg-muted/30 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-lg bg-primary/10 shrink-0">
              <HardHat className="w-4 h-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-sm leading-tight truncate">Scope Documents</p>
              <p className="text-xs text-muted-foreground truncate">
                {quote.customer_name} · {quote.quote_number} · {quote.renovation_type}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link to={`/quote/${quote.id}`} target="_blank">
              <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs">
                <ExternalLink className="w-3.5 h-3.5" /> Open Quote
              </Button>
            </Link>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose}>
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto px-5 pb-8">
          <ScopePanelContent
            quote={quote}
            materialLineItems={materialLineItems}
            onSendGeneralLabour={onSendGeneralLabour}
            onClose={onClose}
            autoOpenSchedule={autoOpenSchedule}
            isScheduling={isScheduling}
          />
        </div>
      </div>
    </>
  );
}