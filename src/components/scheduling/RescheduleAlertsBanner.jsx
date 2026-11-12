import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Link } from 'react-router-dom';
import { format, parseISO, formatDistanceToNow } from 'date-fns';
import { AlertTriangle, ArrowRight, Check, CheckCheck, ChevronDown, ChevronUp, CalendarClock } from 'lucide-react';
import { toast } from 'sonner';

const fmtDate = (value) => {
  if (!value) return '—';
  const d = typeof value === 'string' ? parseISO(value.slice(0, 10)) : new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : format(d, 'EEE MMM d, yyyy');
};

const fmtWhen = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : formatDistanceToNow(d, { addSuffix: true });
};

const shiftLabel = (days) => {
  if (!days) return 'Dates updated';
  const n = Math.abs(days);
  return `${days > 0 ? '+' : '−'}${n} day${n === 1 ? '' : 's'}`;
};

/**
 * Banner shown on the Scheduling Hub and the Project Manager Hub whenever a
 * subcontractor has dragged a task on a job's Gantt schedule.
 */
export default function RescheduleAlertsBanner() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(null);

  const { data: alerts = [] } = useQuery({
    queryKey: ['schedule-reschedule-alerts'],
    queryFn: () => base44.entities.ScheduleRescheduleAlert.filter({ acknowledged: false }, '-created_date', 25),
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });

  const visible = useMemo(() => (expanded ? alerts : alerts.slice(0, 3)), [alerts, expanded]);

  const acknowledge = async (alert) => {
    setSaving(alert.id);
    try {
      await base44.entities.ScheduleRescheduleAlert.update(alert.id, {
        acknowledged: true,
        acknowledged_by_email: user?.email || '',
        acknowledged_by_name: user?.full_name || '',
        acknowledged_at: new Date().toISOString(),
      });
      queryClient.invalidateQueries({ queryKey: ['schedule-reschedule-alerts'] });
    } catch {
      toast.error('Could not dismiss that alert');
    } finally {
      setSaving(null);
    }
  };

  const acknowledgeAll = async () => {
    if (!alerts.length) return;
    setSaving('all');
    try {
      await base44.entities.ScheduleRescheduleAlert.bulkUpdate(
        alerts.map(a => ({
          id: a.id,
          acknowledged: true,
          acknowledged_by_email: user?.email || '',
          acknowledged_by_name: user?.full_name || '',
          acknowledged_at: new Date().toISOString(),
        }))
      );
      queryClient.invalidateQueries({ queryKey: ['schedule-reschedule-alerts'] });
      toast.success('Schedule changes reviewed');
    } catch {
      toast.error('Could not dismiss those alerts');
    } finally {
      setSaving(null);
    }
  };

  if (!alerts.length) return null;

  return (
    <section className="mb-4 rounded-xl border border-amber-300 bg-amber-50/70 overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-2.5 border-b border-amber-200/80 bg-amber-100/60">
        <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-amber-500/15 shrink-0">
          <AlertTriangle className="w-4 h-4 text-amber-700" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-amber-900">
            {alerts.length} schedule change{alerts.length === 1 ? '' : 's'} made by subcontractors
          </p>
          <p className="text-[11px] text-amber-800/80">
            Tasks were dragged on the job schedule. Review the new dates before the trades are notified.
          </p>
        </div>
        <button
          onClick={acknowledgeAll}
          disabled={saving === 'all'}
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border border-amber-400 text-amber-900 bg-white/70 hover:bg-white transition-colors disabled:opacity-60"
        >
          <CheckCheck className="w-3.5 h-3.5" /> Dismiss all
        </button>
      </div>

      <div className="divide-y divide-amber-200/70">
        {visible.map(alert => (
          <div key={alert.id} className="flex items-start gap-3 px-4 py-3">
            <CalendarClock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-amber-950">{alert.task_name}</span>
                {alert.trade && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-200/80 text-amber-900">
                    {alert.trade}
                  </span>
                )}
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                    alert.days_moved > 0 ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {shiftLabel(alert.days_moved)}
                </span>
              </div>

              <p className="text-xs text-amber-900/90">
                {alert.quote_id ? (
                  <Link to={`/quote/${alert.quote_id}`} className="font-semibold underline underline-offset-2 hover:text-amber-950">
                    {alert.quote_number || 'Job'}
                  </Link>
                ) : (
                  <span className="font-semibold">{alert.quote_number || 'Job'}</span>
                )}
                {alert.customer_name ? ` · ${alert.customer_name}` : ''}
                {alert.subcontractor_name ? ` · moved by ${alert.subcontractor_name}` : ''}
              </p>

              <div className="flex items-center gap-1.5 text-xs text-amber-900/80 flex-wrap">
                <span className="line-through decoration-amber-500/70">{fmtDate(alert.previous_start_date)}</span>
                <ArrowRight className="w-3 h-3" />
                <span className="font-semibold text-amber-950">{fmtDate(alert.new_start_date)}</span>
                <span className="text-amber-900/50">→</span>
                <span className="font-semibold text-amber-950">{fmtDate(alert.new_end_date)}</span>
                {alert.created_date && (
                  <span className="text-[10px] text-amber-800/60 ml-1">· {fmtWhen(alert.created_date)}</span>
                )}
              </div>
            </div>

            <button
              onClick={() => acknowledge(alert)}
              disabled={saving === alert.id}
              className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold border border-amber-400 text-amber-900 bg-white/70 hover:bg-white transition-colors disabled:opacity-60"
              title="Mark this change as reviewed"
            >
              <Check className="w-3 h-3" /> Reviewed
            </button>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between px-4 py-2 bg-amber-100/40 border-t border-amber-200/70">
        {alerts.length > 3 ? (
          <button
            onClick={() => setExpanded(v => !v)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900 hover:text-amber-950"
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {expanded ? 'Show fewer' : `Show all ${alerts.length}`}
          </button>
        ) : (
          <span className="text-[11px] text-amber-800/70">Acknowledged changes leave this banner.</span>
        )}
        <button
          onClick={acknowledgeAll}
          disabled={saving === 'all'}
          className="sm:hidden inline-flex items-center gap-1 text-xs font-semibold text-amber-900 disabled:opacity-60"
        >
          <CheckCheck className="w-3.5 h-3.5" /> Dismiss all
        </button>
      </div>
    </section>
  );
}