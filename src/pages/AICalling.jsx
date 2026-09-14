import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  PhoneCall, Loader2, Play, Pause, X, RefreshCw, Ban, User, FileText,
  Phone, Clock, CheckCircle2, XCircle, Calendar, Mic, TrendingUp, ListChecks,
} from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';

const STATUS_BADGE = {
  queued: 'bg-blue-50 text-blue-700',
  calling: 'bg-amber-50 text-amber-700',
  completed: 'bg-emerald-50 text-emerald-700',
  failed: 'bg-red-50 text-red-700',
  paused: 'bg-slate-100 text-slate-700',
  cancelled: 'bg-slate-100 text-slate-500',
  routing_exception: 'bg-orange-50 text-orange-700',
  do_not_call: 'bg-red-100 text-red-800',
};

export default function AICalling() {
  const qc = useQueryClient();
  const [filters, setFilters] = useState({});
  const [selectedLog, setSelectedLog] = useState(null);
  const [drawer, setDrawer] = useState(null);
  const [busy, setBusy] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['aiCallingDashboard', filters],
    queryFn: () => base44.functions.invoke('getAICallingDashboard', filters),
    refetchInterval: 30000,
  });
  const dashboard = data?.data || data || { summary: {}, queue: [] };

  const REASON_LABELS = {
    already_calling: 'A call is already in progress for this lead',
    do_not_call: 'This lead is marked Do Not Call',
    routing_exception: 'No consultant could be routed — check routing rules',
    max_attempts_reached: 'Maximum call attempts reached',
    enqueue_failed: 'Could not enqueue this lead',
    vapi_error: 'Vapi call failed to start',
  };
  const friendlyReason = (r) => REASON_LABELS[r] || r || 'Action not allowed';

  const act = async (fn, payload, label) => {
    setBusy(label);
    try {
      const res = await base44.functions.invoke(fn, payload);
      const d = res?.data || res;
      if (d?.ok) { toast.success(`${label} done`); qc.invalidateQueries({ queryKey: ['aiCallingDashboard'] }); }
      else toast.error(`${label} failed: ${friendlyReason(d?.reason)}`);
    } catch (e) { toast.error(`${label} failed: ${e.message || 'error'}`); }
    finally { setBusy(''); }
  };

  const SummaryCard = ({ icon: Icon, label, value }) => (
    <Card className="p-3.5">
      <div className="flex items-center gap-2 text-muted-foreground"><Icon className="w-3.5 h-3.5" /><span className="text-xs">{label}</span></div>
      <p className="text-2xl font-bold mt-1">{value}</p>
    </Card>
  );

  const s = dashboard.summary || {};

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-xl bg-primary/10"><PhoneCall className="w-5 h-5 text-primary" /></div>
        <div>
          <h1 className="text-2xl font-bold">AI Lead Calling</h1>
          <p className="text-sm text-muted-foreground">Vapi-powered lead qualification & routing</p>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
        <SummaryCard icon={Clock} label="Waiting to Call" value={s.waiting_to_call || 0} />
        <SummaryCard icon={PhoneCall} label="In Progress" value={s.in_progress || 0} />
        <SummaryCard icon={Phone} label="Calls Today" value={s.calls_today || 0} />
        <SummaryCard icon={CheckCircle2} label="Answered" value={s.answered || 0} />
        <SummaryCard icon={TrendingUp} label="Qualified" value={s.qualified || 0} />
        <SummaryCard icon={Calendar} label="Appointments" value={s.appointments_booked || 0} />
        <SummaryCard icon={ListChecks} label="Callbacks" value={s.callbacks_required || 0} />
        <SummaryCard icon={XCircle} label="Failed" value={s.failed_calls || 0} />
        <SummaryCard icon={Ban} label="Do Not Call" value={s.do_not_call || 0} />
        <SummaryCard icon={TrendingUp} label="Qual. Rate" value={`${s.qualification_rate || 0}%`} />
        <SummaryCard icon={Calendar} label="Booking Rate" value={`${s.booking_rate || 0}%`} />
        <SummaryCard icon={Clock} label="Avg Duration" value={`${Math.round((s.average_call_duration || 0) / 60)}m`} />
      </div>

      {/* Filters */}
      <Card className="p-3 grid grid-cols-2 md:grid-cols-4 gap-2">
        <Input placeholder="Store #" value={filters.store_number || ''} onChange={(e) => setFilters((f) => ({ ...f, store_number: e.target.value }))} />
        <Input placeholder="Region" value={filters.region || ''} onChange={(e) => setFilters((f) => ({ ...f, region: e.target.value }))} />
        <Input placeholder="Consultant email" value={filters.consultant_email || ''} onChange={(e) => setFilters((f) => ({ ...f, consultant_email: e.target.value }))} />
        <Input placeholder="Lead type" value={filters.renovation_type || ''} onChange={(e) => setFilters((f) => ({ ...f, renovation_type: e.target.value }))} />
      </Card>

      {/* Queue table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                {['Lead', 'Phone', 'Store', 'Type', 'Consultant', 'Priority', 'Scheduled', 'Attempts', 'Status', 'Last Outcome', 'Actions'].map((h) => (
                  <th key={h} className="text-left font-medium px-3 py-2 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {(dashboard.queue || []).map((q) => (
                <tr key={q.id} className="hover:bg-muted/30">
                  <td className="px-3 py-2 font-medium">{q.customer_name}</td>
                  <td className="px-3 py-2 text-muted-foreground">{q.phone}</td>
                  <td className="px-3 py-2">{q.store_number || '—'}</td>
                  <td className="px-3 py-2">{q.renovation_type || '—'}</td>
                  <td className="px-3 py-2">{q.assigned_to_name || '—'}</td>
                  <td className="px-3 py-2"><Badge variant="outline" className="text-xs">{q.priority}</Badge></td>
                  <td className="px-3 py-2 text-xs">{q.scheduled_call_at ? format(new Date(q.scheduled_call_at), 'MMM d HH:mm') : '—'}</td>
                  <td className="px-3 py-2">{q.attempts}/{q.max_attempts}</td>
                  <td className="px-3 py-2"><Badge className={`text-xs ${STATUS_BADGE[q.status] || ''}`}>{q.status}</Badge></td>
                  <td className="px-3 py-2 text-xs">{q.last_outcome || '—'}</td>
                  <td className="px-3 py-2">
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" className="h-7 px-2" disabled={busy === 'Call Now'} onClick={() => act('startLeadQualificationCall', { queue_id: q.id, source: 'manual_call_now' }, 'Call Now')} title="Call Now"><PhoneCall className="w-3.5 h-3.5" /></Button>
                      <Button size="sm" variant="ghost" className="h-7 px-2" disabled={busy === 'Retry'} onClick={() => act('retryFailedLeadCall', { queue_id: q.id, force: true }, 'Retry')} title="Retry (override eligibility)"><RefreshCw className="w-3.5 h-3.5" /></Button>
                      <Button size="sm" variant="ghost" className="h-7 px-2" disabled={busy === 'Cancel'} onClick={() => act('cancelQueuedLeadCall', { queue_id: q.id }, 'Cancel')} title="Cancel"><X className="w-3.5 h-3.5" /></Button>
                      <Button size="sm" variant="ghost" className="h-7 px-2" disabled={busy === 'DNC'} onClick={() => act('cancelQueuedLeadCall', { queue_id: q.id, reason: 'do_not_call' }, 'DNC')} title="Mark Do Not Call"><Ban className="w-3.5 h-3.5" /></Button>
                      {q.last_call_id && <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setDrawer(q.last_call_id)} title="View Details"><FileText className="w-3.5 h-3.5" /></Button>}
                    </div>
                  </td>
                </tr>
              ))}
              {!isLoading && (dashboard.queue || []).length === 0 && (
                <tr><td colSpan={11} className="px-3 py-8 text-center text-muted-foreground">No calls in queue</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Call details drawer */}
      {drawer && <CallDetailsDrawer callLogId={drawer} onClose={() => setDrawer(null)} />}
    </div>
  );
}

function CallDetailsDrawer({ callLogId, onClose }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    base44.functions.invoke('getAICallDetails', { call_log_id: callLogId }).then((r) => setData(r?.data || r));
  }, [callLogId]);
  if (!data) return <div className="fixed inset-0 right-0 bg-black/30 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin" /></div>;
  const log = data.log || {};
  return (
    <div className="fixed inset-0 z-50 flex justify-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40" />
      <div className="relative w-full max-w-xl bg-background h-full overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-background border-b px-5 py-3 flex items-center justify-between">
          <h3 className="font-semibold">Call Details</h3>
          <Button size="icon" variant="ghost" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div><span className="text-muted-foreground">Customer:</span> {data.lead?.customer_name}</div>
            <div><span className="text-muted-foreground">Outcome:</span> <Badge>{log.qualification_outcome}</Badge></div>
            <div><span className="text-muted-foreground">Score:</span> {log.qualification_score}/100</div>
            <div><span className="text-muted-foreground">Duration:</span> {Math.round((log.duration_seconds || 0) / 60)}m</div>
            <div><span className="text-muted-foreground">Consultant:</span> {log.consultant_name}</div>
            <div><span className="text-muted-foreground">Attempt:</span> {log.attempt_number}</div>
          </div>
          {log.summary && (
            <div>
              <p className="text-xs font-semibold mb-1">Summary</p>
              <p className="text-sm text-muted-foreground">{log.summary}</p>
            </div>
          )}
          {log.score_explanation && (
            <div>
              <p className="text-xs font-semibold mb-1">Score breakdown</p>
              <pre className="text-xs whitespace-pre-wrap text-muted-foreground bg-muted/40 p-3 rounded-md">{log.score_explanation}</pre>
            </div>
          )}
          {log.structured_answers && Object.keys(log.structured_answers).length > 0 && (
            <div>
              <p className="text-xs font-semibold mb-1">Structured answers</p>
              <div className="space-y-1.5">
                {Object.entries(log.structured_answers).map(([k, v]) => (
                  <div key={k} className="text-sm"><span className="font-medium">{k}:</span> <span className="text-muted-foreground">{String(v)}</span></div>
                ))}
              </div>
            </div>
          )}
          {data.can_view_recording && log.recording_url && (
            <div>
              <p className="text-xs font-semibold mb-1 flex items-center gap-1"><Mic className="w-3.5 h-3.5" /> Recording</p>
              <audio controls src={log.recording_url} className="w-full" />
            </div>
          )}
          {data.can_view_recording && log.transcript_text && (
            <div>
              <p className="text-xs font-semibold mb-1">Transcript</p>
              <pre className="text-xs whitespace-pre-wrap text-muted-foreground bg-muted/40 p-3 rounded-md max-h-72 overflow-y-auto">{log.transcript_text}</pre>
            </div>
          )}
          {data.assignments?.length > 0 && (
            <div>
              <p className="text-xs font-semibold mb-1">Assignment</p>
              <p className="text-sm">{data.assignments[0].consultant_name} — {data.assignments[0].assignment_reason}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}