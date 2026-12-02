import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Check, X, ClipboardCheck, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { useToast } from '@/components/ui/use-toast';
import { PriorityBadge, EnvironmentBadge, EmptyState } from '@/components/qa/QAMetric';
import QASignoffPill from '@/components/qa/QASignoffPill';

const FILTERS = ['Pending', 'Approved', 'Rejected', 'All'];

function formatWhen(value) {
  if (!value) return '—';
  try {
    return format(new Date(value), 'MMM d, yyyy h:mm a');
  } catch (error) {
    return '—';
  }
}

/**
 * QA sign-off queue on the Approvals page: every test a manager sent for
 * approval, with the snapshot the reviewer signs off and the approve/reject action.
 */
export default function QASignoffsTab({ onDecided }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('Pending');
  const [decision, setDecision] = useState(null); // { signoff, status }
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const { data: signoffs = [], isLoading } = useQuery({
    queryKey: ['qa-signoffs'],
    queryFn: async () => {
      const page = await base44.entities.QATestSignoff.list({ sort: '-requested_at', limit: 200 });
      return Array.isArray(page) ? page : page?.items || [];
    },
    staleTime: 15000,
  });

  const rows = useMemo(
    () => (filter === 'All' ? signoffs : signoffs.filter((row) => row.status === filter)),
    [signoffs, filter]
  );

  const openDecision = (signoff, status) => {
    setDecision({ signoff, status });
    setNotes('');
  };

  const submitDecision = async () => {
    if (!decision) return;
    setSaving(true);
    try {
      await base44.functions.invoke('decideQATestSignoff', {
        signoff_id: decision.signoff.id,
        decision: decision.status,
        notes: notes.trim(),
      });
      toast({ title: decision.status === 'Approved' ? 'Test approved' : 'Test rejected' });
      queryClient.invalidateQueries({ queryKey: ['qa-signoffs'] });
      onDecided?.();
      setDecision(null);
      setNotes('');
    } catch (error) {
      toast({
        title: 'Could not save the decision',
        description: error?.response?.data?.error || error?.message || 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {FILTERS.map((option) => (
          <button
            key={option}
            onClick={() => setFilter(option)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              filter === option
                ? 'bg-secondary text-secondary-foreground'
                : 'bg-muted text-muted-foreground hover:bg-muted/80'
            }`}
          >
            {option}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title={filter === 'Pending' ? 'No tests waiting for sign-off' : 'Nothing here yet'}
          description="Tests sent for approval from the QA Dashboard appear here."
        />
      ) : (
        <div className="space-y-3">
          {rows.map((signoff) => (
            <Card key={signoff.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-muted-foreground">{signoff.test_id || 'TC'}</span>
                    <span className="text-sm font-semibold text-foreground">{signoff.title}</span>
                    <QASignoffPill signoff={signoff} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <PriorityBadge priority={signoff.priority} />
                    <EnvironmentBadge environment={signoff.environment} />
                    {signoff.module ? <span className="text-xs text-muted-foreground">{signoff.module}</span> : null}
                    {signoff.release ? <span className="text-xs text-muted-foreground">Release {signoff.release}</span> : null}
                    <span className="text-xs text-muted-foreground">
                      Latest result: {signoff.last_result || 'Not run yet'}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Requested by {signoff.requested_by_name || signoff.requested_by_email || '—'} · {formatWhen(signoff.requested_at)}
                    {' · Reviewer: '}{signoff.approver_name || signoff.approver_email || '—'}
                  </p>
                  {signoff.description ? (
                    <p className="text-sm text-foreground/90 whitespace-pre-wrap">{signoff.description}</p>
                  ) : null}
                  {Array.isArray(signoff.steps) && signoff.steps.length > 0 ? (
                    <ol className="ml-4 list-decimal space-y-0.5 text-xs text-muted-foreground">
                      {signoff.steps.map((step, index) => (
                        <li key={index}>
                          {step.step}
                          {step.expected ? <span className="text-muted-foreground/80"> — expected: {step.expected}</span> : null}
                        </li>
                      ))}
                    </ol>
                  ) : null}
                  {signoff.expected_result ? (
                    <p className="text-xs text-muted-foreground">
                      <span className="font-semibold uppercase tracking-wide">Expected: </span>{signoff.expected_result}
                    </p>
                  ) : null}
                  {signoff.request_note ? (
                    <p className="rounded-md bg-muted/50 px-2.5 py-1.5 text-xs text-foreground/90 whitespace-pre-wrap">
                      {signoff.request_note}
                    </p>
                  ) : null}
                  {signoff.status !== 'Pending' ? (
                    <p className="text-xs text-muted-foreground">
                      {signoff.status} by {signoff.decided_by_name || signoff.decided_by_email || '—'} · {formatWhen(signoff.decided_at)}
                      {signoff.decision_notes ? ' · ' + signoff.decision_notes : ''}
                    </p>
                  ) : null}
                  {signoff.email_error ? (
                    <p className="text-xs text-red-600">Alert email failed: {signoff.email_error}</p>
                  ) : null}
                </div>

                {signoff.status === 'Pending' ? (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 border-red-200 text-red-600 hover:bg-red-50"
                      onClick={() => openDecision(signoff, 'Rejected')}
                    >
                      <X className="w-4 h-4" /> Reject
                    </Button>
                    <Button
                      size="sm"
                      className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
                      onClick={() => openDecision(signoff, 'Approved')}
                    >
                      <Check className="w-4 h-4" /> Approve
                    </Button>
                  </div>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!decision} onOpenChange={(next) => { if (!next) setDecision(null); }}>
        <DialogContent className="w-[95vw] max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {decision?.status === 'Approved' ? 'Approve this test' : 'Reject this test'}
            </DialogTitle>
            <DialogDescription>{decision?.signoff?.title}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">Note (optional)</label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder={decision?.status === 'Approved' ? 'Anything the test manager should know' : 'Why this test is not approved'}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDecision(null)} disabled={saving}>Cancel</Button>
            <Button
              onClick={submitDecision}
              disabled={saving}
              className={decision?.status === 'Approved' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : ''}
            >
              {saving ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
              {decision?.status === 'Approved' ? 'Approve' : 'Reject'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}