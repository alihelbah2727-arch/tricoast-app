import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { Link } from 'react-router-dom';
import { ClipboardList, Check, CheckCheck, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  ACK_ROLES, ackStatusFor, fetchAcksForQuotes, indexAcks, resolveAckRole, saveScopeAck,
} from '@/lib/scopeReviewAcks';

/**
 * Job alert banner listing the sold jobs whose scope review the signed-in
 * user's role has not acknowledged yet. Shown above the Scheduling and Project
 * Manager hubs and on the subcontractor dashboard.
 */
export default function ScopeReviewAcksBanner({ jobs = [], linkTo, className = '' }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(null);

  const myRole = resolveAckRole(user);
  const myRoleLabel = ACK_ROLES.find(r => r.key === myRole)?.label || '';

  const quoteIds = useMemo(() => Array.from(new Set(jobs.map(j => j?.id).filter(Boolean))), [jobs]);

  const { data: acks = [] } = useQuery({
    queryKey: ['scope-review-acks', 'bulk', myRole, quoteIds.join(',')],
    queryFn: () => fetchAcksForQuotes(quoteIds),
    enabled: !!myRole && quoteIds.length > 0,
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });

  const outstanding = useMemo(() => {
    if (!myRole) return [];
    const map = indexAcks(acks);
    return jobs
      .filter(j => j?.id)
      .map(job => ({ job, status: ackStatusFor(map, job.id) }))
      .filter(({ status }) => !status.roles.find(r => r.key === myRole)?.acked)
      .sort((a, b) => b.status.done - a.status.done);
  }, [jobs, acks, myRole]);

  const acknowledge = async (job) => {
    setSaving(job.id);
    try {
      await saveScopeAck({ quote: job, role: myRole, user });
      await queryClient.invalidateQueries({ queryKey: ['scope-review-acks'] });
    } catch {
      toast.error('Could not save your acknowledgement');
    } finally {
      setSaving(null);
    }
  };

  const acknowledgeAll = async () => {
    if (!outstanding.length) return;
    setSaving('all');
    try {
      for (const { job } of outstanding) {
        await saveScopeAck({ quote: job, role: myRole, user });
      }
      await queryClient.invalidateQueries({ queryKey: ['scope-review-acks'] });
      toast.success('Scope reviews acknowledged');
    } catch {
      toast.error('Could not save every acknowledgement');
    } finally {
      setSaving(null);
    }
  };

  if (!myRole || outstanding.length === 0) return null;

  const visible = expanded ? outstanding : outstanding.slice(0, 3);

  return (
    <section className={`rounded-xl border border-sky-300 bg-sky-50/70 overflow-hidden ${className}`}>
      <div className="flex items-center gap-3 px-4 py-2.5 border-b border-sky-200/80 bg-sky-100/60">
        <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-sky-500/15 shrink-0">
          <ClipboardList className="w-4 h-4 text-sky-700" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-sky-950">
            {outstanding.length} scope review{outstanding.length === 1 ? '' : 's'} waiting on {myRoleLabel}
          </p>
          <p className="text-[11px] text-sky-900/75">
            Review the job scope, then acknowledge so the other roles can see it is confirmed.
          </p>
        </div>
        <button
          type="button"
          onClick={acknowledgeAll}
          disabled={saving === 'all'}
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border border-sky-400 text-sky-950 bg-white/70 hover:bg-white transition-colors disabled:opacity-60"
        >
          <CheckCheck className="w-3.5 h-3.5" /> Acknowledge all
        </button>
      </div>

      <div className="divide-y divide-sky-200/70">
        {visible.map(({ job, status }) => (
          <div key={job.id} className="flex items-center gap-3 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Link
                  to={linkTo ? linkTo(job) : `/quote/${job.id}`}
                  className="text-sm font-semibold text-sky-950 underline underline-offset-2 hover:text-sky-900"
                >
                  {job.quote_number || 'Job'}
                </Link>
                {job.customer_name && (
                  <span className="text-xs text-sky-900/80 truncate">{job.customer_name}</span>
                )}
                {job.renovation_type && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-200/70 text-sky-900">
                    {job.renovation_type}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                {status.roles.map(r => (
                  <span
                    key={r.key}
                    className={`text-[10px] font-semibold rounded-full px-1.5 py-0.5 border ${
                      r.acked
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-white text-sky-900/50 border-dashed border-sky-300'
                    }`}
                    title={r.acked ? `Acknowledged${r.by ? ` by ${r.by}` : ''}` : 'Not yet acknowledged'}
                  >
                    {r.short}
                  </span>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => acknowledge(job)}
              disabled={saving === job.id}
              className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold border border-sky-400 text-sky-950 bg-white/70 hover:bg-white transition-colors disabled:opacity-60"
            >
              {saving === job.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
              Acknowledge
            </button>
          </div>
        ))}
      </div>

      {outstanding.length > 3 && (
        <div className="px-4 py-2 bg-sky-100/40 border-t border-sky-200/70 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setExpanded(v => !v)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-950 hover:text-sky-900"
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {expanded ? 'Show fewer' : `Show all ${outstanding.length}`}
          </button>
          <button
            type="button"
            onClick={acknowledgeAll}
            disabled={saving === 'all'}
            className="sm:hidden inline-flex items-center gap-1 text-xs font-semibold text-sky-950 disabled:opacity-60"
          >
            <CheckCheck className="w-3.5 h-3.5" /> Acknowledge all
          </button>
        </div>
      )}
    </section>
  );
}