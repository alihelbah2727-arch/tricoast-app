import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { Check, Clock, CheckCheck, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { format, parseISO } from 'date-fns';
import {
  ACK_ROLES, ACK_TONE, ackStatusFor, fetchAcksForQuote, indexAcks, resolveAckRole, saveScopeAck,
} from '@/lib/scopeReviewAcks';

const fmtWhen = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : format(d, 'MMM d');
};

/**
 * Role-by-role scope review acknowledgement status for one job, with the
 * acknowledge control for the signed-in user's own role. Shown inside the job
 * scope sections (staff job drawer and the subcontractor job detail).
 */
export default function ScopeReviewAckStatus({ quote, className = '' }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);

  const quoteId = quote?.id;
  const myRole = resolveAckRole(user);

  const { data: acks = [], isLoading } = useQuery({
    queryKey: ['scope-review-acks', 'job', quoteId],
    queryFn: () => fetchAcksForQuote(quoteId),
    enabled: !!quoteId,
    staleTime: 30000,
  });

  if (!quoteId) return null;

  const status = ackStatusFor(indexAcks(acks), quoteId);
  const myStatus = myRole ? status.roles.find(r => r.key === myRole) : null;

  const acknowledge = async () => {
    if (!myRole) return;
    setSaving(true);
    try {
      await saveScopeAck({ quote, role: myRole, user });
      await queryClient.invalidateQueries({ queryKey: ['scope-review-acks'] });
      toast.success('Scope review acknowledged');
    } catch {
      toast.error('Could not save your acknowledgement');
    } finally {
      setSaving(false);
    }
  };

  const tone = status.complete
    ? 'border-emerald-300 bg-emerald-50/60'
    : 'border-border bg-muted/20';

  return (
    <div className={`rounded-lg border p-3 space-y-2.5 ${tone} ${className}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          {status.complete ? (
            <CheckCheck className="w-4 h-4 text-emerald-600" />
          ) : (
            <Clock className="w-4 h-4 text-muted-foreground" />
          )}
          <p className="text-xs font-semibold">
            {status.complete ? 'Scope Review Complete' : 'Scope Review Acknowledgements'}
          </p>
        </div>
        <span className="text-[11px] font-medium text-muted-foreground">
          {status.done} of {ACK_ROLES.length} roles
        </span>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        {ACK_ROLES.map(r => {
          const st = status.roles.find(x => x.key === r.key);
          const base = ACK_TONE[r.tone] || 'bg-muted text-muted-foreground border-border';
          return (
            <span
              key={r.key}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                st.acked ? base : 'bg-card text-muted-foreground border-dashed'
              }`}
              title={
                st.acked
                  ? `Acknowledged${st.by ? ` by ${st.by}` : ''}${st.at ? ` on ${fmtWhen(st.at)}` : ''}`
                  : 'Not yet acknowledged'
              }
            >
              {st.acked ? <Check className="w-3 h-3" /> : <Clock className="w-3 h-3 opacity-60" />}
              {r.short}
              {st.acked && st.at && <span className="opacity-60 font-normal">{fmtWhen(st.at)}</span>}
            </span>
          );
        })}
      </div>

      {isLoading ? (
        <p className="text-[11px] text-muted-foreground">Checking acknowledgements…</p>
      ) : myRole && !myStatus?.acked ? (
        <button
          type="button"
          onClick={acknowledge}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-700 disabled:opacity-60"
        >
          {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
          {saving ? 'Saving…' : `Acknowledge as ${ACK_ROLES.find(r => r.key === myRole)?.label}`}
        </button>
      ) : myRole ? (
        <p className="text-[11px] text-emerald-700 font-medium">
          You acknowledged this scope{myStatus.at ? ` on ${fmtWhen(myStatus.at)}` : ''}.
        </p>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          Scheduling, the Project Manager and the Subcontractor each acknowledge this review.
        </p>
      )}
    </div>
  );
}