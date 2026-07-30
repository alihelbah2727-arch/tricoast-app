import React from 'react';
import { Calendar, MapPin, Wrench, ThumbsUp, Loader2, CheckCircle2 } from 'lucide-react';
import { format } from 'date-fns';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useState } from 'react';

const SCOPE_COLORS = {
  Labour:     { bg: 'bg-amber-50',   text: 'text-amber-700',   border: 'border-amber-200',   dot: 'bg-amber-500' },
  Plumbing:   { bg: 'bg-blue-50',    text: 'text-blue-700',    border: 'border-blue-200',    dot: 'bg-blue-500' },
  Electrical: { bg: 'bg-yellow-50',  text: 'text-yellow-700',  border: 'border-yellow-200',  dot: 'bg-yellow-500' },
  HVAC:       { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', dot: 'bg-emerald-500' },
};

function CommitmentCard({ quote, contractorLookupName, contractorEmail }) {
  const [accepting, setAccepting] = useState(false);
  const queryClient = useQueryClient();

  const assignedTrades = Object.entries(quote.trade_contractors || {})
    .filter(([, name]) => name && name.toLowerCase() === contractorLookupName?.toLowerCase())
    .map(([trade]) => trade);

  // Get the earliest start date from assigned trades
  const tradeDates = assignedTrades
    .map(trade => {
      const entry = quote.trade_start_dates?.[trade];
      return typeof entry === 'object' ? entry?.date : entry;
    })
    .filter(Boolean)
    .sort();

  const earliestDate = tradeDates[0] || quote.job_start_date;

  const handleAccept = async (e) => {
    e.stopPropagation();
    setAccepting(true);
    try {
      await base44.entities.Quote.update(quote.id, {
        job_accepted_by_contractor: true,
        job_accepted_at: new Date().toISOString(),
        job_accepted_by_name: contractorLookupName,
        job_accepted_by_email: contractorEmail,
      });
      queryClient.invalidateQueries({ queryKey: ['contractorAllQuotes'] });
      toast.success('Job accepted!');
    } catch {
      toast.error('Failed to accept job');
    } finally {
      setAccepting(false);
    }
  };

  return (
    <Card className="p-4 flex flex-col sm:flex-row sm:items-center gap-4">
      {/* Date block */}
      <div className="shrink-0 flex flex-col items-center justify-center w-16 h-16 rounded-xl bg-secondary/10 border border-secondary/20 text-secondary">
        {earliestDate ? (
          <>
            <span className="text-xs font-semibold uppercase opacity-70 leading-tight">
              {format(new Date(earliestDate), 'MMM')}
            </span>
            <span className="text-2xl font-bold leading-tight">
              {format(new Date(earliestDate), 'd')}
            </span>
            <span className="text-xs opacity-60 leading-tight">
              {format(new Date(earliestDate), 'yyyy')}
            </span>
          </>
        ) : (
          <div className="text-center">
            <Calendar className="w-5 h-5 mx-auto opacity-40 mb-0.5" />
            <span className="text-[10px] opacity-50 leading-tight">TBD</span>
          </div>
        )}
      </div>

      {/* Job info */}
      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-mono text-sm font-bold text-primary">{quote.quote_number}</span>
          <span className="text-sm font-semibold text-foreground">{quote.customer_name}</span>
          {quote.renovation_type && (
            <span className="text-xs text-muted-foreground hidden sm:inline">{quote.renovation_type}</span>
          )}
        </div>

        {quote.customer_address && (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="w-3 h-3 shrink-0" />{quote.customer_address}
          </p>
        )}

        {/* Trade badges with their specific dates */}
        <div className="flex flex-wrap gap-1.5">
          {assignedTrades.map(trade => {
            const entry = quote.trade_start_dates?.[trade];
            const dateStr = typeof entry === 'object' ? entry?.date : entry;
            const colors = SCOPE_COLORS[trade] || SCOPE_COLORS['Labour'];
            return (
              <span key={trade} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${colors.bg} ${colors.text} ${colors.border}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${colors.dot}`} />
                {trade}{dateStr ? ` · ${format(new Date(dateStr), 'MMM d')}` : ''}
              </span>
            );
          })}
        </div>
      </div>

      {/* Action */}
      <div className="shrink-0">
        {quote.job_accepted_by_contractor ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5" /> Accepted
          </span>
        ) : (
          <Button
            size="sm"
            className="gap-1.5 bg-amber-500 hover:bg-amber-600 text-white border-0"
            onClick={handleAccept}
            disabled={accepting}
          >
            {accepting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ThumbsUp className="w-3.5 h-3.5" />}
            {accepting ? 'Accepting...' : 'Accept Job'}
          </Button>
        )}
      </div>
    </Card>
  );
}

export default function UpcomingCommitmentsView({ quotes, contractorLookupName, contractorEmail }) {
  // Sort: unaccepted first, then by start date
  const sorted = [...quotes].sort((a, b) => {
    if (a.job_accepted_by_contractor !== b.job_accepted_by_contractor) {
      return a.job_accepted_by_contractor ? 1 : -1;
    }
    const dateA = a.job_start_date || '9999';
    const dateB = b.job_start_date || '9999';
    return dateA.localeCompare(dateB);
  });

  if (sorted.length === 0) {
    return (
      <Card className="p-12 text-center">
        <Wrench className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
        <p className="font-semibold text-foreground">No upcoming commitments</p>
        <p className="text-sm text-muted-foreground mt-1">You have no jobs scheduled ahead yet.</p>
      </Card>
    );
  }

  const pending = sorted.filter(q => !q.job_accepted_by_contractor);
  const accepted = sorted.filter(q => q.job_accepted_by_contractor);

  return (
    <div className="space-y-4">
      {pending.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-amber-700 uppercase tracking-wide flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
            Pending Acceptance ({pending.length})
          </p>
          {pending.map(q => (
            <CommitmentCard key={q.id} quote={q} contractorLookupName={contractorLookupName} contractorEmail={contractorEmail} />
          ))}
        </div>
      )}

      {accepted.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wide flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
            Upcoming Schedule ({accepted.length})
          </p>
          {accepted.map(q => (
            <CommitmentCard key={q.id} quote={q} contractorLookupName={contractorLookupName} contractorEmail={contractorEmail} />
          ))}
        </div>
      )}
    </div>
  );
}