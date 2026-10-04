import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Lightbulb, Check, X, ChevronDown, ChevronRight, Loader2, Inbox } from 'lucide-react';
import { toast } from 'sonner';

const STATUS_STYLES = {
  pending: 'bg-amber-100 text-amber-700',
  approved: 'bg-emerald-100 text-emerald-700',
  rejected: 'bg-red-100 text-red-700',
};

export default function ServiceCatalogSuggestionsPanel() {
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(true);
  const [showReviewed, setShowReviewed] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [pendingDecision, setPendingDecision] = useState(null);

  const { data: suggestions = [], isLoading } = useQuery({
    queryKey: ['serviceCatalogSuggestions'],
    queryFn: async () => {
      const all = [];
      let skip = 0;
      const pageSize = 5000;
      while (true) {
        const batch = await base44.entities.ServiceCatalogSuggestion.list('-created_date', pageSize, skip);
        all.push(...batch);
        if (batch.length < pageSize) break;
        skip += pageSize;
      }
      return all;
    },
  });

  const pending = suggestions.filter(s => s.status === 'pending');
  const reviewed = suggestions.filter(s => s.status !== 'pending');

  const reviewMutation = useMutation({
    mutationFn: async ({ suggestion_id, decision, notes }) => {
      const res = await base44.functions.invoke('reviewServiceCatalogSuggestion', {
        suggestion_id, decision, notes,
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Suggestion reviewed.');
      queryClient.invalidateQueries({ queryKey: ['serviceCatalogSuggestions'] });
      queryClient.invalidateQueries({ queryKey: ['servicesEntity'] });
      setReviewingId(null);
      setReviewNotes('');
      setPendingDecision(null);
    },
    onError: (err) => {
      toast.error(err?.message || 'Failed to review suggestion.');
      setReviewingId(null);
      setPendingDecision(null);
    },
  });

  const startReview = (s, decision) => {
    setReviewingId(s.id);
    setPendingDecision(decision);
    setReviewNotes(s.admin_notes || '');
  };

  const confirmReview = (suggestion) => {
    reviewMutation.mutate({
      suggestion_id: suggestion.id,
      decision: pendingDecision,
      notes: reviewNotes,
    });
  };

  const pendingCount = pending.length;

  return (
    <Card className="p-5">
      <button
        type="button"
        className="w-full flex items-center gap-2 text-left"
        onClick={() => setExpanded(v => !v)}
      >
        <div className="p-1.5 rounded-lg bg-primary/10">
          <Lightbulb className="w-4 h-4 text-primary" />
        </div>
        <div className="flex-1">
          <h3 className="text-sm font-semibold">Line Item Suggestions</h3>
          <p className="text-xs text-muted-foreground">Suggestions submitted by consultants from the Quote Builder.</p>
        </div>
        {pendingCount > 0 && (
          <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100">{pendingCount} pending</Badge>
        )}
        {expanded ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
      </button>

      {expanded && (
        <div className="mt-4 space-y-3">
          {isLoading ? (
            <div className="flex justify-center py-6">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : pending.length === 0 && reviewed.length === 0 ? (
            <div className="text-center py-6 text-sm text-muted-foreground flex flex-col items-center gap-2">
              <Inbox className="w-8 h-8 opacity-40" />
              No suggestions yet.
            </div>
          ) : (
            <>
              {pending.map(s => (
                <div key={s.id} className="rounded-lg border border-amber-200 bg-amber-50/40 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-sm truncate">{s.line_item}</span>
                        <Badge className={STATUS_STYLES.pending}>pending</Badge>
                      </div>
                      {s.description && <p className="text-xs text-muted-foreground mt-1">{s.description}</p>}
                      <div className="text-xs text-muted-foreground mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5">
                        <span>by {s.submitted_by_name || s.submitted_by_email || '—'}</span>
                        {s.renovation_type && <span>· {s.renovation_type}</span>}
                        {s.region && <span>· {s.region}</span>}
                        {s.quote_number && <span>· {s.quote_number}</span>}
                      </div>
                    </div>
                    {reviewingId !== s.id && (
                      <div className="flex gap-2 shrink-0">
                        <Button size="sm" variant="outline" className="h-8 gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50" onClick={() => startReview(s, 'approve')}>
                          <Check className="w-3.5 h-3.5" /> Approve
                        </Button>
                        <Button size="sm" variant="outline" className="h-8 gap-1.5 border-red-300 text-red-700 hover:bg-red-50" onClick={() => startReview(s, 'reject')}>
                          <X className="w-3.5 h-3.5" /> Reject
                        </Button>
                      </div>
                    )}
                  </div>
                  {reviewingId === s.id && (
                    <div className="mt-3 space-y-2 border-t border-amber-200 pt-3">
                      <Textarea
                        value={reviewNotes}
                        onChange={e => setReviewNotes(e.target.value)}
                        placeholder={`Notes for the consultant (optional) — included in the ${pendingDecision === 'approve' ? 'approval' : 'rejection'} email...`}
                        rows={2}
                        className="text-sm bg-white"
                      />
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => { setReviewingId(null); setPendingDecision(null); setReviewNotes(''); }} disabled={reviewMutation.isPending}>
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          variant={pendingDecision === 'approve' ? 'default' : 'destructive'}
                          onClick={() => confirmReview(s)}
                          disabled={reviewMutation.isPending}
                          className="gap-1.5"
                        >
                          {reviewMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : (pendingDecision === 'approve' ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />)}
                          Confirm {pendingDecision === 'approve' ? 'Approve' : 'Reject'}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {reviewed.length > 0 && (
                <div>
                  <button
                    type="button"
                    className="w-full flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground mt-2"
                    onClick={() => setShowReviewed(v => !v)}
                  >
                    {showReviewed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    Reviewed history ({reviewed.length})
                  </button>
                  {showReviewed && (
                    <div className="mt-2 space-y-2">
                      {reviewed.map(s => (
                        <div key={s.id} className="rounded-lg border border-border/60 bg-muted/20 p-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium text-sm truncate">{s.line_item}</span>
                            <Badge className={STATUS_STYLES[s.status]}>{s.status}</Badge>
                          </div>
                          {s.description && <p className="text-xs text-muted-foreground mt-1">{s.description}</p>}
                          {s.admin_notes && <p className="text-xs mt-1.5 italic text-muted-foreground">Admin notes: {s.admin_notes}</p>}
                          <div className="text-xs text-muted-foreground mt-1.5 flex flex-wrap gap-x-2">
                            <span>by {s.submitted_by_name || s.submitted_by_email || '—'}</span>
                            {s.reviewed_by_email && <span>· reviewed by {s.reviewed_by_email}</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Card>
  );
}