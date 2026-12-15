import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { useToast } from '@/components/ui/use-toast';
import { RotateCcw, Check, X, ExternalLink, Inbox, Loader2 } from 'lucide-react';
import { formatPersonName } from '@/lib/displayName';

const STATUS_STYLE = {
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Closed: 'bg-slate-100 text-slate-600 border-slate-200',
};

/**
 * Consultant reactivation requests awaiting an admin decision. Approving runs the
 * same reactivation as the direct admin action (quote returns to New, pricing
 * review required); declining closes the request without touching the quote.
 */
// inScope(region): the sales manager's "My regions / All regions" switch (src/lib/managerRegions.js).
export default function ReactivationRequestsTab({ search = '', filter = 'All', inScope = () => true }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [busyId, setBusyId] = useState(null);

  const { data: requests = [], isLoading, refetch } = useQuery({
    queryKey: ['quoteReactivationRequests'],
    queryFn: async () => {
      const p = await base44.entities.QuoteReactivationRequest.filter({}, { sort: '-created_date', limit: 200 });
      return Array.isArray(p) ? p : p?.items || [];
    },
  });

  // The quote's own build date lives on the quote, so load the referenced quotes
  // in one call and show it beside each request.
  const quoteIds = useMemo(
    () => [...new Set(requests.map((r) => r.quote_id).filter(Boolean))],
    [requests]
  );

  const { data: quotesById = {} } = useQuery({
    queryKey: ['reactivationRequestQuotes', quoteIds],
    enabled: quoteIds.length > 0,
    queryFn: async () => {
      const p = await base44.entities.Quote.filter({ id: { $in: quoteIds } }, { limit: 200 });
      const items = Array.isArray(p) ? p : p?.items || [];
      return Object.fromEntries(items.map((q) => [q.id, q]));
    },
  });

  const quoteBuilt = (request) => {
    const quote = quotesById[request.quote_id];
    const date = quote?.created_date || quote?.quote_date;
    return date ? format(new Date(date), 'MMM d, yyyy') : null;
  };

  const visible = useMemo(() => {
    const s = search.trim().toLowerCase();
    return requests.filter((r) => {
      const matchFilter =
        filter === 'All' ||
        (filter === 'Pending' && r.status === 'Pending') ||
        (filter === 'Approved' && r.status === 'Approved') ||
        (filter === 'Rejected' && r.status === 'Closed');
      if (!matchFilter) return false;
      if (!inScope(r.region)) return false;
      if (!s) return true;
      return [r.quote_number, r.customer_name, r.requested_by_name, r.requested_by_email, r.sales_rep_name, r.region]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(s));
    });
  }, [requests, search, filter, inScope]);

  const decide = async (request, decision) => {
    setBusyId(request.id);
    try {
      await base44.functions.invoke('decideQuoteReactivation', {
        request_id: request.id,
        decision,
      });
      if (request.requested_by_email) {
        base44.functions.invoke('notifyApprovalDecision', {
          requester_email: request.requested_by_email,
          decision: decision === 'approved' ? 'approved' : 'rejected',
          item_type: 'Quote Reactivation',
          item_label: `${request.quote_number || ''} ${request.customer_name || ''}`.trim(),
          customer_name: request.customer_name,
          reviewed_by: request.sales_rep_name || '',
          link_url: `${window.location.origin}/quotes`,
        }).catch(() => {});
      }
      toast({ title: decision === 'approved' ? 'Quote reactivated' : 'Request closed' });
      queryClient.invalidateQueries({ queryKey: ['quoteReactivationRequests'] });
      queryClient.invalidateQueries({ queryKey: ['lifecycle-quotes'] });
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      refetch();
    } catch (e) {
      toast({ title: e?.response?.data?.error || e?.message || 'Could not save the decision', variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (visible.length === 0) {
    return (
      <Card className="p-12 text-center">
        <Inbox className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
        <p className="text-muted-foreground">{filter === 'Pending' ? 'No reopen requests waiting' : 'No reopen requests found'}</p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {visible.map((request) => (
        <Card key={request.id} className="p-4">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs font-medium text-primary">{request.quote_number || '—'}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium border ${STATUS_STYLE[request.status] || STATUS_STYLE.Pending}`}>
                  {request.status}
                </span>
                <span className="text-xs font-semibold">{formatCurrency(request.quote_total || 0)}</span>
                {request.lifecycle_state && (
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{request.lifecycle_state}</span>
                )}
              </div>
              <div className="mt-1 text-sm font-medium truncate">{request.customer_name || '—'}</div>
              <div className="mt-1 text-xs text-muted-foreground space-y-0.5">
                <div>
                  Requested by {request.requested_by_name || request.requested_by_email}
                  {request.created_date ? ` · ${format(new Date(request.created_date), 'MMM d, yyyy h:mm a')}` : ''}
                </div>
                {quoteBuilt(request) && (
                  <div className="font-medium text-foreground/80">Quote built {quoteBuilt(request)}</div>
                )}
                {request.sales_rep_name && <div>Sales rep: {formatPersonName(request.sales_rep_name)}</div>}
                {request.reason && <div className="italic text-foreground/70">“{request.reason}”</div>}
                {request.status !== 'Pending' && (
                  <div>
                    {request.status === 'Approved' ? 'Reactivated' : 'Declined'} by {request.decided_by_name || request.decided_by_email || '—'}
                    {request.decided_at ? ` · ${format(new Date(request.decided_at), 'MMM d, yyyy h:mm a')}` : ''}
                  </div>
                )}
                {request.decision_note && <div className="italic">Note: {request.decision_note}</div>}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button variant="outline" size="sm" className="h-8 text-xs gap-1" onClick={() => window.open(`/quote/${request.quote_id}`, '_blank')}>
                <ExternalLink className="w-3.5 h-3.5" /> View
              </Button>
              {request.status === 'Pending' && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs gap-1 text-emerald-600 border-emerald-200 hover:bg-emerald-50"
                    disabled={busyId === request.id}
                    onClick={() => decide(request, 'approved')}
                  >
                    {busyId === request.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    Approve & reactivate
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs gap-1 text-red-600 border-red-200 hover:bg-red-50"
                    disabled={busyId === request.id}
                    onClick={() => decide(request, 'closed')}
                  >
                    <X className="w-3.5 h-3.5" /> Decline
                  </Button>
                </>
              )}
            </div>
          </div>
        </Card>
      ))}
      <p className="text-xs text-muted-foreground flex items-center gap-1.5 px-1">
        <RotateCcw className="w-3 h-3" /> Approving returns the quote to the active list as New with pricing review required.
      </p>
    </div>
  );
}