import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { PhoneCall, Loader2, TrendingUp, Clock, Ban, Play, FileText, AlertTriangle } from 'lucide-react';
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
  return m > 0 ? `${m}m ${s % 60}s` : `${s}s`;
};

const prettyKey = (key) => String(key).replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** One AI call attempt with every detail the consultant needs: outcome, score,
 *  answers, summary, recording playback and the full transcript. */
export default function AICallCard({ call, questionLabels = {} }) {
  const [recording, setRecording] = useState({ url: null, loading: false, error: '' });
  const outcome = call.qualification_outcome;
  const when = call.start_time || call.created_date;
  const answers = Object.entries(call.structured_answers || {}).filter(([, v]) => String(v || '').trim());

  const loadRecording = async () => {
    setRecording({ url: null, loading: true, error: '' });
    try {
      const res = await base44.functions.invoke('getAICallRecordingUrl', { call_log_id: call.id });
      const data = res?.data || res;
      if (data?.error) setRecording({ url: null, loading: false, error: data.error });
      else if (data?.url) setRecording({ url: data.url, loading: false, error: '' });
      else setRecording({ url: null, loading: false, error: 'No recording available' });
    } catch (err) {
      setRecording({ url: null, loading: false, error: err?.message || 'Could not load the recording' });
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
            <PhoneCall className="h-4 w-4 text-primary" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">Attempt #{call.attempt_number || 1}</span>
              <span className={`text-xs font-medium ${STATUS_STYLES[call.call_status] || 'text-slate-500'}`}>
                {call.call_status}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {when ? format(new Date(when), 'MMM d, yyyy h:mm a') : '—'}
              {call.consultant_name ? ` · ${call.consultant_name}` : ''}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {outcome && (
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${OUTCOME_STYLES[outcome] || 'border-slate-200 bg-slate-100 text-slate-600'}`}>
              {outcome}
            </span>
          )}
          {call.qualification_score > 0 && (
            <span className="flex items-center gap-1 text-xs font-semibold">
              <TrendingUp className="h-3 w-3 text-primary" /> {call.qualification_score}/100
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-10 text-xs text-muted-foreground">
        {call.duration_seconds > 0 && (
          <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {fmtDuration(call.duration_seconds)}</span>
        )}
        {call.customer_sentiment && <span className="capitalize">Sentiment: {call.customer_sentiment}</span>}
        {call.opt_out_detected && (
          <span className="flex items-center gap-1 font-medium text-red-500"><Ban className="h-3 w-3" /> Opt-out detected</span>
        )}
        {call.appointment_requested && <span className="font-medium text-primary">Appointment requested</span>}
        {call.callback_at && (
          <span className="font-medium text-purple-600">Callback {format(new Date(call.callback_at), 'MMM d, h:mm a')}</span>
        )}
        {call.transfer_attempted && (
          <span className="font-medium text-purple-600">Transferred {call.transfer_result ? `(${call.transfer_result})` : ''}</span>
        )}
      </div>

      {call.failure_reason && (
        <p className={`pl-10 text-xs ${['voicemail', 'no_answer'].includes(call.call_status) ? 'text-blue-600' : 'text-red-500'}`}>
          {['voicemail', 'no_answer'].includes(call.call_status) ? 'Detected: ' : 'Failure: '}{call.failure_reason}
        </p>
      )}

      {call.summary && (
        <div className="pl-10">
          <p className="mb-0.5 text-[10px] font-semibold text-muted-foreground">Summary</p>
          <p className="text-sm leading-relaxed text-foreground/90">{call.summary}</p>
        </div>
      )}

      {answers.length > 0 && (
        <div className="pl-10">
          <p className="mb-1 text-[10px] font-semibold text-muted-foreground">Qualification answers</p>
          <div className="space-y-1 rounded-lg border border-border/60 bg-muted/30 p-2">
            {answers.map(([key, value]) => (
              <div key={key} className="text-[11px] leading-snug">
                <span className="text-muted-foreground">{questionLabels[key] || prettyKey(key)}: </span>
                <span className="font-medium text-foreground/90">{String(value)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {call.score_explanation && (
        <details className="pl-10">
          <summary className="cursor-pointer text-[11px] font-semibold text-muted-foreground">Score breakdown</summary>
          <div className="mt-1 space-y-0.5 rounded-lg border border-border/60 bg-muted/40 p-2">
            {String(call.score_explanation).split('\n').map((line, i) => {
              const trimmed = line.trim().replace(/^•\s*/, '');
              if (!trimmed) return null;
              const match = trimmed.match(/\(\+(\d+)\/(\d+)\)$/);
              const label = match ? trimmed.slice(0, -match[0].length).trim() : trimmed;
              return (
                <div key={i} className="flex items-start justify-between gap-2 text-[11px]">
                  <span className="text-foreground/80">{label}</span>
                  {match && (
                    <span className={`shrink-0 font-semibold ${Number(match[1]) < Number(match[2]) / 2 ? 'text-red-500' : 'text-muted-foreground'}`}>
                      +{match[1]}/{match[2]}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </details>
      )}

      {(call.can_view_recording || call.transcript_text) && (
        <div className="space-y-2 pl-10">
          {call.can_view_recording && (
            <div>
              {!recording.url && (
                <button
                  type="button"
                  onClick={loadRecording}
                  disabled={recording.loading}
                  className="inline-flex items-center gap-1.5 rounded-md border border-input px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-muted disabled:opacity-50"
                >
                  {recording.loading
                    ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    : <Play className="h-3.5 w-3.5" />}
                  {recording.loading ? 'Loading recording…' : 'Play recording'}
                </button>
              )}
              {recording.error && (
                <p className="mt-1 flex items-center gap-1 text-[11px] text-red-500">
                  <AlertTriangle className="h-3 w-3" /> {recording.error}
                </p>
              )}
              {recording.url && (
                <audio controls autoPlay src={recording.url} className="w-full max-w-md">
                  <track kind="captions" />
                </audio>
              )}
            </div>
          )}
          {call.transcript_text && (
            <details>
              <summary className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                <FileText className="h-3 w-3" /> Show transcript
              </summary>
              <p className="mt-1 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border/60 bg-muted/20 p-2 text-[11px] leading-relaxed text-foreground/85">
                {call.transcript_text}
              </p>
            </details>
          )}
        </div>
      )}
    </div>
  );
}