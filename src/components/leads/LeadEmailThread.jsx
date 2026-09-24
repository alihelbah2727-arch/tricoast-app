import React from 'react';
import { Inbox } from 'lucide-react';
import QuoteEmailChain from '@/components/quote/QuoteEmailChain';
import StatusPill from '@/components/StatusPill';

/**
 * Renders the lead's email communication exactly like the Quote Builder's
 * "Email Communication" panel — one expandable thread per quote, with inbound /
 * outbound direction, reply bodies and PDF links (see QuoteEmailChain).
 */
export default function LeadEmailThread({ customerQuotes = [] }) {
  if (customerQuotes.length === 0) {
    return (
      <div className="text-center py-10 text-muted-foreground">
        <Inbox className="w-8 h-8 mx-auto mb-2 opacity-30" />
        <p className="text-sm">No quotes yet — email communication appears once a quote is sent.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {customerQuotes.map(q => (
        <div key={q.id} className="space-y-2">
          <div className="flex items-center gap-2 px-1">
            <span className="font-mono text-xs font-semibold text-primary">{q.quote_number}</span>
            <span className="text-xs text-muted-foreground truncate">{q.renovation_type || ''}</span>
            {q.status && <StatusPill status={q.status} />}
          </div>
          <QuoteEmailChain quoteId={q.id} quoteNumber={q.quote_number} />
        </div>
      ))}
    </div>
  );
}