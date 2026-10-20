import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Eye, Clock, AlertTriangle, CheckCircle2, FileSignature } from 'lucide-react';
import { format, differenceInHours } from 'date-fns';

const COLD_THRESHOLD_HOURS = 48;
const HOT_LEAD_SECS = 120;
const WARM_LEAD_SECS = 30;

function formatDuration(secs) {
  if (!secs || secs < 1) return '—';
  if (secs < 60) return `${secs}s`;
  if (secs < 3600) {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export default function QuoteEngagementWidget({ quoteId, quoteStatus, quoteSentDate, quote: quoteProp }) {
  const { data: views = [], isLoading } = useQuery({
    queryKey: ['quoteViews', quoteId],
    queryFn: () => base44.entities.QuoteView.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });

  // When the parent already holds the quote, use it and skip the extra read of
  // the same record. Falls back to its own read when used standalone.
  const { data: quoteData } = useQuery({
    queryKey: ['engagementQuote', quoteId],
    queryFn: () => base44.entities.Quote.filter({ id: quoteId }),
    enabled: !!quoteId && !quoteProp,
  });
  const isSigned = !!(quoteProp ? quoteProp.customer_signature : quoteData?.[0]?.customer_signature);

  if (isLoading) return null;
  if (views.length === 0 && quoteStatus !== 'Sent') return null;

  const totalSeconds = views.reduce((sum, v) => sum + (v.duration_seconds || 0), 0);
  const viewCount = views.length;
  const contractViewCount = views.filter(v => v.view_type === 'contract').length;
  const quoteViewCount = viewCount - contractViewCount;
  const lastView = views
    .filter(v => v.view_start)
    .sort((a, b) => new Date(b.view_start) - new Date(a.view_start))[0];

  const sentDate = quoteSentDate || null;
  const hoursSinceSent = sentDate ? differenceInHours(new Date(), new Date(sentDate)) : null;
  const isCold = quoteStatus === 'Sent' && viewCount === 0 && hoursSinceSent !== null && hoursSinceSent >= COLD_THRESHOLD_HOURS;

  let leadTemp = null;
  if (viewCount > 0) {
    if (totalSeconds > HOT_LEAD_SECS) leadTemp = 'hot';
    else if (totalSeconds > WARM_LEAD_SECS) leadTemp = 'warm';
    else leadTemp = 'cold';
  }

  const tempConfig = {
    hot:  { label: '🔥 Hot',  cls: 'bg-orange-100 text-orange-700' },
    warm: { label: '🌡 Warm', cls: 'bg-amber-100 text-amber-700' },
    cold: { label: '🥶 Cold', cls: 'bg-red-100 text-red-700' },
  };

  return (
    <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 flex flex-wrap items-center gap-4 text-sm">
      <div className="flex items-center gap-1.5 text-muted-foreground font-medium text-xs uppercase tracking-wide">
        <Eye className="w-3.5 h-3.5" /> Customer Engagement
      </div>

      {/* Quote Views */}
      <div className="flex items-center gap-1.5">
        <Eye className="w-3.5 h-3.5 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">Quote:</span>
        {quoteViewCount > 0 ? (
          <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">{quoteViewCount}</span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </div>

      {/* Contract Views */}
      <div className="flex items-center gap-1.5">
        <FileSignature className="w-3.5 h-3.5 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">Contract:</span>
        {contractViewCount > 0 ? (
          <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full">{contractViewCount}</span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </div>

      {/* Time Spent */}
      {viewCount > 0 && (
        <div className="flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-muted-foreground" />
          <span className="text-xs text-muted-foreground">Time:</span>
          <span className="text-xs font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-full">
            {formatDuration(totalSeconds)}
          </span>
        </div>
      )}

      {/* Last viewed */}
      {lastView?.view_start && (
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Last viewed:</span>
          <span className="text-xs font-medium">{format(new Date(lastView.view_start), 'MMM d, h:mm a')}</span>
        </div>
      )}

      {/* Signed status */}
      <div className="flex items-center gap-1.5">
        {isSigned ? (
          <>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span className="text-xs font-semibold text-emerald-700">Contract signed</span>
          </>
        ) : (
          <>
            <FileSignature className="w-3.5 h-3.5 text-muted-foreground opacity-70" />
            <span className="text-xs text-muted-foreground">Not signed yet</span>
          </>
        )}
      </div>

      {/* Engagement temp / alert */}
      {isCold && (
        <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-red-700 bg-red-100 px-2 py-0.5 rounded-full">
          <AlertTriangle className="w-3 h-3" /> Not opened in 48h
        </span>
      )}
      {leadTemp && !isCold && (
        <span className={`ml-auto inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${tempConfig[leadTemp].cls}`}>
          {tempConfig[leadTemp].label}
        </span>
      )}
      {!leadTemp && !isCold && quoteStatus === 'Sent' && viewCount === 0 && (
        <span className="ml-auto text-xs text-muted-foreground italic">Not yet opened</span>
      )}
    </div>
  );
}