import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  PhoneCall, Loader2, RefreshCw, Ban, FileText,
  Phone, Clock, CheckCircle2, XCircle, Calendar, Mic, TrendingUp, ListChecks,
  Headphones, Voicemail, PhoneOff, X, Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import CallingAnalytics from '@/components/ai-calling/CallingAnalytics';
import LiveListenPlayer from '@/components/ai-calling/LiveListenPlayer';
import { Combobox } from '@/components/ui/combobox';
import StoreSelector from '@/components/ai-calling/StoreSelector';
import { formatPersonName } from '@/lib/displayName';

const STATUS_BADGE = {
  queued: 'bg-[#eef0ff] text-[#4f48a9]',
  calling: 'bg-[#fff0ed] text-[#d65340]',
  completed: 'bg-[#e8f4ed] text-[#27724c]',
  failed: 'bg-[#fff0ed] text-[#d65340]',
  paused: 'bg-[#eef0ff] text-[#4f48a9]',
  cancelled: 'bg-[#eef0ff] text-[#4f48a9]',
  routing_exception: 'bg-[#fff0ed] text-[#d65340]',
  do_not_call: 'bg-[#fff0ed] text-[#d65340]',
};

const HERO_IMG = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/b6ab83084_generated_054790af.jpg';

const METRICS = [
  { key: 'waiting_to_call', label: 'Waiting to Call', Icon: Clock },
  { key: 'in_progress', label: 'In Progress', Icon: PhoneCall },
  { key: 'calls_today', label: 'Calls Today', Icon: Phone },
  { key: 'answered', label: 'Answered', Icon: CheckCircle2 },
  { key: 'qualified', label: 'Qualified', Icon: TrendingUp },
  { key: 'appointments_booked', label: 'Appointments', Icon: Calendar },
  { key: 'callbacks_required', label: 'Callbacks', Icon: ListChecks },
  { key: 'failed_calls', label: 'Failed', Icon: XCircle },
  { key: 'do_not_call', label: 'Do Not Call', Icon: Ban },
  { key: 'qualification_rate', label: 'Qual. Rate', Icon: TrendingUp, suffix: '%' },
  { key: 'booking_rate', label: 'Booking Rate', Icon: Calendar, suffix: '%' },
  { key: 'average_call_duration', label: 'Avg Duration', Icon: Clock, fmt: (v) => `${Math.round((v || 0) / 60)}m` },
];

const initials = (name) => (name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?';

const fmtElapsed = (secs) => {
  const s = Math.max(0, Math.floor(secs));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
};

const fmtDuration = (secs) => {
  const s = Math.max(0, Math.floor(secs));
  if (!s) return '—';
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
};

// Historical display rule: voicemail / no-answer / busy / failed / wrong-number
// and opt-out attempts never reached a live conversation, so they must render
// as Voicemail / No Answer / Wrong Number / Do Not Call — never as Qualified or
// Hot Lead — regardless of any stale qualification_outcome left on older call
// logs before the guard shipped. The score is hidden for these statuses too.
const NON_CONTACT_OUTCOMES = {
  voicemail: 'Voicemail',
  no_answer: 'No Answer',
  busy: 'No Answer',
  failed: 'No Answer',
  wrong_number: 'Wrong Number',
  opt_out: 'Do Not Call',
};
const effectiveCallOutcome = (log) => {
  const cs = log?.call_status;
  if (cs && NON_CONTACT_OUTCOMES[cs]) return NON_CONTACT_OUTCOMES[cs];
  return log?.qualification_outcome || '—';
};
const isNonContactCall = (log) => {
  const cs = log?.call_status;
  return !!(cs && NON_CONTACT_OUTCOMES[cs]);
};

const sentimentChip = (sentiment) => {
  const s = (sentiment || '').toLowerCase();
  if (['positive', 'interested'].includes(s)) return { label: 'Positive', hot: true };
  if (s === 'neutral') return { label: 'Neutral', hot: false };
  if (['negative', 'frustrated'].includes(s)) return { label: 'Frustrated', hot: false };
  return { label: 'In Progress', hot: false };
};

export default function AICalling() {
  const qc = useQueryClient();
  const [filters, setFilters] = useState({});
  const [drawer, setDrawer] = useState(null);
  const [busy, setBusy] = useState('');
  const [now, setNow] = useState(Date.now());
  const [view, setView] = useState('dashboard');
  const [selected, setSelected] = useState([]);
  const [listenCall, setListenCall] = useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ['aiCallingDashboard', filters],
    queryFn: () => base44.functions.invoke('getAICallingDashboard', filters),
    refetchInterval: (query) => {
      const d = query?.state?.data;
      const live = d?.live_calls || d?.data?.live_calls || [];
      return live.length ? 5000 : 30000;
    },
  });
  const dashboard = data?.data || data || { summary: {}, queue: [], live_calls: [] };
  const live = dashboard.live_calls || [];

  const queueRows = dashboard.queue || [];
  const allSelected = queueRows.length > 0 && selected.length === queueRows.length;
  const toggleAll = (checked) => setSelected(checked ? queueRows.map((q) => q.id) : []);
  const toggleRow = (id, checked) => setSelected((prev) => checked ? [...prev, id] : prev.filter((x) => x !== id));

  const bulkDelete = async () => {
    if (!selected.length) return;
    if (!window.confirm(`Delete ${selected.length} selected row${selected.length > 1 ? 's' : ''} from the queue? This cannot be undone.`)) return;
    setBusy('Bulk Delete');
    try {
      const res = await base44.functions.invoke('bulkDeleteAICallQueueRows', { queue_ids: selected });
      const d = res?.data || res;
      if (d?.ok) {
        toast.success(`Deleted ${d.deleted || 0} row${(d.deleted || 0) !== 1 ? 's' : ''}${d.skipped ? ` (${d.skipped} in-progress skipped)` : ''}`);
        setSelected([]);
        qc.invalidateQueries({ queryKey: ['aiCallingDashboard'] });
      } else {
        toast.error(`Bulk delete failed: ${d?.error || 'unknown error'}`);
      }
    } catch (e) {
      toast.error(`Bulk delete failed: ${e.message || 'error'}`);
    } finally {
      setBusy('');
    }
  };

  // Tick the live elapsed timers every second while calls are in progress.
  useEffect(() => {
    if (!live.length) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live.length]);

  // Drop selections that no longer exist in the queue after a refetch.
  useEffect(() => {
    if (!selected.length) return;
    const ids = new Set((dashboard.queue || []).map((q) => q.id));
    setSelected((prev) => {
      const next = prev.filter((id) => ids.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [dashboard.queue]);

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

  const s = dashboard.summary || {};

  return (
    <div className="space-y-0">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-[26px] p-[30px_34px_32px] bg-[#101d56] text-white shadow-[0_20px_45px_rgba(23,31,92,0.18)] animate-[rise_0.7s_cubic-bezier(0.2,0.8,0.2,1)_both]">
        <div
          className="absolute inset-0"
          style={{ background: `linear-gradient(90deg,rgba(8,19,66,0.94) 0%,rgba(19,25,100,0.77) 48%,rgba(24,26,105,0.36) 100%), url('${HERO_IMG}') center/cover` }}
        />
        <div className="relative">
          <div className="flex items-center gap-2.5 mb-5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#ffac8f]">
            <span className="w-2 h-2 rounded-full bg-[#ff765f] shadow-[0_0_0_6px_rgba(255,118,95,0.16)] animate-livedot" />
            AI Lead Calling
          </div>
          <h1 className="m-0 text-[30px] leading-[1.08] tracking-[-0.04em] font-extrabold">AI Lead Calling</h1>
          <p className="mt-2.5 text-[14px] text-[#cbd3ff]">Vapi-powered lead qualification & routing</p>
        </div>
        <div className="absolute top-[30px] right-[34px] flex gap-1.5 z-10">
          {[
            { key: 'dashboard', label: 'Dashboard' },
            { key: 'analytics', label: 'Analytics' },
          ].map((v) => (
            <button
              key={v.key}
              type="button"
              onClick={() => setView(v.key)}
              className={`px-3 py-1.5 rounded-[9px] text-[11px] font-semibold transition-all ${
                view === v.key
                  ? 'bg-[#ff765f] text-white shadow-[0_4px_12px_rgba(255,118,95,0.4)]'
                  : 'bg-white/10 text-[#cbd3ff] hover:bg-white/20'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
      </section>

      {view === 'analytics' ? (
        <section className="mt-[25px]">
          <CallingAnalytics filters={filters} />
        </section>
      ) : (
      <>
      {/* In Progress / live monitoring */}
      <section className="mt-[25px]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="m-0 text-[17px] tracking-[-0.02em] font-semibold">In Progress</h2>
          <span className="text-[12px] text-[#687394]">{s.calls_today || 0} calls today</span>
        </div>

        {live.length === 0 ? (
          <div className="rounded-[18px] border border-[#e0e5f4] bg-[#f8f9ff] px-5 py-10 text-center text-[13px] text-[#7a84a2]">
            No calls in progress right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {live.map((c, i) => {
              const sent = sentimentChip(c.customer_sentiment);
              const elapsed = c.start_time ? (now - new Date(c.start_time).getTime()) / 1000 : null;
              return (
                <article
                  key={c.id}
                  className="relative overflow-hidden min-h-[224px] p-[18px] border border-[rgba(113,130,220,0.35)] rounded-[18px] text-white shadow-[0_12px_25px_rgba(27,35,106,0.14)] animate-[rise_0.7s_cubic-bezier(0.2,0.8,0.2,1)_both]"
                  style={{ background: 'linear-gradient(145deg,rgba(38,47,132,0.98),rgba(19,27,83,0.98))', animationDelay: `${i * 0.08}s` }}
                >
                  <span
                    className="pointer-events-none absolute w-[150px] h-[150px] -right-[58px] -bottom-[72px] rounded-full border border-[rgba(130,148,255,0.32)]"
                    style={{ boxShadow: '0 0 0 18px rgba(130,148,255,0.06),0 0 0 38px rgba(130,148,255,0.04)' }}
                  />
                  <div className="relative">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 text-[14px] font-bold">
                        <span className="grid place-items-center w-[30px] h-[30px] rounded-[10px] bg-[#ff765f] text-white text-[12px]">{initials(c.customer_name)}</span>
                        {c.customer_name || 'Unknown caller'}
                      </div>
                      <span className="tabular-nums text-[#ffb19c] text-[13px] font-bold">{elapsed == null ? '—' : fmtElapsed(elapsed)}</span>
                    </div>

                    <div className="flex gap-[7px] my-[15px_0_12px]">
                      <span className={`px-2 py-[5px] rounded-full text-[10px] ${sent.hot ? 'bg-[rgba(255,118,95,0.18)] text-[#ffc0ae]' : 'bg-white/10 text-[#e1e5ff]'}`}>{sent.label}</span>
                      <span className="px-2 py-[5px] rounded-full bg-white/10 text-[#e1e5ff] text-[10px]">In Progress</span>
                    </div>

                    <div className="min-h-[57px] px-[11px] py-[10px] border-l-2 border-[#ff765f] bg-[rgba(8,14,55,0.28)] text-[#c8d0fa] text-[11px] leading-[1.55]">
                      {(c.transcript_lines || []).length === 0 ? (
                        <div>Connecting…</div>
                      ) : (
                        c.transcript_lines.map((line, idx) => (
                          <div key={idx} className={idx > 0 ? 'mt-[3px] text-white' : ''}>&ldquo;{line.replace(/^["']|["']$/g, '')}&rdquo;</div>
                        ))
                      )}
                    </div>

                    <div className="mt-3 text-[#9da9e4] text-[11px]">Consultant: {c.consultant_name || '—'}</div>

                    <div className="flex gap-[7px] mt-[14px]">
                      <button
                        type="button"
                        disabled={!c.id && !c.queue_id}
                        onClick={() => setListenCall({ queueId: c.queue_id, recordingUrl: c.recording_url || '', customerName: c.customer_name })}
                        title={c.recording_url ? 'Play recording' : 'Listen in to the live call'}
                        className="border border-[#ff765f] bg-[#ff765f] px-2.5 py-[7px] rounded-[8px] text-white text-[10px] font-semibold cursor-pointer transition-all hover:bg-white hover:text-[#182263] hover:shadow-[0_5px_14px_rgba(0,0,0,0.18)] active:bg-[#ffc0ae] active:text-[#182263] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-[#ff765f] disabled:hover:text-white"
                      >
                        <Headphones className="w-3 h-3 inline mr-1" />Listen-in
                      </button>
                      <button
                        type="button"
                        disabled={!c.queue_id || busy === 'Send to voicemail'}
                        onClick={() => act('cancelQueuedLeadCall', { queue_id: c.queue_id, reason: 'voicemail' }, 'Send to voicemail')}
                        className="border border-white/20 bg-white/10 px-2.5 py-[7px] rounded-[8px] text-white text-[10px] font-semibold cursor-pointer transition-all hover:bg-white hover:text-[#182263] hover:shadow-[0_5px_14px_rgba(0,0,0,0.18)] active:bg-[#ffc0ae] active:text-[#182263] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white/10 disabled:hover:text-white"
                      >
                        <Voicemail className="w-3 h-3 inline mr-1" />Send to voicemail
                      </button>
                      <button
                        type="button"
                        disabled={!c.queue_id || busy === 'Hang up'}
                        onClick={() => act('cancelQueuedLeadCall', { queue_id: c.queue_id }, 'Hang up')}
                        className="border border-white/20 bg-white/10 px-2.5 py-[7px] rounded-[8px] text-white text-[10px] font-semibold cursor-pointer transition-all hover:bg-white hover:text-[#182263] hover:shadow-[0_5px_14px_rgba(0,0,0,0.18)] active:bg-[#ffc0ae] active:text-[#182263] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white/10 disabled:hover:text-white"
                      >
                        <PhoneOff className="w-3 h-3 inline mr-1" />Hang up
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Summary */}
      <section className="mt-[25px]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="m-0 text-[17px] tracking-[-0.02em] font-semibold">Summary</h2>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
          {METRICS.map((m, i) => (
            <div
              key={m.key}
              className="min-h-[86px] p-[13px_14px] border border-[#e0e5f4] rounded-[14px] bg-white shadow-[0_7px_20px_rgba(46,59,123,0.07)] animate-[rise_0.6s_ease_both]"
              style={{ animationDelay: i >= 6 ? '0.08s' : '0s' }}
            >
              <div className="flex items-center gap-2 text-[#727d9d] text-[11px] leading-[1.2]">
                <m.Icon className="w-3.5 h-3.5" /> {m.label}
              </div>
              <div className="mt-2 text-[#17235e] text-[23px] font-extrabold tracking-[-0.04em]">
                {m.fmt ? m.fmt(s[m.key]) : `${s[m.key] || 0}${m.suffix || ''}`}
              </div>
            </div>
          ))}
        </div>
      </section>

      <StoreSelector />

      {/* Filters */}
      <section className="mt-[25px]">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 p-[13px] border border-[#e0e5f4] rounded-[14px] bg-[#f8f9ff]">
          <Combobox
            placeholder="Store #"
            searchPlaceholder="Search store…"
            value={filters.store_number || ''}
            onValueChange={(v) => setFilters((f) => ({ ...f, store_number: v }))}
            options={[
              { value: '', label: 'All stores' },
              ...Array.from(new Set(queueRows.map((q) => q.store_number).filter(Boolean))).map((sn) => ({ value: sn, label: sn })),
            ]}
            className="border-[#dbe1f0] rounded-[9px] bg-white"
          />
          <Combobox
            placeholder="Region"
            searchPlaceholder="Search region…"
            value={filters.region || ''}
            onValueChange={(v) => setFilters((f) => ({ ...f, region: v }))}
            options={[
              { value: '', label: 'All regions' },
              ...Array.from(new Set(queueRows.map((q) => q.region).filter(Boolean))).map((r) => ({ value: r, label: r })),
            ]}
            className="border-[#dbe1f0] rounded-[9px] bg-white"
          />
          <Combobox
            placeholder="Consultant"
            searchPlaceholder="Search consultant…"
            value={filters.consultant_email || ''}
            onValueChange={(v) => setFilters((f) => ({ ...f, consultant_email: v }))}
            options={[
              { value: '', label: 'All consultants' },
              ...Object.values(
                queueRows.reduce((acc, q) => {
                  if (q.assigned_to_email && !acc[q.assigned_to_email]) {
                    acc[q.assigned_to_email] = { value: q.assigned_to_email, label: formatPersonName(q.assigned_to_name) || q.assigned_to_email };
                  }
                  return acc;
                }, {})
              ),
            ]}
            className="border-[#dbe1f0] rounded-[9px] bg-white"
          />
          <Combobox
            placeholder="Lead type"
            searchPlaceholder="Search lead type…"
            value={filters.renovation_type || ''}
            onValueChange={(v) => setFilters((f) => ({ ...f, renovation_type: v }))}
            options={[
              { value: '', label: 'All lead types' },
              ...Array.from(new Set(queueRows.map((q) => q.renovation_type).filter(Boolean))).map((rt) => ({ value: rt, label: rt })),
            ]}
            className="border-[#dbe1f0] rounded-[9px] bg-white"
          />
        </div>
      </section>

      {/* Queue */}
      <section className="mt-[25px]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="m-0 text-[17px] tracking-[-0.02em] font-semibold">Queue</h2>
          <div className="flex items-center gap-3">
            <span className="text-[12px] text-[#687394]">{s.waiting_to_call || 0} waiting to call</span>
            <button
              type="button"
              disabled={busy === 'Clear Queue' || !((dashboard.queue || []).length)}
              onClick={async () => {
                if (!window.confirm('Clear all queued, paused, failed and routing-exception rows from the queue? Active and completed calls are kept.')) return;
                await act('clearAICallQueue', { filters }, 'Clear Queue');
              }}
              title="Clear non-active queue rows"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border border-[#e0e5f3] bg-white text-[#d65340] text-[11px] font-semibold cursor-pointer transition-all hover:bg-[#d65340] hover:text-white hover:shadow-[0_4px_10px_rgba(214,83,64,0.22)] active:bg-[#b8452f] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear Queue
            </button>
          </div>
        </div>
        {selected.length > 0 && (
          <div className="flex items-center justify-between gap-2 mb-3 px-3.5 py-2.5 rounded-[10px] border border-[#f0d4ce] bg-[#fff5f3] shadow-[0_4px_12px_rgba(214,83,64,0.08)]">
            <span className="text-[12px] font-semibold text-[#d65340]">{selected.length} selected</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelected([])}
                className="px-2.5 py-1.5 rounded-[7px] text-[11px] font-semibold text-[#7c86a2] border border-[#e0e5f3] bg-white cursor-pointer hover:bg-[#f7f8ff]"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={busy === 'Bulk Delete'}
                onClick={bulkDelete}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] text-[11px] font-semibold text-white bg-[#d65340] cursor-pointer transition-all hover:bg-[#b8452f] hover:shadow-[0_4px_10px_rgba(214,83,64,0.3)] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete selected
              </button>
            </div>
          </div>
        )}
        <div className="overflow-hidden border border-[#dfe4f2] rounded-[16px] bg-white shadow-[0_10px_28px_rgba(46,59,123,0.08)]">
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-[#f2f4fb] text-[#707b9a] text-left text-[10px] font-bold whitespace-nowrap">
                  <th className="px-2.5 py-3 w-[34px]">
                    <Checkbox checked={allSelected} onCheckedChange={(v) => toggleAll(!!v)} aria-label="Select all" />
                  </th>
                  {['Lead', 'Phone', 'Store', 'Type', 'Consultant', 'Priority', 'Scheduled', 'Attempts', 'Status', 'Last Outcome', 'Duration', 'Site Visit', 'Actions'].map((h) => (
                    <th key={h} className="px-2.5 py-3 font-bold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf0f7]">
                {(dashboard.queue || []).map((q) => (
                  <tr key={q.id} className={`transition-colors hover:bg-[#f7f8ff] ${selected.includes(q.id) ? 'bg-[#fff5f3]' : ''}`}>
                    <td className="px-2.5 py-3">
                      <Checkbox checked={selected.includes(q.id)} onCheckedChange={(v) => toggleRow(q.id, !!v)} aria-label={`Select ${q.customer_name}`} />
                    </td>
                    <td className="px-2.5 py-3 font-bold text-[#17235e] whitespace-nowrap">{q.customer_name}</td>
                    <td className="px-2.5 py-3 text-[#7c86a2] whitespace-nowrap">{q.phone}</td>
                    <td className="px-2.5 py-3 whitespace-nowrap">{q.store_number || '—'}</td>
                    <td className="px-2.5 py-3 whitespace-nowrap">{q.renovation_type || '—'}</td>
                    <td className="px-2.5 py-3 whitespace-nowrap">{formatPersonName(q.assigned_to_name) || '—'}</td>
                    <td className="px-2.5 py-3 whitespace-nowrap">
                      <span className="inline-flex px-[7px] py-1 rounded-full bg-[#eef0ff] text-[#4f48a9] text-[10px] font-bold">{q.priority}</span>
                    </td>
                    <td className="px-2.5 py-3 text-[11px] whitespace-nowrap">{q.scheduled_call_at ? format(new Date(q.scheduled_call_at), 'MMM d HH:mm') : '—'}</td>
                    <td className="px-2.5 py-3 whitespace-nowrap">{q.attempts}/{q.max_attempts}</td>
                    <td className="px-2.5 py-3 whitespace-nowrap">
                      <span className={`inline-flex px-[7px] py-1 rounded-full text-[10px] font-bold ${STATUS_BADGE[q.status] || 'bg-[#eef0ff] text-[#4f48a9]'}`}>{q.status}</span>
                    </td>
                    <td className="px-2.5 py-3 text-[11px] text-[#7c86a2] whitespace-nowrap">{q.last_outcome || '—'}</td>
                    <td className="px-2.5 py-3 text-[11px] text-[#7c86a2] whitespace-nowrap tabular-nums">{fmtDuration(q.last_duration_seconds)}</td>
                    <td className="px-2.5 py-3 whitespace-nowrap">
                      {q.site_visit_date ? (
                        <span className="inline-flex items-center gap-1 px-[7px] py-1 rounded-full bg-[#e8f4ed] text-[#27724c] text-[10px] font-bold">
                          {format(new Date(q.site_visit_date), 'MMM d')}
                        </span>
                      ) : (
                        <span className="text-[#7c86a2]">—</span>
                      )}
                    </td>
                    <td className="px-2.5 py-3">
                      <div className="flex gap-1">
                        <button type="button" disabled={busy === 'Call Now'} onClick={() => act('startLeadQualificationCall', { queue_id: q.id, source: 'manual_call_now' }, 'Call Now')} title="Call Now" className="grid place-items-center w-[27px] h-[27px] border border-[#e0e5f3] rounded-[7px] bg-white text-[#4d5b91] cursor-pointer transition-all hover:bg-[#6259d9] hover:text-white hover:shadow-[0_4px_10px_rgba(98,89,217,0.22)] active:bg-[#ff765f] active:text-white disabled:opacity-40"><PhoneCall className="w-3.5 h-3.5" /></button>
                        <button type="button" disabled={busy === 'Retry'} onClick={() => act('retryFailedLeadCall', { queue_id: q.id, force: true }, 'Retry')} title="Retry (override eligibility)" className="grid place-items-center w-[27px] h-[27px] border border-[#e0e5f3] rounded-[7px] bg-white text-[#4d5b91] cursor-pointer transition-all hover:bg-[#6259d9] hover:text-white hover:shadow-[0_4px_10px_rgba(98,89,217,0.22)] active:bg-[#ff765f] active:text-white disabled:opacity-40"><RefreshCw className="w-3.5 h-3.5" /></button>
                        <button type="button" disabled={busy === 'Cancel'} onClick={() => act('cancelQueuedLeadCall', { queue_id: q.id }, 'Cancel')} title="Cancel" className="grid place-items-center w-[27px] h-[27px] border border-[#e0e5f3] rounded-[7px] bg-white text-[#4d5b91] cursor-pointer transition-all hover:bg-[#6259d9] hover:text-white hover:shadow-[0_4px_10px_rgba(98,89,217,0.22)] active:bg-[#ff765f] active:text-white disabled:opacity-40"><X className="w-3.5 h-3.5" /></button>
                        <button type="button" disabled={busy === 'DNC'} onClick={() => act('cancelQueuedLeadCall', { queue_id: q.id, reason: 'do_not_call' }, 'DNC')} title="Mark Do Not Call" className="grid place-items-center w-[27px] h-[27px] border border-[#e0e5f3] rounded-[7px] bg-white text-[#4d5b91] cursor-pointer transition-all hover:bg-[#6259d9] hover:text-white hover:shadow-[0_4px_10px_rgba(98,89,217,0.22)] active:bg-[#ff765f] active:text-white disabled:opacity-40"><Ban className="w-3.5 h-3.5" /></button>
                        {q.last_call_id && (
                          <button type="button" onClick={() => setDrawer(q.last_call_id)} title="View Details" className="grid place-items-center w-[27px] h-[27px] border border-[#e0e5f3] rounded-[7px] bg-white text-[#4d5b91] cursor-pointer transition-all hover:bg-[#6259d9] hover:text-white hover:shadow-[0_4px_10px_rgba(98,89,217,0.22)] active:bg-[#ff765f] active:text-white"><FileText className="w-3.5 h-3.5" /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!isLoading && (dashboard.queue || []).length === 0 && (
                  <tr><td colSpan={14} className="px-2.5 py-8 text-center text-[#7c86a2]">No calls in queue</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      </>
      )}

      {/* Call details drawer */}
      {drawer && <CallDetailsDrawer callLogId={drawer} onClose={() => setDrawer(null)} />}

      {/* Live listen-in player */}
      {listenCall && (
        <LiveListenPlayer
          callLogId={listenCall.callLogId}
          queueId={listenCall.queueId}
          recordingUrl={listenCall.recordingUrl}
          customerName={listenCall.customerName}
          onClose={() => setListenCall(null)}
        />
      )}
    </div>
  );
}

function CallDetailsDrawer({ callLogId, onClose }) {
  const [data, setData] = useState(null);
  const [recordingUrl, setRecordingUrl] = useState(null);
  const [recordingLoading, setRecordingLoading] = useState(false);
  const [recordingError, setRecordingError] = useState('');
  useEffect(() => {
    base44.functions.invoke('getAICallDetails', { call_log_id: callLogId }).then((r) => setData(r?.data || r));
  }, [callLogId]);
  // Vapi stores HIPAA recordings in a private bucket; fetch a short-lived
  // signed playback URL on demand (the stored recording_url is not playable).
  useEffect(() => {
    if (!data?.can_view_recording || !data?.log?.vapi_call_id) return;
    setRecordingLoading(true);
    setRecordingError('');
    setRecordingUrl(null);
    base44.functions.invoke('getAICallRecordingUrl', { call_log_id: callLogId })
      .then((r) => {
        const res = r?.data || r;
        if (res?.error) setRecordingError(res.error);
        else if (res?.url) setRecordingUrl(res.url);
        else setRecordingError('No recording available');
      })
      .catch((e) => setRecordingError(e?.message || 'Failed to load recording'))
      .finally(() => setRecordingLoading(false));
  }, [data, callLogId]);
  if (!data) {
    return (
      <div className="fixed inset-0 z-50 flex justify-end" onClick={onClose}>
        <div className="absolute inset-0 bg-black/40" />
        <div className="relative w-full max-w-xl bg-background h-full flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }
  const log = data.log || {};
  const displayOutcome = effectiveCallOutcome(log);
  const nonContact = isNonContactCall(log);
  return (
    <div className="fixed inset-0 z-50 flex justify-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40" />
      <div
        className="relative w-full max-w-xl bg-[linear-gradient(135deg,#f8f7ff,#fff)] h-full overflow-y-auto shadow-2xl border-l border-[#dddff5]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-[linear-gradient(135deg,#f8f7ff,#fff)] border-b border-[#e5e6f2] px-5 py-3.5 flex items-center justify-between">
          <h3 className="m-0 text-[17px] font-semibold">Call Details</h3>
          <button type="button" onClick={onClose} className="border-0 bg-[#eef0fa] text-[#444f82] rounded-[8px] w-[30px] h-[30px] cursor-pointer transition-all hover:bg-[#6259d9] hover:text-white">
            <X className="w-4 h-4 mx-auto" />
          </button>
        </div>
        <div className="p-5">
          <div className="grid grid-cols-3 gap-3 text-[12px]">
            <div><span className="block mb-1 text-[10px] text-[#7a84a2]">Customer:</span> {data.lead?.customer_name || '—'}</div>
            <div><span className="block mb-1 text-[10px] text-[#7a84a2]">Outcome:</span> <span className={`inline-flex px-[7px] py-1 rounded-full text-[10px] font-bold ${nonContact ? 'bg-[#fff0ed] text-[#d65340]' : 'bg-[#eef0ff] text-[#4f48a9]'}`}>{displayOutcome}</span></div>
            <div><span className="block mb-1 text-[10px] text-[#7a84a2]">Score:</span> {nonContact ? '—' : `${log.qualification_score || 0}/100`}</div>
            <div><span className="block mb-1 text-[10px] text-[#7a84a2]">Duration:</span> {Math.round((log.duration_seconds || 0) / 60)}m</div>
            <div><span className="block mb-1 text-[10px] text-[#7a84a2]">Consultant:</span> {log.consultant_name || '—'}</div>
            <div><span className="block mb-1 text-[10px] text-[#7a84a2]">Attempt:</span> {log.attempt_number || '—'}</div>
          </div>

          {(log.call_status === 'voicemail' || log.call_status === 'no_answer') && log.failure_reason && (
            <div className="mt-3 flex items-center gap-2 rounded-[9px] bg-[#eef0ff] border border-[#dbe1f0] px-3 py-2 text-[11px] text-[#4f48a9]">
              {log.call_status === 'voicemail' ? <Voicemail className="w-3.5 h-3.5 shrink-0" /> : <PhoneOff className="w-3.5 h-3.5 shrink-0" />}
              <span><b>Detected:</b> {log.failure_reason}</span>
            </div>
          )}

          <div className="mt-[18px]">
            <h4 className="m-0 mb-[7px] text-[11px] font-semibold">Summary</h4>
            {log.summary ? (
              <p className="m-0 text-[#687394] text-[12px] leading-[1.55]">{log.summary}</p>
            ) : (
              <p className="m-0 text-[#7a84a2] text-[12px] italic">No summary available for this call.</p>
            )}
          </div>
          {!nonContact && log.score_explanation && (
            <div className="mt-[18px]">
              <h4 className="m-0 mb-[7px] text-[11px] font-semibold">Score breakdown</h4>
              <pre className="m-0 text-[#687394] text-[12px] leading-[1.55] bg-[#f0f1fa] rounded-[9px] p-[11px] whitespace-pre-wrap">{log.score_explanation}</pre>
            </div>
          )}
          {log.structured_answers && Object.keys(log.structured_answers).length > 0 && (
            <div className="mt-[18px]">
              <h4 className="m-0 mb-[7px] text-[11px] font-semibold">Structured answers</h4>
              <div className="space-y-1.5 text-[12px] text-[#687394]">
                {Object.entries(log.structured_answers).map(([k, v]) => (
                  <div key={k}><b className="text-[#17235e]">{k}:</b> {String(v)}</div>
                ))}
              </div>
            </div>
          )}
          {data.can_view_recording && log.vapi_call_id && (
            <div className="mt-[18px]">
              <h4 className="m-0 mb-[7px] text-[11px] font-semibold flex items-center gap-1.5"><Mic className="w-3.5 h-3.5" /> Recording</h4>
              {recordingLoading && (
                <div className="flex items-center gap-2 text-[11px] text-[#7a84a2] py-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading recording…
                </div>
              )}
              {!recordingLoading && recordingError && (
                <p className="m-0 text-[11px] text-[#b44545]">{recordingError}</p>
              )}
              {!recordingLoading && !recordingError && recordingUrl && (
                <audio controls src={recordingUrl} className="w-full" />
              )}
            </div>
          )}
          {data.can_view_recording && log.transcript_text && (
            <div className="mt-[18px]">
              <h4 className="m-0 mb-[7px] text-[11px] font-semibold">End-of-Call Transcript</h4>
              <div className="max-h-80 overflow-y-auto rounded-[9px] bg-[#f0f1fa] p-[11px] space-y-1.5">
                {log.transcript_text.split(/\n+/).map((line, idx) => {
                  const m = line.match(/^\s*(assistant|user|bot|ai|caller|customer|alex|rep)[:\-]\s*(.*)$/i);
                  const speaker = m ? m[1] : '';
                  const text = m ? m[2] : line;
                  if (!line.trim()) return null;
                  const isUser = /^(user|caller|customer)$/i.test(speaker);
                  return (
                    <div key={idx} className="text-[12px] leading-[1.55]">
                      {speaker && (
                        <span className={`inline-block px-1.5 py-0.5 rounded-full text-[9px] font-bold mr-1.5 ${isUser ? 'bg-[#dbe1f0] text-[#4f5680]' : 'bg-[#ff765f]/15 text-[#d65340]'}`}>
                          {isUser ? 'Customer' : 'AI'}
                        </span>
                      )}
                      <span className="text-[#3a4566] whitespace-pre-wrap">{text || line}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {data.assignments?.length > 0 && (
            <div className="mt-[18px]">
              <h4 className="m-0 mb-[7px] text-[11px] font-semibold">Assignment</h4>
              <p className="m-0 text-[12px] text-[#303b6a]">{data.assignments[0].consultant_name} — {data.assignments[0].assignment_reason}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}