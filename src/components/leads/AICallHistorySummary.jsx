import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { PhoneCall, Loader2, TrendingUp } from 'lucide-react';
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

/**
 * Compact AI call history summary for the lead overview card. Shows every
 * attempt with its final outcome badge and the generated summary text.
 * The full per-attempt breakdown lives in the AI Calls tab (AICallHistory).
 */
export default function AICallHistorySummary({ lead, allLeads = [], expanded = false }) {
  const childIds = (allLeads || [])
    .filter((l) => l.parent_lead_id === lead?.id)
    .map((l) => l.id);
  const leadIds = [lead?.id, ...childIds].filter(Boolean);

  const { data: calls = [], isLoading } = useQuery({
    queryKey: ['leadAICallLogsSummary', leadIds.join(',')],
    queryFn: async () => {
      if (leadIds.length === 1) {
        return base44.entities.AICallLog.filter({ lead_id: lead.id }, '-start_time', 200);
      }
      return base44.entities.AICallLog.filter({ lead_id: { $in: leadIds } }, '-start_time', 200);
    },
    enabled: !!lead?.id && leadIds.length > 0,
  });

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading AI call history…
      </div>
    );
  }

  if (!calls.length) {
    return (
      <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
        <PhoneCall className="w-3.5 h-3.5 opacity-40" /> No AI call attempts yet.
      </div>
    );
  }

  const shown = expanded ? calls : calls.slice(0, 3);

  return (
    <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold flex items-center gap-1.5">
          <PhoneCall className="w-3.5 h-3.5 text-primary" /> AI Call History
        </p>
        <span className="text-[10px] text-muted-foreground">{calls.length} attempt{calls.length === 1 ? '' : 's'}</span>
      </div>
      <div className="space-y-2">
        {shown.map((c) => {
          const outcome = c.qualification_outcome;
          const outcomeStyle = OUTCOME_STYLES[outcome] || 'bg-slate-100 text-slate-600 border-slate-200';
          const when = c.start_time || c.created_date;
          return (
            <div key={c.id} className="border border-border/70 rounded-lg p-2 bg-card space-y-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium">Attempt #{c.attempt_number || 1}</span>
                    <span className="text-[10px] text-muted-foreground">
                      {when ? format(new Date(when), 'MMM d, yyyy h:mm a') : '—'}
                    </span>
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    Status: {c.call_status}{c.duration_seconds > 0 ? ` · ${Math.floor(c.duration_seconds / 60)}m ${c.duration_seconds % 60}s` : ''}
                    {c.opt_out_detected ? ' · Opt-out' : ''}
                    {c.appointment_requested ? ' · Appointment' : ''}
                    {['voicemail', 'no_answer'].includes(c.call_status) && c.failure_reason ? ` · ${c.failure_reason}` : ''}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  {outcome && (
                    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${outcomeStyle}`}>
                      {outcome}
                    </span>
                  )}
                  {c.qualification_score > 0 && (
                    <span className="flex items-center gap-0.5 text-[10px] font-semibold text-foreground">
                      <TrendingUp className="w-3 h-3 text-primary" /> {c.qualification_score}/100
                    </span>
                  )}
                </div>
              </div>
              {c.summary && (
                <p className="text-xs text-foreground/90 leading-relaxed">{c.summary}</p>
              )}
              {c.failure_reason && !c.summary && (
                <p className={`text-xs ${['voicemail', 'no_answer'].includes(c.call_status) ? 'text-blue-600' : 'text-red-500'}`}>
                  {['voicemail', 'no_answer'].includes(c.call_status) ? 'Detected: ' : 'Failure: '}{c.failure_reason}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {calls.length > 3 && !expanded && (
        <p className="text-[10px] text-muted-foreground">{calls.length - 3} more — see the AI Calls tab for the full log.</p>
      )}
    </div>
  );
}