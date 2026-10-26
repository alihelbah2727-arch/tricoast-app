import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { PhoneCall, Loader2, TrendingUp, Voicemail, PhoneOff, Ban, Clock } from 'lucide-react';
import { format } from 'date-fns';

const OUTCOME_STYLES = {
  'Hot Lead': 'bg-red-50 text-red-700 border-red-200',
  Qualified: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Nurture: 'bg-amber-50 text-amber-700 border-amber-200',
  'Not Qualified': 'bg-slate-100 text-slate-600 border-slate-200',
  'Wrong Number': 'bg-slate-100 text-slate-600 border-slate-200',
  'No Answer': 'bg-slate-100 text-slate-600 border-slate-200',
  Voicemail: 'bg-blue-50 text-blue-700 border-blue-200',
  'Callback Requested': 'bg-purple-50 text-purple-700 border-purple-200',
  'Do Not Call': 'bg-red-50 text-red-700 border-red-200',
  'Human Review Required': 'bg-orange-50 text-orange-700 border-orange-200',
};

const STATUS_STYLES = {
  answered: 'text-emerald-600',
  no_answer: 'text-slate-500',
  voicemail: 'text-blue-600',
  failed: 'text-red-500',
  busy: 'text-amber-600',
  cancelled: 'text-slate-400',
  opt_out: 'text-red-500',
  wrong_number: 'text-slate-500',
  transferred: 'text-purple-600',
  ringing: 'text-blue-500',
  queued: 'text-slate-400',
};

const fmtDuration = (secs) => {
  const s = Math.max(0, Math.floor(secs || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}m ${r}s` : `${r}s`;
};

/**
 * AI Call History — lists every AI qualification call attempt for a lead
 * (and its child leads), showing outcome, score, summary, duration, and timing.
 */
export default function AICallHistory({ lead, allLeads = [], open }) {
  // Include child lead ids so the parent view shows the full call history
  // across the whole project, mirroring the activity-log behaviour.
  const childIds = (allLeads || [])
    .filter((l) => l.parent_lead_id === lead?.id)
    .map((l) => l.id);
  const leadIds = [lead?.id, ...childIds].filter(Boolean);

  const { data: calls = [], isLoading } = useQuery({
    queryKey: ['leadAICallLogs', leadIds.join(',')],
    queryFn: async () => {
      if (leadIds.length === 1) {
        return base44.entities.AICallLog.filter({ lead_id: lead.id }, '-start_time', 200);
      }
      return base44.entities.AICallLog.filter({ lead_id: { $in: leadIds } }, '-start_time', 200);
    },
    enabled: !!lead?.id && open && leadIds.length > 0,
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-10">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!calls.length) {
    return (
      <div className="text-center py-10 text-muted-foreground">
        <PhoneCall className="w-8 h-8 mx-auto mb-2 opacity-30" />
        <p className="text-sm">No AI call attempts for this lead yet.</p>
        <p className="text-xs mt-1">Calls made by the AI assistant will be logged here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">{calls.length} AI call attempt{calls.length === 1 ? '' : 's'}</p>
      </div>
      {calls.map((c) => {
        const outcome = c.qualification_outcome;
        const outcomeStyle = OUTCOME_STYLES[outcome] || 'bg-slate-100 text-slate-600 border-slate-200';
        const statusStyle = STATUS_STYLES[c.call_status] || 'text-slate-500';
        const when = c.start_time || c.created_date;
        return (
          <div key={c.id} className="border border-border rounded-xl p-3 bg-card space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <PhoneCall className="w-4 h-4 text-primary" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">Attempt #{c.attempt_number || 1}</span>
                    <span className={`text-xs font-medium ${statusStyle}`}>{c.call_status}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {when ? format(new Date(when), 'MMM d, yyyy h:mm a') : '—'}
                    {c.consultant_name ? ` · ${c.consultant_name}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                {outcome && (
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${outcomeStyle}`}>
                    {outcome}
                  </span>
                )}
                {c.qualification_score > 0 && (
                  <span className="flex items-center gap-1 text-xs font-semibold text-foreground">
                    <TrendingUp className="w-3 h-3 text-primary" /> {c.qualification_score}/100
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground pl-10">
              {c.duration_seconds > 0 && (
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3" /> {fmtDuration(c.duration_seconds)}
                </span>
              )}
              {c.opt_out_detected && (
                <span className="flex items-center gap-1 text-red-500 font-medium">
                  <Ban className="w-3 h-3" /> Opt-out detected
                </span>
              )}
              {c.appointment_requested && (
                <span className="text-primary font-medium">Appointment requested</span>
              )}
              {c.transfer_attempted && (
                <span className="text-purple-600 font-medium">
                  Transferred {c.transfer_result ? `(${c.transfer_result})` : ''}
                </span>
              )}
            </div>

            {c.failure_reason && (
              <p className={`text-xs pl-10 ${['voicemail', 'no_answer'].includes(c.call_status) ? 'text-blue-600' : 'text-red-500'}`}>
                {['voicemail', 'no_answer'].includes(c.call_status) ? 'Detected: ' : 'Failure: '}{c.failure_reason}
              </p>
            )}

            {c.summary && (
              <div className="pl-10">
                <p className="text-[10px] font-semibold text-muted-foreground mb-0.5">Summary</p>
                <p className="text-sm text-foreground/90 leading-relaxed">{c.summary}</p>
              </div>
            )}

            {outcome === 'Not Qualified' && c.score_explanation && (
              <div className="pl-10">
                <p className="text-[10px] font-semibold text-muted-foreground mb-1">Why not qualified?</p>
                <div className="rounded-lg bg-muted/40 border border-border/60 p-2 space-y-0.5">
                  {c.score_explanation.split('\n').map((line, i) => {
                    const trimmed = line.trim().replace(/^•\s*/, '');
                    if (!trimmed) return null;
                    const match = trimmed.match(/\(\+(\d+)\/(\d+)\)$/);
                    const label = match ? trimmed.slice(0, -match[0].length).trim() : trimmed;
                    const pts = match ? match[1] : null;
                    const max = match ? match[2] : null;
                    return (
                      <div key={i} className="flex items-start justify-between gap-2 text-[11px]">
                        <span className="text-foreground/80">{label}</span>
                        {pts !== null && max !== null && (
                          <span className={`font-semibold shrink-0 ${Number(pts) < Number(max) / 2 ? 'text-red-500' : 'text-muted-foreground'}`}>
                            +{pts}/{max}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}