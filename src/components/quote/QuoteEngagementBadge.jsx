import React from 'react';
import { Eye, FileSignature, Clock } from 'lucide-react';
import { formatDistanceToNow, format } from 'date-fns';

/**
 * Compact customer-engagement badge for a quote row: how many times the quote
 * was viewed, how many times the contract was opened, and when it was last seen.
 * Reads the summary produced by useQuoteEngagement.
 */
export default function QuoteEngagementBadge({ engagement }) {
  const quoteViews = engagement?.quoteViews || 0;
  const contractOpens = engagement?.contractOpens || 0;
  const lastViewed = engagement?.lastViewed || null;

  if (!quoteViews && !contractOpens) {
    return (
      <span
        title="The customer has not opened this quote yet"
        className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground/70 border border-dashed border-border rounded-full px-1.5 py-0.5"
      >
        <Eye className="w-2.5 h-2.5" /> Not opened
      </span>
    );
  }

  const lastLabel = lastViewed ? formatDistanceToNow(new Date(lastViewed), { addSuffix: true }) : null;
  const lastTitle = lastViewed ? format(new Date(lastViewed), 'MMM d, yyyy · h:mm a') : '';

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
      <span className="inline-flex items-center gap-0.5" title={`${quoteViews} quote view${quoteViews === 1 ? '' : 's'}`}>
        <Eye className="w-2.5 h-2.5" />{quoteViews}
      </span>
      {contractOpens > 0 && (
        <span className="inline-flex items-center gap-0.5" title={`${contractOpens} contract open${contractOpens === 1 ? '' : 's'}`}>
          <FileSignature className="w-2.5 h-2.5" />{contractOpens}
        </span>
      )}
      {lastLabel && (
        <span className="inline-flex items-center gap-0.5 font-medium text-emerald-600/80" title={`Last viewed ${lastTitle}`}>
          <Clock className="w-2.5 h-2.5" />{lastLabel}
        </span>
      )}
    </span>
  );
}